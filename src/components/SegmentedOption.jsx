import React from "react";

export function SegmentedOption({ active, onClick, label, sublabel, tag }) {
  return (
    <button className={`segmented ${active ? "active" : ""}`} onClick={onClick}>
      <span className="radio-dot" />
      <span>
        {label}
        {sublabel ? <small>{sublabel}</small> : null}
      </span>
      {tag ? <em>{tag}</em> : null}
    </button>
  );
}
