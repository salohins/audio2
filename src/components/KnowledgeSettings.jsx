import React from "react";
import { BookOpen, Save, X } from "lucide-react";

export function KnowledgeSettings({
  fields,
  knowledge,
  open,
  saving,
  error,
  saved,
  onChange,
  onClose,
  onSave
}) {
  if (!open) return null;

  return (
    <div className="knowledge-overlay" role="dialog" aria-modal="true" aria-labelledby="knowledge-title">
      <section className="knowledge-panel">
        <header className="knowledge-header">
          <div>
            <h2 id="knowledge-title"><BookOpen size={18} /> Knowledge Settings</h2>
            <p>Saved facts are used by the coach. Anything not written here should not be claimed.</p>
          </div>
          <button className="icon-button" onClick={onClose} title="Close knowledge settings"><X size={16} /></button>
        </header>

        <div className="knowledge-fields">
          {fields.map((field) => (
            <label className="knowledge-field" key={field.id}>
              <span>{field.label}</span>
              <textarea
                value={knowledge[field.id] || ""}
                placeholder={field.placeholder}
                onChange={(event) => onChange(field.id, event.target.value)}
              />
            </label>
          ))}
        </div>

        <footer className="knowledge-footer">
          <span className={error ? "knowledge-error" : saved ? "knowledge-saved" : ""}>
            {error || (saved ? "Knowledge saved" : "Only saved knowledge is used in new sessions.")}
          </span>
          <button className="save-knowledge" onClick={onSave} disabled={saving}>
            <Save size={16} />
            {saving ? "Saving" : "Save knowledge"}
          </button>
        </footer>
      </section>
    </div>
  );
}
