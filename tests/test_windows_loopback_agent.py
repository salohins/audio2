import importlib.util
from pathlib import Path

import numpy as np


MODULE_PATH = Path(__file__).resolve().parents[1] / "scripts" / "windows_loopback_agent.py"
spec = importlib.util.spec_from_file_location("windows_loopback_agent", MODULE_PATH)
agent = importlib.util.module_from_spec(spec)
spec.loader.exec_module(agent)


def test_english_instructions_forbid_german_output():
    instructions = agent.build_instructions("en", "Discovery Call", "Acme AG")

    assert "Output language: English only." in instructions
    assert "Do not answer in German or Swiss German" in instructions


def test_instructions_include_company_knowledge_context():
    instructions = agent.build_instructions("en", "Discovery Call", "Acme AG")

    assert "Company knowledge:" in instructions
    assert "Only mention services, examples, case studies, results, prices, guarantees, integrations, or proof" in instructions
    assert "Common Objections" in instructions


def test_mixed_source_uses_separate_speaker_roles():
    streams = agent.stream_specs("mixed")

    assert streams == [
        {"source": "system", "speaker": "Client", "noise_reduction": "far_field", "realtime_coach": True},
        {"source": "microphone", "speaker": "You", "noise_reduction": "near_field"},
    ]


def test_microphone_client_source_labels_mic_as_client():
    assert agent.stream_specs("microphone-client") == [
        {"source": "microphone", "speaker": "Client", "noise_reduction": "near_field", "realtime_coach": True}
    ]


def test_microphone_roleplay_source_is_dynamic():
    assert agent.stream_specs("microphone-roleplay") == [
        {"source": "microphone", "speaker": "Client", "noise_reduction": "near_field", "roleplay": True, "realtime_coach": True}
    ]
    assert agent.current_speaker(agent.stream_specs("microphone-roleplay")[0], {"speaker": "You"}) == "You"


def test_system_loopback_mixer_keeps_active_client_audio():
    silent = np.zeros((4, 1), dtype=np.float32)
    client_audio = np.array([[0.0], [0.2], [-0.2], [0.0]], dtype=np.float32)

    mixed = agent.mix_loopback_chunks([silent, client_audio])

    np.testing.assert_allclose(mixed, client_audio)


def test_system_loopback_mixer_combines_multiple_call_outputs_safely():
    first_output = np.array([[0.5], [0.5]], dtype=np.float32)
    second_output = np.array([[0.75], [0.75]], dtype=np.float32)

    mixed = agent.mix_loopback_chunks([first_output, second_output])

    np.testing.assert_allclose(mixed, np.array([[1.0], [1.0]], dtype=np.float32))


def test_event_output_is_safe_for_windows_charmap_stdout():
    line = agent.event_line("coach.completed", text="Use a first‑week pilot.")

    assert "\\u2011" in line
    line.encode("cp1252")


def test_transcription_socket_uses_transcription_intent():
    assert agent.realtime_transcription_url() == "wss://api.openai.com/v1/realtime?intent=transcription"


def test_client_realtime_socket_uses_conversation_model():
    assert agent.realtime_conversation_url() == "wss://api.openai.com/v1/realtime?model=gpt-realtime"


def test_client_stream_uses_realtime_conversation_session_for_fast_coaching():
    args = type("Args", (), {"language": "en", "meeting_type": "Discovery Call", "account": "Acme AG"})()
    spec = agent.stream_specs("system")[0]

    event = agent.session_update_event(args, spec)

    assert agent.audio_session_url(spec) == agent.realtime_conversation_url()
    assert event["session"]["type"] == "realtime"
    assert event["session"]["output_modalities"] == ["text"]
    assert "Return compact sales coaching JSON" in event["session"]["instructions"]
    assert "transcription" not in event["session"]["audio"]["input"]


def test_realtime_client_stream_has_separate_transcription_lane():
    args = type("Args", (), {"language": "en", "meeting_type": "Discovery Call", "account": "Acme AG"})()
    client_spec = agent.stream_specs("system")[0]
    transcript_spec = agent.transcription_lane_spec(client_spec)

    event = agent.session_update_event(args, transcript_spec)

    assert agent.audio_session_url(transcript_spec) == agent.realtime_transcription_url()
    assert event["session"]["type"] == "transcription"
    assert event["session"]["audio"]["input"]["transcription"]["model"] == "gpt-realtime-whisper"


def test_transcription_lane_ignores_mid_speech_stream_commits():
    assert agent.should_commit_to_target({"stream_commits": True}, "stream") is True
    assert agent.should_commit_to_target({"stream_commits": False}, "stream") is False
    assert agent.should_commit_to_target({"stream_commits": False}, "silence") is True


def test_seller_stream_stays_transcription_only():
    args = type("Args", (), {"language": "en", "meeting_type": "Discovery Call", "account": "Acme AG"})()
    spec = agent.stream_specs("microphone")[0]

    event = agent.session_update_event(args, spec)

    assert agent.audio_session_url(spec) == agent.realtime_transcription_url()
    assert event["session"]["type"] == "transcription"


def test_realtime_coaching_request_is_text_only_and_short():
    args = type("Args", (), {"language": "en", "meeting_type": "Discovery Call", "account": "Acme AG"})()

    event = agent.coach_response_create_event(args)

    assert event["type"] == "response.create"
    assert event["response"]["output_modalities"] == ["text"]
    assert "one compact JSON object" in event["response"]["instructions"]


def test_realtime_coaching_requires_accepted_client_phrase():
    assert agent.should_request_realtime_coaching("Client", "I would like to buy a website.") is True
    assert agent.should_request_realtime_coaching("Client", "") is False
    assert agent.should_request_realtime_coaching("Client", "ok") is False
    assert agent.should_request_realtime_coaching("You", "I would like to buy a website.") is False


def test_short_same_speaker_pause_merges_into_previous_context_turn():
    history = [
        {
            "speaker": "Client",
            "source": "system",
            "text": "I want a website",
            "last_at": 10.0,
        }
    ]
    turn, merged = agent.add_or_merge_history_turn(
        history,
        {"speaker": "Client", "source": "system", "text": "for my restaurant"},
        now=11.0,
    )

    assert merged is True
    assert turn["text"] == "I want a website for my restaurant"
    assert len(history) == 1


def test_long_pause_or_new_speaker_starts_new_context_turn():
    history = [
        {
            "speaker": "Client",
            "source": "system",
            "text": "I want a website",
            "last_at": 10.0,
        }
    ]

    _, merged_after_pause = agent.add_or_merge_history_turn(
        history,
        {"speaker": "Client", "source": "system", "text": "what about the price"},
        now=20.0,
    )
    _, merged_new_speaker = agent.add_or_merge_history_turn(
        history,
        {"speaker": "You", "source": "microphone", "text": "I can explain"},
        now=20.5,
    )

    assert merged_after_pause is False
    assert merged_new_speaker is False
    assert len(history) == 3


def test_realtime_transcription_model_defaults_to_streaming_model():
    assert agent.realtime_transcription_model() == "gpt-realtime-whisper"


def test_streaming_transcription_config_uses_minimal_delay_without_prompt():
    config = agent.transcription_config("en")

    assert config == {
        "model": "gpt-realtime-whisper",
        "language": "en",
        "delay": "minimal",
    }


def test_streaming_model_omits_server_turn_detection():
    assert agent.turn_detection_config() is None


def test_audio_level_detects_speech():
    silent = [0.0] * 2400
    speech = [0.08] * 2400

    assert agent.is_speech_chunk(silent) is False
    assert agent.is_speech_chunk(speech) is True


def test_audio_commits_during_ongoing_speech_for_low_latency():
    assert agent.STREAMING_COMMIT_SECONDS <= 0.5
    assert agent.should_commit_audio(
        speech_active=True,
        silence_seconds=0.0,
        speech_seconds_since_commit=agent.STREAMING_COMMIT_SECONDS,
    ) is True


def test_audio_commits_quickly_after_short_silence():
    assert agent.SILENCE_COMMIT_SECONDS <= 0.25
    assert agent.should_commit_audio(
        speech_active=True,
        silence_seconds=agent.SILENCE_COMMIT_SECONDS,
        speech_seconds_since_commit=0.0,
    ) is True


def test_stream_commit_keeps_phrase_open_until_silence_commit():
    state = {}

    agent.remember_commit_reason(state, "stream")
    assert agent.next_commit_reason(state) == "stream"
    assert agent.should_finalize_phrase("stream") is False

    assert agent.append_phrase_fragment(state, "system-Client", "I would like") == "I would like"
    assert agent.append_phrase_fragment(state, "system-Client", "to buy a website") == "I would like to buy a website"

    agent.remember_commit_reason(state, "silence")
    assert agent.next_commit_reason(state) == "silence"
    assert agent.should_finalize_phrase("silence") is True
    assert agent.pop_phrase(state, "system-Client") == "I would like to buy a website"


def test_realtime_coaching_can_send_full_client_phrase_as_text_context():
    event = agent.client_phrase_item_event("I would like to buy a website.")

    assert event["type"] == "conversation.item.create"
    assert event["item"]["role"] == "user"
    assert "I would like to buy a website." in event["item"]["content"][0]["text"]


def test_client_turns_are_the_only_default_coaching_trigger():
    assert agent.should_trigger_coaching("Client", "What about pricing?") is True
    assert agent.should_trigger_coaching("Client", "I would like to buy a website.") is True
    assert agent.should_trigger_coaching("You", "I can explain that.") is False
    assert agent.should_trigger_coaching("Client", "ok") is False
    assert agent.should_trigger_coaching("Client", "Hello, this is a live transcript test.") is False


def test_rejects_empty_or_obviously_wrong_transcripts():
    assert agent.should_accept_transcript("Client", "", "en") is False
    assert agent.should_accept_transcript("Client", "   ", "en") is False
    assert agent.should_accept_transcript("Client", "Unterstützung Einführung Änderung", "en") is False
    assert agent.should_accept_transcript("Client", "My concern is pricing and timing.", "en") is True


def test_quick_coaching_respects_english_language():
    payload = agent.quick_coaching_json(
        "en",
        [{"speaker": "Client", "text": "My concern is pricing and implementation time."}],
    )

    assert payload["language"] == "en"
    assert "budget" in payload["suggested_response"].lower()
    assert "Preis" not in payload["suggested_response"]


def test_quick_coaching_changes_by_objection_type():
    pricing = agent.quick_coaching_json(
        "en",
        [{"speaker": "Client", "text": "The price is too expensive for our budget."}],
    )
    security = agent.quick_coaching_json(
        "en",
        [{"speaker": "Client", "text": "We are worried about security and customer data."}],
    )

    assert pricing["suggested_response"] != security["suggested_response"]
    assert pricing["next_question"] != security["next_question"]
    assert "budget" in pricing["suggested_response"].lower()
    assert "security" in security["suggested_response"].lower()


def test_quick_coaching_handles_website_buying_intent():
    payload = agent.quick_coaching_json(
        "en",
        [{"speaker": "Client", "text": "I would like to buy a website."}],
    )

    assert "website" in payload["suggested_response"].lower()
    assert "goal" in payload["next_question"].lower() or "website" in payload["next_question"].lower()


def test_quick_coaching_includes_structured_cards_and_signal_metadata():
    payload = agent.quick_coaching_json(
        "en",
        [{"speaker": "Client", "text": "The price is too expensive for our budget."}],
    )

    assert payload["detected_signal"] == "pricing_objection"
    assert payload["meeting_stage"] == "objection"
    assert payload["cards"] == [
        {
            "type": "say_this",
            "priority": "high",
            "text": payload["suggested_response"],
        },
        {
            "type": "objection",
            "priority": "high",
            "text": payload["objection_reply"],
        },
        {
            "type": "ask_next",
            "priority": "medium",
            "text": payload["next_question"],
        },
    ]


def test_partial_coaching_triggers_before_completed_turn():
    state = {}

    assert agent.should_emit_partial_coaching(
        "Client",
        "I would like to buy a website",
        state,
        now=10.0,
        key="system-Client",
    ) is True
    assert state["system-Client"]["last_text"] == "I would like to buy a website"


def test_partial_coaching_throttles_small_repeated_deltas():
    state = {}

    assert agent.should_emit_partial_coaching(
        "Client",
        "I would like to buy a website",
        state,
        now=10.0,
        key="system-Client",
    ) is True
    assert agent.should_emit_partial_coaching(
        "Client",
        "I would like to buy a website.",
        state,
        now=10.2,
        key="system-Client",
    ) is False


def test_partial_coaching_ignores_seller_speech():
    assert agent.should_emit_partial_coaching(
        "You",
        "I would like to buy a website",
        {},
        now=10.0,
        key="microphone-You",
    ) is False
