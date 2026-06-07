import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildInstructions } from "../server/services/promptBuilder.js";
import { readKnowledge, writeKnowledge, buildKnowledgeContext } from "../server/services/knowledgeService.js";

const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "callcoach-knowledge-"));

const saved = writeKnowledge(rootDir, {
  company: "Studio Serge builds conversion-focused websites for Swiss service businesses.",
  services: "Website strategy, UX design, landing pages, and implementation.",
  proof: "Use only portfolio examples listed by name here: Basel Dentist Website.",
  guardrails: "Do not claim ecommerce experience unless explicitly added.",
  salesPlaybook: "Ask about goals, timeline, budget, and decision process."
});

assert.equal(saved.company, "Studio Serge builds conversion-focused websites for Swiss service businesses.");
assert.equal(readKnowledge(rootDir).services, "Website strategy, UX design, landing pages, and implementation.");

const context = buildKnowledgeContext(rootDir);
assert.match(context, /Company overview/);
assert.match(context, /Basel Dentist Website/);
assert.match(context, /Do not claim ecommerce experience/);

const instructions = buildInstructions({
  language: "en",
  meetingType: "Discovery Call",
  account: "Acme AG",
  rootDir
});

assert.match(instructions, /Company knowledge:/);
assert.match(instructions, /Only mention services, examples, case studies, results, prices, guarantees, integrations, or proof that appear in the company knowledge/);
assert.match(instructions, /Studio Serge builds conversion-focused websites/);
assert.doesNotMatch(instructions, /Sales playbook context:/);

console.log("knowledge prompt tests passed");
