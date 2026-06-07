import fs from "node:fs";
import path from "node:path";

export const knowledgeFields = [
  {
    id: "company",
    label: "Company overview",
    file: "company.md",
    placeholder: "Who you are, your positioning, your tone, and what makes you different."
  },
  {
    id: "services",
    label: "Services and offers",
    file: "product.md",
    placeholder: "What you sell, packages, deliverables, pricing rules, timelines, and boundaries."
  },
  {
    id: "targetClients",
    label: "Target clients",
    file: "target-clients.md",
    placeholder: "Ideal customers, industries, company sizes, buyer roles, and bad-fit clients."
  },
  {
    id: "proof",
    label: "Proof and examples",
    file: "proof.md",
    placeholder: "Only real examples, case studies, results, testimonials, or portfolio claims the coach may mention."
  },
  {
    id: "objections",
    label: "Objections",
    file: "objections.md",
    placeholder: "Common objections and approved ways to answer them."
  },
  {
    id: "guardrails",
    label: "Do not claim",
    file: "guardrails.md",
    placeholder: "Claims, examples, guarantees, prices, or services the coach must not invent or mention."
  },
  {
    id: "salesPlaybook",
    label: "Sales playbook",
    file: "sales-playbook.md",
    placeholder: "Discovery questions, qualification rules, preferred next steps, and sales style."
  }
];

export function readKnowledge(rootDir) {
  ensureKnowledgeDir(rootDir);
  return Object.fromEntries(
    knowledgeFields.map((field) => [field.id, readKnowledgeField(rootDir, field)])
  );
}

export function writeKnowledge(rootDir, payload) {
  ensureKnowledgeDir(rootDir);
  const next = {};
  for (const field of knowledgeFields) {
    const value = sanitizeKnowledgeValue(payload?.[field.id]);
    fs.writeFileSync(knowledgePath(rootDir, field.file), value, "utf8");
    next[field.id] = value;
  }
  return next;
}

export function buildKnowledgeContext(rootDir) {
  const knowledge = readKnowledge(rootDir);
  const sections = knowledgeFields
    .map((field) => {
      const value = knowledge[field.id]?.trim();
      return value ? `## ${field.label}\n${value}` : "";
    })
    .filter(Boolean);

  if (!sections.length) {
    return "No company knowledge has been saved. Ask discovery questions and do not invent company facts, examples, services, prices, proof, or guarantees.";
  }

  return sections.join("\n\n");
}

export function knowledgeMeta() {
  return knowledgeFields.map(({ id, label, placeholder }) => ({ id, label, placeholder }));
}

function readKnowledgeField(rootDir, field) {
  try {
    return fs.readFileSync(knowledgePath(rootDir, field.file), "utf8").trim();
  } catch {
    return "";
  }
}

function sanitizeKnowledgeValue(value) {
  return String(value || "").replace(/\r\n/g, "\n").trim();
}

function ensureKnowledgeDir(rootDir) {
  fs.mkdirSync(path.join(rootDir, "knowledge"), { recursive: true });
}

function knowledgePath(rootDir, file) {
  return path.join(rootDir, "knowledge", file);
}
