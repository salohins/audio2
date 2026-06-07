import React from "react";
import { parseCoachPayload } from "../domain/coachingTypes.js";
import { instantCoachFromPartial } from "../domain/instantCoaching.js";
import { applyTranscriptCompleted, applyTranscriptDelta } from "./eventParser.js";

export function useWindowsListener({
  language,
  addEvent,
  setStatus,
  setStatusDetail,
  setTranscript,
  setCoach,
  setDraftResponse,
  partialTranscriptRef
}) {
  React.useEffect(() => {
    const events = new EventSource("/api/events");
    events.onmessage = (message) => {
      const event = JSON.parse(message.data);

      if (event.type === "windows.started" || event.type === "realtime.connected") {
        setStatus("connected");
        setStatusDetail("Windows system audio listener active");
        addEvent(event.type === "windows.started" ? "Windows listener started" : "Realtime connected");
      }

      if (event.type === "windows.stopped") {
        setStatus("idle");
        setStatusDetail("Windows listener stopped");
        addEvent("Windows listener stopped");
      }

      if (event.type === "audio.device") {
        addEvent(`Audio device: ${event.source}`);
      }

      if (event.type === "speech.started") {
        setStatusDetail(`${event.speaker || "Speaker"} is speaking`);
      }

      if (event.type === "transcript.completed" && event.text) {
        applyTranscriptCompleted(event, language, setTranscript, partialTranscriptRef);
      }

      if (event.type === "transcript.delta" && event.text) {
        const partialText = applyTranscriptDelta(event, language, setTranscript, partialTranscriptRef);
        const instantCoach = instantCoachFromPartial({
          speaker: event.speaker || "Client",
          text: partialText,
          language
        });
        if (instantCoach) {
          setCoach(instantCoach);
          setDraftResponse("");
        }
      }

      if (event.type === "coach.thinking") {
        setDraftResponse("Reading the client turn and preparing a response...");
        addEvent("Coach thinking");
      }

      if (event.type === "coach.delta") {
        setDraftResponse(event.text || "");
      }

      if (event.type === "coach.completed" && event.text) {
        setCoach(parseCoachPayload(event.text));
        setDraftResponse("");
        addEvent("Coaching updated");
      }

      if (event.type === "transcript.rejected") {
        addEvent(`Rejected ${event.speaker || "speaker"} transcript`);
      }

      if (event.type === "helper.stderr") {
        setStatusDetail(event.message || "Helper message");
        addEvent("Helper message");
      }

      if (event.type === "realtime.error" || event.type === "fatal") {
        setStatus("error");
        setStatusDetail(event.message || "Windows listener error");
        addEvent("Listener error");
      }
    };
    return () => events.close();
  }, [addEvent, language, partialTranscriptRef, setCoach, setDraftResponse, setStatus, setStatusDetail, setTranscript]);
}
