import React from "react";
import { Bot, Copy, ShieldCheck, Sparkles, Target } from "lucide-react";
import { SignalCards } from "./SignalCards.jsx";

export function CoachPanel({ coach, draftResponse, copied, onCopy }) {
  return (
    <aside className="coach-panel">
      <CoachCard
        icon={<Bot size={18} />}
        title="Suggested Response"
        accent="teal"
        body={draftResponse || coach.suggested_response}
        helper={coach.why}
        action="Copy response"
        onCopy={() => onCopy(coach.suggested_response, "response")}
        copied={copied === "response"}
      />
      <CoachCard
        icon={<ShieldCheck size={18} />}
        title="Objection Handling"
        accent="amber"
        body={coach.objection || "No active objection detected."}
        helper={coach.objection_reply || "Keep discovery open and listen for timing, budget, security, or complexity concerns."}
        action="Copy reply"
        onCopy={() => onCopy(coach.objection_reply, "objection")}
        copied={copied === "objection"}
      />
      <CoachCard
        icon={<Target size={18} />}
        title="Next Best Question"
        accent="blue"
        body={coach.next_question}
        helper="Use this to move from interest to concrete buying criteria."
        action="Copy question"
        onCopy={() => onCopy(coach.next_question, "question")}
        copied={copied === "question"}
      />
      <SignalCards coach={coach} />
    </aside>
  );
}

function CoachCard({ icon, title, accent, body, helper, action, onCopy, copied }) {
  return (
    <article className={`coach-card ${accent}`}>
      <div className="panel-header">
        <div>{icon} {title}</div>
        <Sparkles size={16} />
      </div>
      <div className="coach-body">
        <p>{body}</p>
        <small>{helper}</small>
      </div>
      <button className="copy-button" onClick={onCopy}>
        <Copy size={16} />
        {copied ? "Copied" : action}
      </button>
    </article>
  );
}
