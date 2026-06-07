import assert from "node:assert/strict";
import { classifyInstantSignal, instantCoachFromPartial } from "../src/domain/instantCoaching.js";

const buying = instantCoachFromPartial({
  speaker: "Client",
  text: "I want to buy a website",
  language: "en"
});

assert.equal(buying.detected_signal, "buying_intent");
assert.match(buying.next_question, /accomplish|leads|bookings/i);
assert.equal(buying.cards[1].type, "ask_next");
assert.equal(buying.cards[1].priority, "high");

const shortSignal = instantCoachFromPartial({
  speaker: "Client",
  text: "price",
  language: "en"
});

assert.equal(shortSignal.detected_signal, "pricing_objection");
assert.match(shortSignal.next_question, /budget|outcome/i);

assert.equal(
  instantCoachFromPartial({ speaker: "You", text: "I want to buy a website", language: "en" }),
  null
);

assert.deepEqual(classifyInstantSignal("This is too expensive"), {
  signal: "pricing_objection",
  stage: "objection"
});
