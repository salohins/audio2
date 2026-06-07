import { createPartialTranscriptTurn, createTranscriptTurn, transcriptKey } from "../domain/transcriptTypes.js";

export function applyTranscriptCompleted(event, language, setTranscript, partialTranscriptRef) {
  const partialKey = transcriptKey(event);
  partialTranscriptRef.current[partialKey] = "";
  const completedTurn = createTranscriptTurn(event, language);
  setTranscript((current) => {
    const withoutPartial = current.filter((turn) => !turn.partialKey || turn.partialKey !== partialKey);
    if (event.replace_previous) {
      const mergeKey = event.merge_key || partialKey;
      const index = findLastMergeIndex(withoutPartial, mergeKey);
      if (index !== -1) {
        return withoutPartial.map((turn, turnIndex) => (turnIndex === index ? completedTurn : turn));
      }
    }
    return [...withoutPartial, completedTurn];
  });
}

export function applyTranscriptDelta(event, language, setTranscript, partialTranscriptRef) {
  const partialKey = transcriptKey(event);
  partialTranscriptRef.current[partialKey] = `${partialTranscriptRef.current[partialKey] || ""}${event.text || event.delta || ""}`;
  const text = partialTranscriptRef.current[partialKey];
  setTranscript((current) => [
    ...current.filter((turn) => !turn.partialKey || turn.partialKey !== partialKey),
    createPartialTranscriptTurn(event, language, text, partialKey)
  ]);
  return text;
}

function findLastMergeIndex(turns, mergeKey) {
  for (let index = turns.length - 1; index >= 0; index -= 1) {
    if (turns[index].mergeKey === mergeKey) return index;
  }
  return -1;
}
