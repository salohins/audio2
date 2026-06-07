import React from "react";
import { Activity, SlidersHorizontal, Sparkles } from "lucide-react";

export function TranscriptPanel({ transcript, transcriptListRef, draftResponse, statusDetail }) {
  return (
    <section className="transcript-panel">
      <div className="panel-header">
        <div><Activity size={16} /> Live Transcript</div>
        <button className="icon-button" title="Filter transcript"><SlidersHorizontal size={16} /></button>
      </div>
      <div className="transcript-list" ref={transcriptListRef}>
        {transcript.map((turn, index) => (
          <article className={`turn ${turn.speaker === "You" ? "is-you" : ""}`} key={`${turn.time}-${index}`}>
            <div className="avatar">{turn.speaker === "You" ? "ME" : turn.speaker.slice(0, 2).toUpperCase()}</div>
            <div className="turn-body">
              <div className="turn-meta">
                <strong>{turn.speaker}</strong>
                <span>{turn.language}</span>
                <time>{turn.time}</time>
              </div>
              <p>{turn.text}{turn.isPartial ? <span className="typing-caret">|</span> : null}</p>
            </div>
          </article>
        ))}
      </div>
      <div className="listening-row">
        <Sparkles size={16} />
        <span>{draftResponse ? "AI is drafting..." : statusDetail}</span>
        <i />
      </div>
    </section>
  );
}
