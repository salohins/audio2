import React from "react";
import {
  AudioLines,
  BookOpen,
  ChevronDown,
  Clipboard,
  Headphones,
  Languages,
  Mic,
  RefreshCcw,
  ShieldCheck,
  SlidersHorizontal
} from "lucide-react";
import { loadKnowledge, saveKnowledge, startWindowsListener, stopWindowsListener, setRoleplaySpeaker as sendRoleplaySpeaker } from "./apiClient.js";
import { CoachPanel } from "../components/CoachPanel.jsx";
import { ConsentBanner } from "../components/ConsentBanner.jsx";
import { ControlBar } from "../components/ControlBar.jsx";
import { KnowledgeSettings } from "../components/KnowledgeSettings.jsx";
import { SegmentedOption } from "../components/SegmentedOption.jsx";
import { TranscriptPanel } from "../components/TranscriptPanel.jsx";
import { waitingCoachFor } from "../domain/coachingTypes.js";
import { initialMeetingState, meetingTypes } from "../domain/meetingState.js";
import { useRealtimeSession } from "../realtime/useRealtimeSession.js";
import { useWindowsListener } from "../realtime/useWindowsListener.js";

const helperSources = new Set(["windows", "microphone", "mic-client", "roleplay"]);
const fallbackKnowledgeFields = [
  { id: "company", label: "Company overview", placeholder: "Who you are and what makes you different." },
  { id: "services", label: "Services and offers", placeholder: "What you sell and how you deliver it." },
  { id: "targetClients", label: "Target clients", placeholder: "Who you serve best." },
  { id: "proof", label: "Proof and examples", placeholder: "Only real examples the coach may mention." },
  { id: "objections", label: "Objections", placeholder: "Common objections and approved answers." },
  { id: "guardrails", label: "Do not claim", placeholder: "Claims the coach must not invent." },
  { id: "salesPlaybook", label: "Sales playbook", placeholder: "Discovery questions and next steps." }
];

export function App() {
  const [language, setLanguage] = React.useState(initialMeetingState.language);
  const [meetingType, setMeetingType] = React.useState(initialMeetingState.meetingType);
  const [account, setAccount] = React.useState(initialMeetingState.account);
  const [audioSource, setAudioSource] = React.useState(initialMeetingState.audioSource);
  const [roleplaySpeaker, setRoleplaySpeaker] = React.useState(initialMeetingState.roleplaySpeaker);
  const [consent, setConsent] = React.useState(false);
  const [status, setStatus] = React.useState("idle");
  const [statusDetail, setStatusDetail] = React.useState("Ready");
  const [transcript, setTranscript] = React.useState([]);
  const [coach, setCoach] = React.useState(() => waitingCoachFor("ch"));
  const [draftResponse, setDraftResponse] = React.useState("");
  const [events, setEvents] = React.useState([]);
  const [copied, setCopied] = React.useState("");
  const [knowledgeOpen, setKnowledgeOpen] = React.useState(false);
  const [knowledgeFields, setKnowledgeFields] = React.useState(fallbackKnowledgeFields);
  const [knowledge, setKnowledge] = React.useState({});
  const [knowledgeSaving, setKnowledgeSaving] = React.useState(false);
  const [knowledgeError, setKnowledgeError] = React.useState("");
  const [knowledgeSaved, setKnowledgeSaved] = React.useState(false);

  const partialTranscriptRef = React.useRef({});
  const transcriptListRef = React.useRef(null);
  const isLive = status === "connecting" || status === "connected";

  const addEvent = React.useCallback((label) => {
    const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    setEvents((current) => [{ label, time }, ...current].slice(0, 8));
  }, []);

  const { startBrowserSession, stopBrowserSession } = useRealtimeSession({
    language,
    addEvent,
    setStatus,
    setStatusDetail,
    setTranscript,
    setCoach,
    setDraftResponse,
    partialTranscriptRef
  });

  useWindowsListener({
    language,
    addEvent,
    setStatus,
    setStatusDetail,
    setTranscript,
    setCoach,
    setDraftResponse,
    partialTranscriptRef
  });

  const copyText = React.useCallback(async (text, label) => {
    await navigator.clipboard.writeText(text);
    setCopied(label);
    window.setTimeout(() => setCopied(""), 1400);
  }, []);

  const stopSession = React.useCallback(() => {
    stopBrowserSession();
    setDraftResponse("");
    setStatus("idle");
    setStatusDetail("Stopped");
    addEvent("Session stopped");
  }, [addEvent, stopBrowserSession]);

  React.useEffect(() => stopSession, [stopSession]);

  React.useEffect(() => {
    let active = true;
    loadKnowledge()
      .then((payload) => {
        if (!active) return;
        setKnowledgeFields(payload.fields || fallbackKnowledgeFields);
        setKnowledge(payload.knowledge || {});
      })
      .catch((error) => {
        if (active) setKnowledgeError(error.message);
      });
    return () => {
      active = false;
    };
  }, []);

  React.useEffect(() => {
    if (!isLive && transcript.length === 0) {
      setCoach(waitingCoachFor(language));
    }
  }, [isLive, language, transcript.length]);

  React.useEffect(() => {
    const list = transcriptListRef.current;
    if (list) {
      list.scrollTop = list.scrollHeight;
    }
  }, [transcript]);

  const setRoleplayRole = React.useCallback(async (speaker) => {
    setRoleplaySpeaker(speaker);
    if (isLive && audioSource === "roleplay") {
      await sendRoleplaySpeaker(speaker);
    }
  }, [audioSource, isLive]);

  const startSession = React.useCallback(async () => {
    if (!consent || isLive) return;

    try {
      setStatus("connecting");
      setStatusDetail(helperSources.has(audioSource) ? "Starting local audio listener" : "Requesting audio");
      addEvent("Starting session");
      setTranscript([]);
      setCoach(waitingCoachFor(language));
      setDraftResponse("");
      partialTranscriptRef.current = {};

      if (helperSources.has(audioSource)) {
        await startWindowsListener({
          language,
          meetingType,
          account,
          source: audioSource === "windows" ? "mixed" : audioSource === "mic-client" ? "microphone-client" : audioSource === "roleplay" ? "microphone-roleplay" : "microphone",
          roleplaySpeaker
        });
        setStatusDetail(audioSource === "windows" ? "Waiting for Windows audio" : audioSource === "mic-client" ? "Waiting for test client microphone" : audioSource === "roleplay" ? `Waiting for roleplay microphone as ${roleplaySpeaker}` : "Waiting for microphone audio");
        return;
      }

      await startBrowserSession({ audioSource, meetingType, account });
    } catch (error) {
      stopSession();
      setStatus("error");
      setStatusDetail(error.message);
      addEvent("Start failed");
    }
  }, [account, addEvent, audioSource, consent, isLive, language, meetingType, roleplaySpeaker, startBrowserSession, stopSession]);

  const stopAll = React.useCallback(async () => {
    if (helperSources.has(audioSource)) {
      await stopWindowsListener();
    }
    stopSession();
  }, [audioSource, stopSession]);

  const updateKnowledge = React.useCallback((field, value) => {
    setKnowledge((current) => ({ ...current, [field]: value }));
    setKnowledgeSaved(false);
    setKnowledgeError("");
  }, []);

  const persistKnowledge = React.useCallback(async () => {
    try {
      setKnowledgeSaving(true);
      setKnowledgeError("");
      const payload = await saveKnowledge(knowledge);
      setKnowledgeFields(payload.fields || fallbackKnowledgeFields);
      setKnowledge(payload.knowledge || knowledge);
      setKnowledgeSaved(true);
      addEvent("Knowledge saved");
    } catch (error) {
      setKnowledgeError(error.message);
    } finally {
      setKnowledgeSaving(false);
    }
  }, [addEvent, knowledge]);

  const confidence = Math.round((coach.confidence || 0) * 100);

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark"><AudioLines size={26} /></div>
          <div>
            <h1>CallCoach AI</h1>
            <p>AI Sales Call Coach</p>
          </div>
        </div>

        <section className="setup-section">
          <div className="section-title"><SlidersHorizontal size={15} /> Meeting Setup</div>
          <label className="field">
            <span>Meeting type</span>
            <select value={meetingType} onChange={(event) => setMeetingType(event.target.value)} disabled={isLive}>
              {meetingTypes.map((type) => <option key={type}>{type}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Account</span>
            <input value={account} onChange={(event) => setAccount(event.target.value)} disabled={isLive} />
          </label>
        </section>

        <section className="setup-section">
          <div className="section-title"><Languages size={15} /> Language Mode</div>
          <SegmentedOption active={language === "de"} onClick={() => setLanguage("de")} label="Deutsch" />
          <SegmentedOption active={language === "ch"} onClick={() => setLanguage("ch")} label="Schweizerdeutsch" tag="AI" />
          <SegmentedOption active={language === "en"} onClick={() => setLanguage("en")} label="English" />
        </section>

        <section className="setup-section">
          <div className="section-title"><ShieldCheck size={15} /> Consent Status</div>
          <ConsentBanner consent={consent} onChange={setConsent} />
        </section>

        <section className="setup-section">
          <div className="section-title"><Mic size={15} /> Audio Source</div>
          <SegmentedOption active={audioSource === "windows"} onClick={() => setAudioSource("windows")} label="Windows call audio" sublabel="Zoom, Teams, WhatsApp plus microphone" />
          <SegmentedOption active={audioSource === "microphone"} onClick={() => setAudioSource("microphone")} label="Microphone" sublabel="Your microphone audio" />
          <SegmentedOption active={audioSource === "mic-client"} onClick={() => setAudioSource("mic-client")} label="Test mic as client" sublabel="Use your mic to test buyer responses" />
          <SegmentedOption active={audioSource === "roleplay"} onClick={() => setAudioSource("roleplay")} label="Roleplay mic" sublabel="Switch between buyer and seller" />
          <SegmentedOption active={audioSource === "shared"} onClick={() => setAudioSource("shared")} label="Browser shared audio" sublabel="Choose a tab/window with audio" />
          {audioSource === "roleplay" ? (
            <div className="roleplay-toggle">
              <button className={roleplaySpeaker === "Client" ? "active" : ""} onClick={() => setRoleplayRole("Client")}>Client</button>
              <button className={roleplaySpeaker === "You" ? "active" : ""} onClick={() => setRoleplayRole("You")}>You</button>
            </div>
          ) : null}
        </section>
      </aside>

      <section className="workspace">
        <header className="topbar">
          <div className="live-chip"><span /> {status === "connected" ? "Live Coaching" : "Ready to Coach"}</div>
          <div className="call-title">
            {account} - {meetingType}
            <ChevronDown size={16} />
          </div>
          <div className="topbar-actions">
            <button className="ghost" onClick={() => setKnowledgeOpen(true)}><BookOpen size={16} /> Knowledge</button>
            <button className="ghost"><Clipboard size={16} /> Notes</button>
            <button className="ghost"><RefreshCcw size={16} /> Reset</button>
          </div>
        </header>

        <div className="main-grid">
          <TranscriptPanel transcript={transcript} transcriptListRef={transcriptListRef} draftResponse={draftResponse} statusDetail={statusDetail} />
          <CoachPanel coach={coach} draftResponse={draftResponse} copied={copied} onCopy={copyText} />
        </div>

        <ControlBar status={status} confidence={confidence} coach={coach} consent={consent} isLive={isLive} onStart={startSession} onStop={stopAll} />
      </section>

      <aside className="event-rail">
        <div className="section-title"><Headphones size={15} /> Events</div>
        <div className="event-list">
          {events.length === 0 ? <p className="empty">No realtime events yet.</p> : events.map((event) => (
            <div className="event-item" key={`${event.label}-${event.time}`}>
              <span>{event.label}</span>
              <time>{event.time}</time>
            </div>
          ))}
        </div>
      </aside>

      <KnowledgeSettings
        fields={knowledgeFields}
        knowledge={knowledge}
        open={knowledgeOpen}
        saving={knowledgeSaving}
        error={knowledgeError}
        saved={knowledgeSaved}
        onChange={updateKnowledge}
        onClose={() => setKnowledgeOpen(false)}
        onSave={persistKnowledge}
      />
    </main>
  );
}
