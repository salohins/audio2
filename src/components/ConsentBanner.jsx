import React from "react";
import { BadgeCheck } from "lucide-react";

export function ConsentBanner({ consent, onChange }) {
  return (
    <label className={`consent ${consent ? "is-on" : ""}`}>
      <input type="checkbox" checked={consent} onChange={(event) => onChange(event.target.checked)} />
      <BadgeCheck size={18} />
      <span>I have participant consent for live transcription and coaching.</span>
    </label>
  );
}
