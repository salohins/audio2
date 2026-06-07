const signalTerms = [
  ["pricing_objection", "objection", ["price", "pricing", "budget", "cost", "expensive", "cheap"]],
  ["security_objection", "objection", ["security", "privacy", "data", "compliance", "gdpr", "risk"]],
  ["implementation_concern", "objection", ["complicated", "complex", "hard", "difficult", "implementation", "setup", "effort"]],
  ["timeline_signal", "discovery", ["time", "timing", "deadline", "soon", "late", "slow"]],
  ["decision_process", "closing", ["decision", "procurement", "contract", "approval", "boss", "team"]],
  ["buying_intent", "discovery", ["website", "web site", "landing page", "homepage", "buy", "buying", "purchase", "quote", "proposal", "project"]],
  ["unclear_need", "discovery", ["?", "why", "how", "what", "when"]]
];

const englishResponses = {
  pricing_objection: {
    suggested_response: "Anchor on outcome before defending price.",
    objection_reply: "Acknowledge budget pressure, then ask what result would make the investment feel justified.",
    next_question: "What budget range or business outcome would make this worth considering?",
    quick_phrases: ["Budget fit", "Outcome", "Pilot"]
  },
  security_objection: {
    suggested_response: "Treat security as a valid blocker, not a side note.",
    objection_reply: "Ask which data, access, or compliance requirement must be cleared first.",
    next_question: "Which security or data requirement would we need to clear first?",
    quick_phrases: ["Data", "Access", "Compliance"]
  },
  implementation_concern: {
    suggested_response: "Reduce the perceived rollout effort.",
    objection_reply: "Position the first step as a small pilot with minimal workflow change.",
    next_question: "Which part feels most likely to create extra work for your team?",
    quick_phrases: ["Small pilot", "Low effort", "Workflow"]
  },
  timeline_signal: {
    suggested_response: "Make the timing concrete.",
    objection_reply: "Acknowledge timing pressure and clarify what date or event is driving it.",
    next_question: "What timeline would feel realistic for a first useful pilot?",
    quick_phrases: ["Timeline", "Pilot date", "Driver"]
  },
  decision_process: {
    suggested_response: "Clarify the buying path.",
    objection_reply: "Ask who needs confidence and what evidence they need.",
    next_question: "Who else would need to be comfortable before this moves forward?",
    quick_phrases: ["Stakeholders", "Evidence", "Next step"]
  },
  buying_intent: {
    suggested_response: "Treat this as a buying signal and qualify before pitching.",
    objection_reply: "Slow down and clarify goal, audience, timeline, budget, and decision process.",
    next_question: "What should this accomplish for you: more leads, bookings, credibility, or something else?",
    quick_phrases: ["Goal", "Audience", "Timeline"]
  },
  unclear_need: {
    suggested_response: "Answer briefly, then turn it into discovery.",
    objection_reply: "Clarify the reason behind the question before going deep.",
    next_question: "What is the main concern behind that question?",
    quick_phrases: ["Brief answer", "Clarify", "Discovery"]
  },
  next_step_opportunity: {
    suggested_response: "Reflect the point and ask one focused follow-up.",
    objection_reply: "Keep discovery open before presenting a solution.",
    next_question: "What makes this most important for your team right now?",
    quick_phrases: ["Reflect", "Priority", "Follow-up"]
  }
};

export function instantCoachFromPartial({ speaker, text, language }) {
  const normalized = String(text || "").replace(/\s+/g, " ").trim();
  if (speaker !== "Client" || normalized.length < 4) return null;

  const { signal, stage } = classifyInstantSignal(normalized);
  if (normalized.length < 10 && signal === "next_step_opportunity") return null;
  const response = language === "en" ? englishResponses[signal] : localizedFallback(signal, language);

  return {
    suggested_response: response.suggested_response,
    why: "Instant local hint from the live partial transcript.",
    objection: normalized,
    objection_reply: response.objection_reply,
    next_question: response.next_question,
    confidence: signal === "next_step_opportunity" ? 0.48 : 0.62,
    quick_phrases: response.quick_phrases,
    language,
    detected_signal: signal,
    meeting_stage: stage,
    cards: [
      { type: "say_this", priority: "high", text: response.suggested_response },
      { type: "ask_next", priority: "high", text: response.next_question },
      { type: signal.includes("objection") ? "objection" : "info", priority: "medium", text: response.objection_reply }
    ]
  };
}

export function classifyInstantSignal(text) {
  const lowered = String(text || "").toLowerCase();
  for (const [signal, stage, terms] of signalTerms) {
    if (terms.some((term) => lowered.includes(term))) {
      return { signal, stage };
    }
  }
  return { signal: "next_step_opportunity", stage: "discovery" };
}

function localizedFallback(signal, language) {
  if (language === "de") {
    return {
      suggested_response: "Kurz spiegeln und sofort eine konkrete Folgefrage stellen.",
      objection_reply: "Nicht argumentieren, bevor Ziel, Aufwand, Timing oder Risiko klar ist.",
      next_question: "Was ist fuer Sie an diesem Punkt gerade am wichtigsten?",
      quick_phrases: ["Spiegeln", "Prioritaet", "Naechste Frage"]
    };
  }

  return {
    suggested_response: "Kurz ufneh und direkt e klaari Folgefrag stelle.",
    objection_reply: "Noed z frueh argumentiere, zerscht Ziel, Ufwand, Timing oder Risiko klaere.",
    next_question: "Was isch fuer euch a dem Punkt grad am wichtigste?",
    quick_phrases: ["Ufneh", "Prioritaet", "Folgefrag"]
  };
}
