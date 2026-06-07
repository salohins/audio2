import React from "react";
import { createRealtimeAnswer } from "../app/apiClient.js";
import { parseCoachPayload } from "../domain/coachingTypes.js";
import { applyTranscriptCompleted, applyTranscriptDelta } from "./eventParser.js";

export function useRealtimeSession({
  language,
  addEvent,
  setStatus,
  setStatusDetail,
  setTranscript,
  setCoach,
  setDraftResponse,
  partialTranscriptRef
}) {
  const pcRef = React.useRef(null);
  const streamRef = React.useRef(null);
  const channelRef = React.useRef(null);
  const responseBufferRef = React.useRef("");

  const stopBrowserSession = React.useCallback(() => {
    channelRef.current?.close();
    pcRef.current?.close();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    channelRef.current = null;
    pcRef.current = null;
    streamRef.current = null;
    responseBufferRef.current = "";
  }, []);

  const handleServerEvent = React.useCallback(
    (event) => {
      if (event.type === "session.created" || event.type === "session.updated") {
        addEvent(event.type.replace("session.", "Session "));
      }

      if (event.type === "input_audio_buffer.speech_started") {
        setStatusDetail("Speech detected");
      }

      if (event.type === "conversation.item.input_audio_transcription.completed" && event.transcript) {
        applyTranscriptCompleted({ ...event, text: event.transcript, speaker: "Speaker", source: "browser" }, language, setTranscript, partialTranscriptRef);
      }

      if (event.type === "conversation.item.input_audio_transcription.delta" && event.delta) {
        applyTranscriptDelta({ ...event, text: event.delta, speaker: "Speaker", source: "browser" }, language, setTranscript, partialTranscriptRef);
      }

      if (event.type === "response.output_text.delta" && event.delta) {
        responseBufferRef.current += event.delta;
        setDraftResponse(responseBufferRef.current);
      }

      if (event.type === "response.output_text.done") {
        const finalText = event.text || responseBufferRef.current;
        if (finalText) setCoach(parseCoachPayload(finalText));
        responseBufferRef.current = "";
        setDraftResponse("");
        addEvent("Coaching updated");
      }

      if (event.type === "response.done" && responseBufferRef.current) {
        setCoach(parseCoachPayload(responseBufferRef.current));
        responseBufferRef.current = "";
        setDraftResponse("");
      }

      if (event.type === "error") {
        setStatusDetail(event.error?.message || "Realtime error");
        addEvent("Realtime error");
      }
    },
    [addEvent, language, partialTranscriptRef, setCoach, setDraftResponse, setStatusDetail, setTranscript]
  );

  const startBrowserSession = React.useCallback(
    async ({ audioSource, meetingType, account }) => {
      const stream =
        audioSource === "shared"
          ? await navigator.mediaDevices.getDisplayMedia({
              video: true,
              audio: {
                echoCancellation: true,
                noiseSuppression: false,
                autoGainControl: false
              }
            })
          : await navigator.mediaDevices.getUserMedia({
              audio: {
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true
              }
            });

      streamRef.current = stream;
      const audioTracks = stream.getAudioTracks();
      if (!audioTracks.length) {
        throw new Error("No audio track was selected.");
      }

      const pc = new RTCPeerConnection();
      pcRef.current = pc;
      audioTracks.forEach((track) => pc.addTrack(track, stream));

      const channel = pc.createDataChannel("oai-events");
      channelRef.current = channel;
      channel.addEventListener("open", () => {
        setStatus("connected");
        setStatusDetail("Listening and coaching");
        addEvent("Realtime connected");
      });
      channel.addEventListener("message", (message) => {
        handleServerEvent(JSON.parse(message.data));
      });

      pc.addEventListener("connectionstatechange", () => {
        if (pc.connectionState === "failed" || pc.connectionState === "disconnected") {
          setStatusDetail(`WebRTC ${pc.connectionState}`);
        }
      });

      setStatusDetail("Creating realtime session");
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      const params = new URLSearchParams({
        language,
        meetingType,
        account,
        audioSource: audioSource === "shared" ? "shared" : "microphone"
      });

      const answer = await createRealtimeAnswer(params, offer.sdp);
      await pc.setRemoteDescription(answer);
    },
    [addEvent, handleServerEvent, language, setStatus, setStatusDetail]
  );

  return { startBrowserSession, stopBrowserSession };
}
