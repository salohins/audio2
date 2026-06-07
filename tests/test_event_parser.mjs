import assert from "node:assert/strict";
import { applyTranscriptCompleted } from "../src/realtime/eventParser.js";

let transcript = [
  {
    speaker: "Client",
    source: "system",
    mergeKey: "system-Client",
    language: "EN",
    text: "I want a website",
    time: "12:00"
  }
];
const partialTranscriptRef = { current: { "system-Client": "for my restaurant" } };

applyTranscriptCompleted(
  {
    type: "transcript.completed",
    speaker: "Client",
    source: "system",
    text: "I want a website for my restaurant",
    merge_key: "system-Client",
    replace_previous: true,
    time: "12:01"
  },
  "en",
  (updater) => {
    transcript = updater(transcript);
  },
  partialTranscriptRef
);

assert.equal(transcript.length, 1);
assert.equal(transcript[0].text, "I want a website for my restaurant");
assert.equal(transcript[0].time, "12:01");
assert.equal(partialTranscriptRef.current["system-Client"], "");

console.log("event parser merge tests passed");
