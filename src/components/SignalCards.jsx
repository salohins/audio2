import React from "react";

export function SignalCards({ coach }) {
  const cards = Array.isArray(coach.cards) ? coach.cards.filter((card) => card.text) : [];

  return (
    <section className="signal-cards">
      <div className="signal-meta">
        <span>{formatLabel(coach.detected_signal || "next_step_opportunity")}</span>
        <span>{formatLabel(coach.meeting_stage || "discovery")}</span>
      </div>
      {cards.length ? (
        <div className="signal-list">
          {cards.slice(0, 3).map((card, index) => (
            <article className={`signal-card ${card.priority}`} key={`${card.type}-${index}`}>
              <strong>{formatLabel(card.type)}</strong>
              <p>{card.text}</p>
            </article>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function formatLabel(value) {
  return String(value).replace(/_/g, " ");
}
