const defaultCoach = {
  suggested_response:
    "Verstehe. Der wichtigste Punkt ist: wenig Aufwand, klare Wirkung. Wir starten mit einem schlanken Setup und zeigen dem Team nur die Impulse, die im Gespraech wirklich helfen.",
  why: "Adressiert Einfachheit und Zeitdruck, ohne defensiv zu wirken.",
  objection: "Kei Ziit fuer komplexi System.",
  objection_reply:
    "Betonen Sie kurze Einfuehrung, geringe Prozessaenderung und klare Unterstuetzung im bestehenden Workflow.",
  next_question:
    "Was muesste in den ersten 30 Tagen passieren, damit Sie sagen: Das war einfach und nuetzlich?",
  confidence: 0.78,
  quick_phrases: ["Wenig Aufwand", "Bestehender Workflow", "30-Tage-Erfolg"],
  language: "ch",
  detected_signal: "implementation_concern",
  meeting_stage: "objection",
  cards: []
};

const waitingCoach = {
  suggested_response: "Listening for the next client signal.",
  why: "The coach will update after a client objection, question, or buying signal.",
  objection: "",
  objection_reply: "No live client signal detected yet.",
  next_question: "Wait for the client's next meaningful turn.",
  confidence: 0.2,
  quick_phrases: ["Listening", "Client signal", "Next turn"],
  language: "en",
  detected_signal: "next_step_opportunity",
  meeting_stage: "opening",
  cards: []
};

export function waitingCoachFor(language) {
  if (language === "en") return waitingCoach;

  return {
    ...waitingCoach,
    suggested_response: "Ich warte auf das naechste Kundensignal.",
    why: "Der Coach aktualisiert sich nach einem Einwand, einer Frage oder einem Kaufsignal.",
    objection_reply: "Noch kein Live-Kundensignal erkannt.",
    next_question: "Warte auf den naechsten relevanten Kundensatz.",
    quick_phrases: ["Warten", "Kundensignal", "Naechster Satz"],
    language
  };
}

export function normalizeCoachPayload(parsed) {
  const suggestedResponse = String(parsed.suggested_response || "");
  const objectionReply = String(parsed.objection_reply || "");
  const nextQuestion = String(parsed.next_question || "");

  return {
    suggested_response: suggestedResponse,
    why: String(parsed.why || ""),
    objection: String(parsed.objection || ""),
    objection_reply: objectionReply,
    next_question: nextQuestion,
    confidence: Number(parsed.confidence || 0.5),
    quick_phrases: Array.isArray(parsed.quick_phrases) ? parsed.quick_phrases.slice(0, 5) : [],
    language: String(parsed.language || "mixed"),
    detected_signal: String(parsed.detected_signal || "next_step_opportunity"),
    meeting_stage: String(parsed.meeting_stage || "discovery"),
    cards: Array.isArray(parsed.cards) ? parsed.cards.slice(0, 5).map(normalizeCard) : fallbackCards(suggestedResponse, objectionReply, nextQuestion)
  };
}

export function parseCoachPayload(text) {
  try {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start === -1 || end === -1) throw new Error("No JSON object found");
    return normalizeCoachPayload(JSON.parse(text.slice(start, end + 1)));
  } catch {
    return {
      ...defaultCoach,
      suggested_response: text || defaultCoach.suggested_response,
      why: "Live model output could not be parsed as JSON, so it is shown directly.",
      confidence: 0.55
    };
  }
}

function normalizeCard(card) {
  return {
    type: String(card.type || "info"),
    priority: String(card.priority || "medium"),
    text: String(card.text || "")
  };
}

function fallbackCards(suggestedResponse, objectionReply, nextQuestion) {
  return [
    { type: "say_this", priority: "high", text: suggestedResponse },
    { type: "objection", priority: "medium", text: objectionReply },
    { type: "ask_next", priority: "medium", text: nextQuestion }
  ].filter((card) => card.text);
}
