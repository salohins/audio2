import argparse
import asyncio
import base64
from contextlib import ExitStack
from concurrent.futures import ThreadPoolExecutor
import json
import os
import signal
import sys
import time
from urllib import request
from pathlib import Path

import numpy as np
import soundcard as sc
import websockets
from dotenv import load_dotenv


ROOT = Path(__file__).resolve().parents[1]
FALLBACK_ENV = Path(r"C:\Users\serge\Documents\Codex\2026-06-06\the-developer-selected-an-openai-api\.env.local")
PLAYBOOK_PATH = ROOT / "knowledge" / "sales-playbook.md"
KNOWLEDGE_FILES = [
    ("Company overview", "company.md"),
    ("Services and offers", "product.md"),
    ("Target clients", "target-clients.md"),
    ("Proof and examples", "proof.md"),
    ("Objections", "objections.md"),
    ("Do not claim", "guardrails.md"),
    ("Sales playbook", "sales-playbook.md"),
]
SAMPLE_RATE = 24000
CHUNK_FRAMES = 1200
SILENCE_COMMIT_SECONDS = 0.22
STREAMING_COMMIT_SECONDS = 0.5
SPEECH_RMS_THRESHOLD = 0.012
PARTIAL_COACH_MIN_INTERVAL_SECONDS = 0.25
PARTIAL_COACH_MIN_NEW_CHARS = 4
MERGE_TURN_GAP_SECONDS = 2.5


LANGUAGE_LABELS = {
    "de": "German / Deutsch",
    "ch": "Swiss German / Schweizerdeutsch",
    "en": "English",
}

LANGUAGE_RULES = {
    "en": "Output language: English only. Do not answer in German or Swiss German, even if older examples or prior transcript turns contain German.",
    "de": "Output language: German only. Use clear business German, not Swiss dialect, unless the user explicitly asks otherwise.",
    "ch": "Output language: Swiss business German when Swiss German is spoken; otherwise use the dominant language from the client turn.",
}

SIGNAL_TYPES = {
    "pricing": "pricing_objection",
    "timing": "timeline_signal",
    "complexity": "implementation_concern",
    "security": "security_objection",
    "integration": "integration_concern",
    "value": "value_objection",
    "decision": "decision_process",
    "website": "buying_intent",
    "buying_intent": "buying_intent",
    "question": "unclear_need",
    "general": "next_step_opportunity",
}

MEETING_STAGES = {
    "pricing": "objection",
    "timing": "discovery",
    "complexity": "objection",
    "security": "objection",
    "integration": "objection",
    "value": "discovery",
    "decision": "closing",
    "website": "discovery",
    "buying_intent": "discovery",
    "question": "discovery",
    "general": "discovery",
}


def emit(event_type, **payload):
    sys.stdout.write(event_line(event_type, **payload) + "\n")
    sys.stdout.flush()


def event_line(event_type, **payload):
    return json.dumps({"type": event_type, **payload}, ensure_ascii=True)


def load_company_knowledge():
    sections = []
    for title, filename in KNOWLEDGE_FILES:
        path = ROOT / "knowledge" / filename
        try:
            content = path.read_text(encoding="utf-8").strip()
        except FileNotFoundError:
            content = ""
        if content:
            sections.append(f"## {title}\n{content}")
    if not sections:
        return "No company knowledge has been saved. Ask discovery questions and do not invent company facts, examples, services, prices, proof, or guarantees."
    return "\n\n".join(sections)


def build_instructions(language, meeting_type, account):
    preferred_language = LANGUAGE_LABELS.get(language, LANGUAGE_LABELS["ch"])
    language_rule = LANGUAGE_RULES.get(language, LANGUAGE_RULES["ch"])
    company_knowledge = load_company_knowledge()
    return f"""
You are CallCoach AI, a real-time sales call co-pilot for a human seller.

You are listening to Windows system audio from meeting software such as Zoom, Microsoft Teams, WhatsApp, browser calls, or any other app.

Primary job:
- Understand German, Swiss German dialect speech, and English.
- Produce short, practical coaching text the seller can use immediately.
- Help with objections, next questions, positioning, risk signals, and crisp response wording.

Meeting context:
- Meeting type: {meeting_type}
- Account/client: {account}
- Preferred seller language: {preferred_language}
- {language_rule}

Rules:
- Do not pretend to be in the meeting and do not address the buyer directly.
- Do not generate long scripts. Keep suggestions short enough to read while speaking.
- If the client speaks Swiss German, preserve meaning and answer in natural Swiss business German unless English is clearly requested.
- If the selected output language is English, ignore that Swiss German rule and output English only.
- Never pressure, manipulate, or invent facts. Flag when the seller should ask for clarification.
- Prioritize value, trust, privacy, security, ROI, implementation effort, and next steps.
- When you detect an objection, name it and give one calm answer.
- When there is no clear objection, suggest a next best question.
- Use the company knowledge when relevant, but never invent facts beyond it.
- Only mention services, examples, case studies, results, prices, guarantees, integrations, or proof that appear in the company knowledge.
- If company knowledge does not contain proof or examples for a claim, ask a discovery question or say the seller should verify it.
- Only output valid JSON, no markdown, in this shape:
{{
  "suggested_response": "One or two sentences the seller can say.",
  "why": "Why this response fits.",
  "objection": "Detected objection or empty string.",
  "objection_reply": "How to handle it or empty string.",
  "next_question": "A strong next question.",
  "confidence": 0.0,
  "quick_phrases": ["short phrase 1", "short phrase 2", "short phrase 3"],
  "language": "de|ch|en|mixed",
  "detected_signal": "pricing_objection|security_objection|implementation_concern|buying_intent|decision_process|timeline_signal|budget_signal|unclear_need|next_step_opportunity",
  "meeting_stage": "opening|discovery|demo|objection|negotiation|closing",
  "cards": [
    {{"type": "say_this", "priority": "high", "text": "What the seller can say now."}},
    {{"type": "ask_next", "priority": "medium", "text": "A strong next question."}},
    {{"type": "red_flag", "priority": "medium", "text": "A risk or warning when useful."}}
  ]
}}

Company knowledge:
{company_knowledge}
""".strip()


def stream_specs(source):
    if source == "mixed":
        return [
            {"source": "system", "speaker": "Client", "noise_reduction": "far_field", "realtime_coach": True},
            {"source": "microphone", "speaker": "You", "noise_reduction": "near_field"},
        ]
    if source == "microphone-client":
        return [{"source": "microphone", "speaker": "Client", "noise_reduction": "near_field", "realtime_coach": True}]
    if source == "microphone-roleplay":
        return [{"source": "microphone", "speaker": "Client", "noise_reduction": "near_field", "roleplay": True, "realtime_coach": True}]
    if source == "microphone":
        return [{"source": "microphone", "speaker": "You", "noise_reduction": "near_field"}]
    return [{"source": "system", "speaker": "Client", "noise_reduction": "far_field", "realtime_coach": True}]


def current_speaker(spec, role_state):
    if spec.get("roleplay"):
        return role_state.get("speaker", spec["speaker"])
    return spec["speaker"]


def should_trigger_coaching(speaker, transcript):
    text = " ".join((transcript or "").split())
    if speaker != "Client":
        return False
    if len(text) < 12:
        return False
    lowered = text.lower()
    signal_terms = [
        "?", "concern", "problem", "issue", "pricing", "price", "budget",
        "cost", "expensive", "cheap", "time", "timing", "implementation", "complicated", "complex",
        "security", "data", "integration", "roi", "value", "decision",
        "procurement", "contract", "risk", "privacy", "hard", "difficult", "slow", "not sure", "don't know", "do not know",
        "buy", "buying", "purchase", "website", "site", "web site", "landing page", "project", "quote", "proposal",
        "why", "how", "what", "when",
    ]
    return any(term in lowered for term in signal_terms)


def should_emit_partial_coaching(speaker, transcript, state, now=None, key="default"):
    text = " ".join((transcript or "").split())
    if not should_trigger_coaching(speaker, text):
        return False

    now = time.monotonic() if now is None else now
    category = classify_client_turn(text)
    previous = state.get(key)

    if previous:
        last_text = previous.get("last_text", "")
        last_at = previous.get("last_at", 0.0)
        added_chars = max(0, len(text) - len(last_text))
        enough_time = now - last_at >= PARTIAL_COACH_MIN_INTERVAL_SECONDS
        enough_new_text = added_chars >= PARTIAL_COACH_MIN_NEW_CHARS
        category_changed = category != previous.get("category")
        if not category_changed and not enough_time and not enough_new_text:
            return False
        if text == last_text:
            return False

    state[key] = {"last_text": text, "last_at": now, "category": category}
    return True


def history_with_partial_turn(history, speaker, source, text):
    return [
        *history,
        {"speaker": speaker, "source": source, "text": " ".join((text or "").split())},
    ]


def should_merge_history_turn(previous, turn, now):
    if not previous:
        return False
    if previous.get("speaker") != turn.get("speaker") or previous.get("source") != turn.get("source"):
        return False
    previous_at = previous.get("last_at")
    if previous_at is None:
        return False
    return now - previous_at <= MERGE_TURN_GAP_SECONDS


def add_or_merge_history_turn(history, turn, now=None):
    now = time.monotonic() if now is None else now
    clean_text = normalize_phrase_fragment(turn.get("text", ""))
    normalized_turn = {**turn, "text": clean_text, "last_at": now}
    previous = history[-1] if history else None

    if should_merge_history_turn(previous, normalized_turn, now):
        if clean_text and clean_text not in previous.get("text", ""):
            previous["text"] = normalize_phrase_fragment(f"{previous.get('text', '')} {clean_text}")
        previous["last_at"] = now
        return previous, True

    history.append(normalized_turn)
    return normalized_turn, False


def looks_like_german(text):
    lowered = f" {text.lower()} "
    markers = [
        " einwand", " einfuehrung", " einführung", " unterstuetzung", " unterstützung",
        " aenderung", " änderung", " muesste", " müsste", " verkaufsprozess",
        " gespräch", " gespraech", " ziit", " fuer ", " für ", " keine zeit",
    ]
    return sum(1 for marker in markers if marker in lowered) >= 2


def should_accept_transcript(speaker, transcript, language):
    text = " ".join((transcript or "").split())
    if len(text) < 4:
        return False
    if text.lower() in {"you", "yeah", "yes", "no", "ok", "okay", "hmm", "uh", "um"}:
        return False
    if language == "en" and looks_like_german(text):
        return False
    return True


def classify_client_turn(text):
    lowered = text.lower()
    categories = [
        ("pricing", ["price", "pricing", "budget", "cost", "expensive", "cheap"]),
        ("timing", ["time", "timing", "deadline", "soon", "late", "slow"]),
        ("complexity", ["complicated", "complex", "hard", "difficult", "effort", "implementation", "setup"]),
        ("security", ["security", "privacy", "data", "compliance", "gdpr", "risk"]),
        ("integration", ["integration", "integrate", "crm", "salesforce", "hubspot", "workflow"]),
        ("value", ["roi", "value", "benefit", "impact", "useful", "worth"]),
        ("decision", ["decision", "procurement", "contract", "approval", "boss", "team"]),
        ("website", ["website", "web site", "landing page", "homepage"]),
        ("buying_intent", ["buy", "buying", "purchase", "quote", "proposal", "project"]),
    ]
    for category, terms in categories:
        if any(term in lowered for term in terms):
            return category
    if "?" in text or any(term in lowered for term in ["why", "how", "what", "when"]):
        return "question"
    return "general"


def card_schema(suggested_response, objection_reply, next_question, category):
    return {
        "detected_signal": SIGNAL_TYPES.get(category, SIGNAL_TYPES["general"]),
        "meeting_stage": MEETING_STAGES.get(category, MEETING_STAGES["general"]),
        "cards": [
            {
                "type": "say_this",
                "priority": "high",
                "text": suggested_response,
            },
            {
                "type": "objection" if category in {"pricing", "complexity", "security", "integration", "value"} else "info",
                "priority": "high" if category in {"pricing", "complexity", "security"} else "medium",
                "text": objection_reply,
            },
            {
                "type": "ask_next",
                "priority": "medium",
                "text": next_question,
            },
        ],
    }


def coaching_payload(language, category, last_client, suggested_response, objection_reply, next_question, quick_phrases, confidence=0.64):
    return {
        "suggested_response": suggested_response,
        "why": f"Immediate draft for a {SIGNAL_TYPES.get(category, 'next_step_opportunity')} signal from the latest client turn.",
        "objection": last_client,
        "objection_reply": objection_reply,
        "next_question": next_question,
        "confidence": confidence,
        "quick_phrases": quick_phrases,
        "language": language,
        **card_schema(suggested_response, objection_reply, next_question, category),
    }


def quick_english_coaching(category, last_client):
    variants = {
        "pricing": {
            "suggested_response": "Anchor on budget fit before defending price: ask what outcome would make the investment feel justified.",
            "objection_reply": "Acknowledge budget pressure, then connect price to avoided cost, revenue impact, or a smaller pilot.",
            "next_question": "What budget range or business outcome would make this worth considering?",
            "quick_phrases": ["Budget fit", "Pilot option", "Outcome value"],
        },
        "timing": {
            "suggested_response": "Treat timing as a planning question: ask what date or event is driving the urgency.",
            "objection_reply": "Acknowledge timing pressure and offer a phased start instead of a full rollout.",
            "next_question": "What timeline would feel realistic for a first useful pilot?",
            "quick_phrases": ["Timeline driver", "Phased start", "Pilot date"],
        },
        "complexity": {
            "suggested_response": "Reduce perceived effort: position the first step as a small pilot with minimal process change.",
            "objection_reply": "Validate the complexity concern, then explain the smallest setup path and what the team does not need to change.",
            "next_question": "Which part feels most likely to create extra work for your team?",
            "quick_phrases": ["Small pilot", "Minimal change", "Setup path"],
        },
        "security": {
            "suggested_response": "Do not hand-wave security. Ask which data or compliance requirement they need satisfied first.",
            "objection_reply": "Acknowledge security as a valid blocker and offer to walk through data handling, access, and compliance controls.",
            "next_question": "Which security or data requirement would we need to clear first?",
            "quick_phrases": ["Data handling", "Access controls", "Compliance"],
        },
        "integration": {
            "suggested_response": "Make integration concrete: ask which system and workflow must stay unchanged.",
            "objection_reply": "Acknowledge workflow risk and focus on where the tool can fit without forcing a system change.",
            "next_question": "Which existing workflow or system would this need to fit into first?",
            "quick_phrases": ["Existing workflow", "CRM fit", "No tool switch"],
        },
        "value": {
            "suggested_response": "Move from features to measurable value: ask what improvement they would actually track.",
            "objection_reply": "Acknowledge that usefulness has to be proven and suggest one measurable success criterion.",
            "next_question": "What metric would prove this is valuable after the first month?",
            "quick_phrases": ["Success metric", "First month", "Proof of value"],
        },
        "decision": {
            "suggested_response": "Clarify the buying path: ask who needs confidence and what evidence they need.",
            "objection_reply": "Acknowledge the decision process and offer material for the next stakeholder conversation.",
            "next_question": "Who else would need to be comfortable before this moves forward?",
            "quick_phrases": ["Stakeholders", "Evidence needed", "Next step"],
        },
        "website": {
            "suggested_response": "Great, treat this as a discovery opening: ask what the website needs to achieve before discussing design or price.",
            "objection_reply": "They are showing buying intent, not an objection. Slow down and clarify goals, audience, timeline, and budget range.",
            "next_question": "What should the new website accomplish for you: more leads, bookings, credibility, or something else?",
            "quick_phrases": ["Website goal", "Audience", "Timeline"],
        },
        "buying_intent": {
            "suggested_response": "Acknowledge the buying intent, then qualify the project before pitching a solution.",
            "objection_reply": "This is a positive signal. Ask about goal, timeline, budget, and decision process.",
            "next_question": "What made you decide to look for this now?",
            "quick_phrases": ["Buying signal", "Qualify need", "Next step"],
        },
        "question": {
            "suggested_response": "Answer briefly, then turn it into discovery so you do not over-explain.",
            "objection_reply": "Clarify the reason behind the question before going deep into details.",
            "next_question": "What is the main concern behind that question?",
            "quick_phrases": ["Brief answer", "Clarify why", "Discovery"],
        },
        "general": {
            "suggested_response": "Reflect what you heard and ask one focused follow-up before pitching.",
            "objection_reply": "Acknowledge the point, then connect it to effort, risk, value, or timing.",
            "next_question": "What makes this point most important for your team right now?",
            "quick_phrases": ["Reflect back", "Focused follow-up", "Current priority"],
        },
    }
    selected = variants.get(category, variants["general"])
    return coaching_payload(
        "en",
        category,
        last_client,
        selected["suggested_response"],
        selected["objection_reply"],
        selected["next_question"],
        selected["quick_phrases"],
        confidence=0.66,
    )


def quick_coaching_json(language, history):
    last_client = next(
        (turn["text"] for turn in reversed(history) if turn.get("speaker") == "Client"),
        "",
    )
    category = classify_client_turn(last_client)
    if language == "en":
        return quick_english_coaching(category, last_client)
    if language == "de":
        return coaching_payload(
            "de",
            category,
            last_client,
            "Fragen Sie kurz nach, warum dieser Punkt gerade jetzt wichtig ist, bevor Sie argumentieren.",
            "Einwand anerkennen und dann mit Aufwand, Risiko, Nutzen oder Timing verbinden.",
            "Was muesste passieren, damit sich der Aufwand fuer Ihr Team lohnt?",
            ["Prioritaet klaeren", "Einwand anerkennen", "Naechster Schritt"],
            confidence=0.62,
        )
    return coaching_payload(
        "ch",
        category,
        last_client,
        "Frag kurz nach, warum das fuer sie jetzt wichtig ist, bevor du in die Loesung gehst.",
        "Einwand aufnehmen und ruhig mit Aufwand, Risiko, Nutzen oder Timing verbinden.",
        "Was muesst in de erste Woche passiere, damit s fuer euch nuetzlich wirkt?",
        ["Prioritaet klaere", "Einwand ufneh", "Naechste Schritt"],
        confidence=0.62,
    )


def transcription_language(language):
    if language in {"en", "de"}:
        return language
    return None


def build_transcription_prompt(language):
    if language == "en":
        return "English sales meeting audio. Transcribe in English. Do not translate to German."
    if language == "de":
        return "German sales meeting audio. Transcribe in German. Preserve sales and technical terms."
    return "Sales meeting audio. Recognize English, German, and Swiss German dialects. Preserve important sales and technical terms."


def realtime_transcription_url():
    return "wss://api.openai.com/v1/realtime?intent=transcription"


def realtime_conversation_url():
    return "wss://api.openai.com/v1/realtime?model=gpt-realtime"


def audio_session_url(spec):
    if spec.get("realtime_coach"):
        return realtime_conversation_url()
    return realtime_transcription_url()


def transcription_lane_spec(spec):
    lane = dict(spec)
    lane.pop("realtime_coach", None)
    lane["transcription_lane"] = True
    return lane


def realtime_transcription_model():
    return "gpt-realtime-whisper"


def transcription_config(language):
    config = {
        "model": realtime_transcription_model(),
        "delay": "minimal",
    }
    if transcription_language(language):
        config["language"] = transcription_language(language)
    return config


def turn_detection_config():
    return None


def realtime_input_transcription_config(language):
    config = {
        "model": "gpt-4o-transcribe",
        "prompt": build_transcription_prompt(language),
    }
    if transcription_language(language):
        config["language"] = transcription_language(language)
    return config


def coach_response_instructions(language):
    language_rule = LANGUAGE_RULES.get(language, LANGUAGE_RULES["ch"])
    return (
        "Return one compact JSON object only. No markdown. "
        "Update the seller coaching from the latest client audio immediately, even if the turn is partial. "
        "Prefer one short suggested_response and one next_question. "
        "If the client signal is unclear, ask a clarifying discovery question. "
        f"{language_rule}"
    )


def coach_response_create_event(args):
    return {
        "type": "response.create",
        "response": {
            "output_modalities": ["text"],
            "instructions": coach_response_instructions(args.language),
        },
    }


def should_request_realtime_coaching(speaker, phrase_text):
    return should_trigger_coaching(speaker, normalize_phrase_fragment(phrase_text))


def audio_input_config(args, spec):
    config = {
        "format": {"type": "audio/pcm", "rate": SAMPLE_RATE},
        "noise_reduction": {"type": spec["noise_reduction"]},
        "turn_detection": turn_detection_config(),
    }
    if not spec.get("realtime_coach"):
        config["transcription"] = transcription_config(args.language)
    return config


def session_update_event(args, spec):
    if spec.get("realtime_coach"):
        instructions = (
            build_instructions(args.language, args.meeting_type, args.account)
            + "\n\nRealtime speed rule: Return compact sales coaching JSON after every requested response. "
            "Treat the latest committed client audio as the highest priority context. "
            "Do not wait for a complete transcript when there is already enough signal."
        )
        return {
            "type": "session.update",
            "session": {
                "type": "realtime",
                "model": "gpt-realtime",
                "instructions": instructions,
                "output_modalities": ["text"],
                "audio": {"input": audio_input_config(args, spec)},
            },
        }

    return {
        "type": "session.update",
        "session": {
            "type": "transcription",
            "audio": {"input": audio_input_config(args, spec)},
        },
    }


def is_speech_chunk(samples):
    samples = np.asarray(samples, dtype=np.float32)
    if samples.ndim > 1:
        samples = samples.mean(axis=1)
    rms = float(np.sqrt(np.mean(np.square(samples)))) if samples.size else 0.0
    return rms >= SPEECH_RMS_THRESHOLD


def should_commit_audio(speech_active, silence_seconds, speech_seconds_since_commit):
    if not speech_active:
        return False
    return silence_seconds >= SILENCE_COMMIT_SECONDS or speech_seconds_since_commit >= STREAMING_COMMIT_SECONDS


def should_commit_to_target(target, reason):
    return reason == "silence" or bool(target.get("stream_commits"))


def remember_commit_reason(state, reason):
    state.setdefault("commit_reasons", []).append(reason)


def next_commit_reason(state):
    reasons = state.setdefault("commit_reasons", [])
    if reasons:
        return reasons.pop(0)
    return "silence"


def should_finalize_phrase(commit_reason):
    return commit_reason == "silence"


def normalize_phrase_fragment(text):
    return " ".join((text or "").split())


def append_phrase_fragment(state, key, text):
    fragment = normalize_phrase_fragment(text)
    phrases = state.setdefault("phrase_buffers", {})
    if not fragment:
        return phrases.get(key, "")

    existing = phrases.get(key, "")
    if not existing:
        phrases[key] = fragment
    elif fragment not in existing:
        phrases[key] = f"{existing} {fragment}"
    return phrases[key]


def pop_phrase(state, key):
    return state.setdefault("phrase_buffers", {}).pop(key, "")


def client_phrase_item_event(phrase):
    return {
        "type": "conversation.item.create",
        "item": {
            "type": "message",
            "role": "user",
            "content": [
                {
                    "type": "input_text",
                    "text": f"Full client phrase for sales coaching: {normalize_phrase_fragment(phrase)}",
                }
            ],
        },
    }


def pcm16_base64(samples):
    samples = np.asarray(samples, dtype=np.float32)
    if samples.ndim > 1:
        samples = samples.mean(axis=1)
    samples = np.clip(samples, -1.0, 1.0)
    pcm = (samples * 32767).astype("<i2")
    return base64.b64encode(pcm.tobytes()).decode("ascii")


def mix_loopback_chunks(chunks):
    arrays = [np.asarray(chunk, dtype=np.float32) for chunk in chunks if chunk is not None and np.asarray(chunk).size]
    if not arrays:
        return np.zeros((0, 1), dtype=np.float32)
    if len(arrays) == 1:
        return arrays[0]

    min_frames = min(array.shape[0] for array in arrays)
    if min_frames <= 0:
        return np.zeros((0, 1), dtype=np.float32)

    normalized = []
    for array in arrays:
        trimmed = array[:min_frames]
        if trimmed.ndim == 1:
            trimmed = trimmed.reshape(-1, 1)
        normalized.append(trimmed)

    min_channels = min(array.shape[1] for array in normalized)
    mixed = np.sum([array[:, :min_channels] for array in normalized], axis=0)
    return np.clip(mixed, -1.0, 1.0).astype(np.float32)


class MultiLoopbackRecorder:
    def __init__(self, devices):
        self.devices = devices
        self.recorders = []
        self.executor = None
        self.stack = None

    def __enter__(self):
        self.stack = ExitStack()
        self.executor = ThreadPoolExecutor(max_workers=max(1, len(self.devices)))
        self.recorders = [
            self.stack.enter_context(device.recorder(samplerate=SAMPLE_RATE, channels=1, blocksize=CHUNK_FRAMES))
            for device in self.devices
        ]
        return self

    def __exit__(self, exc_type, exc, traceback):
        self.recorders = []
        if self.stack:
            self.stack.__exit__(exc_type, exc, traceback)
            self.stack = None
        if self.executor:
            self.executor.shutdown(wait=False)
            self.executor = None

    def record(self, frames):
        if len(self.recorders) == 1:
            return self.recorders[0].record(frames)
        futures = [self.executor.submit(recorder.record, frames) for recorder in self.recorders]
        return mix_loopback_chunks([future.result() for future in futures])


def system_loopback_devices():
    devices = []
    seen = set()
    for speaker in sc.all_speakers():
        name = str(speaker.name)
        if name in seen:
            continue
        try:
            devices.append(sc.get_microphone(id=name, include_loopback=True))
            seen.add(name)
        except Exception as exc:
            emit("audio.device.skipped", source="system", name=name, message=str(exc))

    if devices:
        return devices

    speaker = sc.default_speaker()
    return [sc.get_microphone(id=str(speaker.name), include_loopback=True)]


def recorder_for_source(source):
    if source == "microphone":
        device = sc.default_microphone()
        emit("audio.device", source=source, name=device.name)
        return device.recorder(samplerate=SAMPLE_RATE, channels=1, blocksize=CHUNK_FRAMES)

    devices = system_loopback_devices()
    emit("audio.device", source="system", name=", ".join(device.name for device in devices))
    return MultiLoopbackRecorder(devices)



async def connect_transcription(api_key, args, spec):
    url = audio_session_url(spec)
    headers = {"Authorization": f"Bearer {api_key}"}

    try:
        websocket = await websockets.connect(url, additional_headers=headers, max_size=16 * 1024 * 1024)
    except TypeError:
        websocket = await websockets.connect(url, extra_headers=headers, max_size=16 * 1024 * 1024)

    await websocket.send(json.dumps(session_update_event(args, spec)))

    return websocket


def extract_response_text(payload):
    if isinstance(payload, dict) and payload.get("output_text"):
        return payload["output_text"]
    parts = []
    for item in payload.get("output", []) if isinstance(payload, dict) else []:
        for content in item.get("content", []):
            if content.get("type") in {"output_text", "text"}:
                parts.append(content.get("text", ""))
    return "".join(parts)


async def generate_coaching(api_key, args, history):
    transcript_context = "\n".join(
        f"{turn['speaker']}: {turn['text']}" for turn in history[-10:]
    )
    payload = {
        "model": "gpt-5-mini",
        "instructions": build_instructions(args.language, args.meeting_type, args.account),
        "input": (
            "Generate the next coaching JSON for the seller based on this transcript. "
            "Only coach if the client turn contains an objection, buying signal, confusion, risk, or a useful opening.\n\n"
            f"{transcript_context}"
        ),
        "text": {"format": {"type": "json_object"}},
    }
    data = json.dumps(payload).encode("utf-8")

    def send_request():
        req = request.Request(
            "https://api.openai.com/v1/responses",
            data=data,
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            method="POST",
        )
        with request.urlopen(req, timeout=30) as response:
            return json.loads(response.read().decode("utf-8"))

    result = await asyncio.to_thread(send_request)
    return extract_response_text(result)


async def refine_coaching(api_key, args, history):
    try:
        coaching = await generate_coaching(api_key, args, history)
        emit("coach.completed", text=coaching, refined=True)
    except Exception as exc:
        emit("realtime.error", message=f"Coaching failed: {exc}")


async def receive_events(
    websocket,
    api_key,
    args,
    spec,
    history,
    role_state,
    response_state,
    coach_websocket=None,
    coach_spec=None,
    coach_state=None,
):
    partial_buffers = {}
    partial_coach_state = {}
    response_buffers = {}
    coaching_tasks = set()

    async for raw in websocket:
        event = json.loads(raw)
        event_type = event.get("type", "")
        speaker = current_speaker(spec, role_state)
        source = spec["source"]
        partial_key = f"{source}-{speaker}"

        if event_type in {"session.created", "session.updated"}:
            emit("realtime.status", status=event_type, speaker=speaker, source=spec["source"])

        elif event_type == "input_audio_buffer.speech_started":
            emit("speech.started", speaker=speaker, source=spec["source"])

        elif event_type == "input_audio_buffer.speech_stopped":
            emit("speech.stopped", speaker=speaker, source=spec["source"])

        elif event_type == "conversation.item.input_audio_transcription.delta":
            delta = event.get("delta", "")
            partial_buffers[partial_key] = f"{partial_buffers.get(partial_key, '')}{delta}"
            partial_text = partial_buffers[partial_key]
            emit("transcript.delta", text=delta, speaker=speaker, source=source)
            if should_emit_partial_coaching(speaker, partial_text, partial_coach_state, key=partial_key):
                quick_history = history_with_partial_turn(history, speaker, source, partial_text)
                emit(
                    "coach.completed",
                    text=json.dumps(quick_coaching_json(args.language, quick_history), ensure_ascii=False),
                    quick=True,
                    partial=True,
                )

        elif event_type == "conversation.item.input_audio_transcription.completed":
            text = event.get("transcript", "")
            commit_reason = next_commit_reason(response_state)
            phrase_text = append_phrase_fragment(response_state, partial_key, text)
            if not should_accept_transcript(speaker, text, args.language) and not (
                should_finalize_phrase(commit_reason) and phrase_text
            ):
                emit("transcript.rejected", text=text, speaker=speaker, source=source)
                continue

            if not should_finalize_phrase(commit_reason):
                if should_emit_partial_coaching(speaker, phrase_text, partial_coach_state, key=partial_key):
                    quick_history = history_with_partial_turn(history, speaker, source, phrase_text)
                    emit(
                        "coach.completed",
                        text=json.dumps(quick_coaching_json(args.language, quick_history), ensure_ascii=False),
                        quick=True,
                        partial=True,
                    )
                continue

            final_text = pop_phrase(response_state, partial_key) or phrase_text
            partial_buffers[partial_key] = ""
            turn, merged = add_or_merge_history_turn(
                history,
                {"speaker": speaker, "source": source, "text": final_text},
            )
            emit(
                "transcript.completed",
                text=turn["text"],
                speaker=speaker,
                source=source,
                merge_key=partial_key,
                replace_previous=merged,
            )
            if should_trigger_coaching(speaker, turn["text"]):
                emit("coach.completed", text=json.dumps(quick_coaching_json(args.language, history), ensure_ascii=False))
                if coach_websocket and coach_spec and coach_state is not None:
                    await request_realtime_coaching(coach_websocket, args, coach_spec, speaker, coach_state, turn["text"])
                elif spec.get("realtime_coach"):
                    await request_realtime_coaching(websocket, args, spec, speaker, response_state, turn["text"])
                else:
                    task = asyncio.create_task(refine_coaching(api_key, args, list(history)))
                    coaching_tasks.add(task)
                    task.add_done_callback(coaching_tasks.discard)

        elif event_type == "response.created":
            response_state["active"] = True

        elif event_type == "response.output_text.delta":
            response_id = event.get("response_id", "default")
            response_buffers[response_id] = f"{response_buffers.get(response_id, '')}{event.get('delta', '')}"
            emit("coach.delta", text=response_buffers[response_id], realtime=True)

        elif event_type == "response.output_text.done":
            response_id = event.get("response_id", "default")
            response_buffers[response_id] = event.get("text", response_buffers.get(response_id, ""))

        elif event_type == "response.done":
            response_state["active"] = False
            response_id = event.get("response", {}).get("id", "default")
            coaching = extract_response_text(event.get("response", {})) or response_buffers.get(response_id, "")
            if coaching:
                emit("coach.completed", text=coaching, refined=True, realtime=True)
            response_buffers.pop(response_id, None)

        elif event_type == "error":
            response_state["active"] = False
            emit("realtime.error", message=event.get("error", {}).get("message", "Realtime error"))


async def request_realtime_coaching(websocket, args, spec, speaker, response_state, phrase_text=None):
    if not spec.get("realtime_coach") or not should_request_realtime_coaching(speaker, phrase_text):
        return
    now = time.monotonic()
    if response_state.get("active"):
        return
    await websocket.send(json.dumps(client_phrase_item_event(phrase_text)))
    await websocket.send(json.dumps(coach_response_create_event(args)))
    response_state["active"] = True
    response_state["last_requested"] = now
    emit("coach.thinking", source=spec["source"], speaker=speaker, realtime=True)


async def commit_audio_targets(targets, spec, speaker, reason, args):
    selected_targets = [target for target in targets if should_commit_to_target(target, reason)]
    for target in selected_targets:
        if target["lane"] != "coach":
            remember_commit_reason(target["state"], reason)
    for target in selected_targets:
        await target["websocket"].send(json.dumps({"type": "input_audio_buffer.commit"}))
    if selected_targets:
        lanes = ",".join(target["lane"] for target in selected_targets)
        emit("audio.committed", source=spec["source"], speaker=speaker, reason=reason, lanes=lanes)


async def send_audio(targets, recorder, spec, stop_event, args, role_state):
    emit("audio.started", source=spec["source"], speaker=current_speaker(spec, role_state), sample_rate=SAMPLE_RATE)
    speech_active = False
    silence_seconds = 0.0
    speech_seconds_since_commit = 0.0
    chunk_seconds = CHUNK_FRAMES / SAMPLE_RATE
    while not stop_event.is_set():
        chunk = await asyncio.to_thread(recorder.record, CHUNK_FRAMES)
        append_event = json.dumps({
            "type": "input_audio_buffer.append",
            "audio": pcm16_base64(chunk)
        })
        for target in targets:
            await target["websocket"].send(append_event)
        if is_speech_chunk(chunk):
            speech_active = True
            silence_seconds = 0.0
            speech_seconds_since_commit += chunk_seconds
            if should_commit_audio(speech_active, silence_seconds, speech_seconds_since_commit):
                speaker = current_speaker(spec, role_state)
                await commit_audio_targets(targets, spec, speaker, "stream", args)
                speech_seconds_since_commit = 0.0
        elif speech_active:
            silence_seconds += chunk_seconds
            if should_commit_audio(speech_active, silence_seconds, speech_seconds_since_commit):
                speaker = current_speaker(spec, role_state)
                await commit_audio_targets(targets, spec, speaker, "silence", args)
                speech_active = False
                silence_seconds = 0.0
                speech_seconds_since_commit = 0.0
        await asyncio.sleep(0)


async def run_stream(api_key, args, spec, history, stop_event, role_state):
    websocket = await connect_transcription(api_key, args, spec)
    transcript_websocket = None
    with recorder_for_source(spec["source"]) as recorder:
        response_state = {"active": False, "last_requested": 0.0}
        targets = [
            {
                "lane": "coach" if spec.get("realtime_coach") else "transcript",
                "websocket": websocket,
                "state": response_state,
                "stream_commits": bool(spec.get("realtime_coach")),
            }
        ]
        tasks = [
            asyncio.create_task(receive_events(websocket, api_key, args, spec, history, role_state, response_state))
        ]

        if spec.get("realtime_coach"):
            transcript_spec = transcription_lane_spec(spec)
            transcript_websocket = await connect_transcription(api_key, args, transcript_spec)
            transcript_state = {"active": False, "last_requested": 0.0}
            targets.append({
                "lane": "transcript",
                "websocket": transcript_websocket,
                "state": transcript_state,
                "stream_commits": False,
            })
            tasks.append(asyncio.create_task(receive_events(
                transcript_websocket,
                api_key,
                args,
                transcript_spec,
                history,
                role_state,
                transcript_state,
                coach_websocket=websocket,
                coach_spec=spec,
                coach_state=response_state,
            )))

        tasks.append(asyncio.create_task(send_audio(targets, recorder, spec, stop_event, args, role_state)))
        done, pending = await asyncio.wait(
            tasks,
            return_when=asyncio.FIRST_EXCEPTION
        )
        for task in pending:
            task.cancel()
        await websocket.close()
        if transcript_websocket:
            await transcript_websocket.close()
        for task in done:
            if task.exception():
                raise task.exception()


async def read_control_commands(role_state, stop_event):
    while not stop_event.is_set():
        line = await asyncio.to_thread(sys.stdin.readline)
        if not line:
            return
        try:
            message = json.loads(line)
        except json.JSONDecodeError:
            continue
        if message.get("type") == "roleplay.speaker" and message.get("speaker") in {"Client", "You"}:
            role_state["speaker"] = message["speaker"]
            emit("roleplay.speaker", speaker=role_state["speaker"])


async def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--language", choices=["de", "ch", "en"], default="ch")
    parser.add_argument("--meeting-type", default="Discovery Call")
    parser.add_argument("--account", default="Client")
    parser.add_argument("--source", choices=["system", "microphone", "microphone-client", "microphone-roleplay", "mixed"], default="mixed")
    parser.add_argument("--roleplay-speaker", choices=["Client", "You"], default="Client")
    args = parser.parse_args()

    load_dotenv(ROOT / ".env.local", override=False)
    if FALLBACK_ENV.exists():
        load_dotenv(FALLBACK_ENV, override=False)

    api_key = os.getenv("OPENAI_API_KEY")
    if not api_key:
        emit("fatal", message="OPENAI_API_KEY is not configured.")
        return 2

    stop_event = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, stop_event.set)
        except NotImplementedError:
            pass

    specs = stream_specs(args.source)
    history = []
    role_state = {"speaker": args.roleplay_speaker}
    emit("realtime.connected", streams=specs)

    tasks = [
        asyncio.create_task(run_stream(api_key, args, spec, history, stop_event, role_state))
        for spec in specs
    ]
    if any(spec.get("roleplay") for spec in specs):
        tasks.append(asyncio.create_task(read_control_commands(role_state, stop_event)))

    done, pending = await asyncio.wait(
        tasks,
        return_when=asyncio.FIRST_EXCEPTION
    )
    for task in pending:
        task.cancel()
    for task in done:
        if task.exception():
            raise task.exception()
    emit("helper.done", seconds=round(time.monotonic(), 2))


if __name__ == "__main__":
    try:
        raise SystemExit(asyncio.run(main()))
    except Exception as exc:
        emit("fatal", message=str(exc))
        raise
