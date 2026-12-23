// Tests for migrateKeys (settings-store.js): the old shared keys' values move to AI Brain's own keys once.
// Run from the mod's folder: node --test tests/migrazione.test.mjs. shared/setShared are faked with a Map.
import { test } from "node:test";
import assert from "node:assert/strict";
import { RENAMED, migrateKeys } from "../mods/ai-brain/settings-store.js";

const store = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { m, get: (k) => m.get(k), set: (k, v) => m.set(k, v) };
};

test("only the picked project moves, to aiBrain.* (the Classic / Brain choice is gone)", () => {
  assert.deepEqual(RENAMED, [["lettaMemory.agent.v1", "aiBrain.agent.v1"]]);
});

test("an old value is copied when the new key is missing; the old key stays", () => {
  const s = store({ "lettaMemory.agent.v1": "claude-C--Work-demo", "lettaMemory.style.v1": "brain" });
  assert.deepEqual(migrateKeys(s.get, s.set), ["aiBrain.agent.v1"]);
  assert.equal(s.m.get("aiBrain.agent.v1"), "claude-C--Work-demo");
  assert.equal(s.m.has("aiBrain.style.v1"), false);
  assert.equal(s.m.get("lettaMemory.agent.v1"), "claude-C--Work-demo");
});

test("a new key that holds a value wins: nothing is overwritten", () => {
  const s = store({ "lettaMemory.agent.v1": "claude-old", "aiBrain.agent.v1": "claude-new" });
  assert.deepEqual(migrateKeys(s.get, s.set), []);
  assert.equal(s.m.get("aiBrain.agent.v1"), "claude-new");
});

test("a new key set to null (reset) takes the old value; an old null or missing value writes nothing", () => {
  const s = store({ "lettaMemory.agent.v1": "claude-x", "aiBrain.agent.v1": null });
  assert.deepEqual(migrateKeys(s.get, s.set), ["aiBrain.agent.v1"]);
  assert.equal(s.m.get("aiBrain.agent.v1"), "claude-x");
  const t = store({ "lettaMemory.agent.v1": null });
  assert.deepEqual(migrateKeys(t.get, t.set), []);
});

test("a second start changes nothing", () => {
  const s = store({ "lettaMemory.agent.v1": "claude-x" });
  migrateKeys(s.get, s.set);
  const writes = [];
  assert.deepEqual(migrateKeys(s.get, (k, v) => writes.push([k, v])), []);
  assert.deepEqual(writes, []);
});

test("the other old keys are not moved (an old dev.v1 must not turn development mode on)", () => {
  const s = store({ "lettaMemory.dev.v1": true, "lettaMemory.update.v1": { latest: "9.9.9" }, "lettaMemory.undoFrom.v1": "0.1.0" });
  assert.deepEqual(migrateKeys(s.get, s.set), []);
  assert.equal(s.m.has("aiBrain.dev.v1"), false);
  assert.equal(s.m.size, 3);
});

test("a store that throws is skipped, not fatal", () => {
  assert.deepEqual(migrateKeys(() => { throw new Error("no store"); }, () => {}), []);
});
