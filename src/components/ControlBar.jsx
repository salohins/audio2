import React from "react";
import { CircleStop, Gauge, MonitorUp, Play, Zap } from "lucide-react";

export function ControlBar({ status, confidence, coach, consent, isLive, onStart, onStop }) {
  return (
    <footer className="control-bar">
      <div className="connection">
        <MonitorUp size={17} />
        <div>
          <strong>Connection</strong>
          <span className={`status-pill ${status}`}>{status}</span>
        </div>
      </div>
      <div className="confidence">
        <Gauge size={18} />
        <div className="meter" style={{ "--value": `${confidence}%` }}><span>{confidence}%</span></div>
        <div>
          <strong>Confidence Score</strong>
          <span>{confidence >= 70 ? "Good, keep going" : "Needs more context"}</span>
        </div>
      </div>
      <div className="phrases">
        <Zap size={17} />
        {coach.quick_phrases.map((phrase) => <button key={phrase}>{phrase}</button>)}
      </div>
      <div className="session-actions">
        <button className="start" disabled={!consent || isLive} onClick={onStart}><Play size={18} /> Start listening</button>
        <button className="stop" disabled={!isLive} onClick={onStop}><CircleStop size={18} /> End session</button>
      </div>
    </footer>
  );
}
