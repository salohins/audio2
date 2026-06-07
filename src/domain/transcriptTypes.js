export function languageCode(language) {
  return language === "ch" ? "CH" : language.toUpperCase();
}

export function transcriptKey(event) {
  return `${event.source || "unknown"}-${event.speaker || "Client"}`;
}

export function createTranscriptTurn(event, language) {
  return {
    speaker: event.speaker || "Client",
    source: event.source || "unknown",
    mergeKey: event.merge_key || transcriptKey(event),
    language: languageCode(language),
    text: event.text || event.transcript || "",
    time: event.time || new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  };
}

export function createPartialTranscriptTurn(event, language, text, partialKey) {
  return {
    speaker: event.speaker || "Client",
    language: languageCode(language),
    text,
    time: "live",
    partialKey,
    isPartial: true
  };
}
