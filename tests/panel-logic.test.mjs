// Tests for panel-logic.js. Run from the mod's folder:
//   node --test tests/panel-logic.test.mjs
// Made-up sessions and panes only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { agoText, sessionName, panesToName, errorKind, liveState, lastLines, isDevCommand, addFeedRow, sideBySide, SIDE_BY_SIDE } from "../mods/ai-brain/panel-logic.js";

test("agoText is English: now, seconds, minutes", () => {
  assert.equal(agoText(0), "now");
  assert.equal(agoText(9999), "now");
  assert.equal(agoText(10000), "10 s");
  assert.equal(agoText(59999), "59 s");
  assert.equal(agoText(60000), "1 min");
  assert.equal(agoText(3 * 60000 + 5000), "3 min");
  assert.equal(agoText(-5), "now");
  assert.equal(agoText(undefined), "now");
});

test("sessionName: titles shown, or Session N in order of arrival", () => {
  const order = ["aaaa1111", "bbbb2222", "cccc3333"], titles = new Map([["aaaa1111", "fix-login-flow"], ["cccc3333", "docs-review"]]);
  assert.equal(sessionName("aaaa1111", { order, titles }), "fix-login-flow");
  assert.equal(sessionName("bbbb2222", { order, titles }), "bbbb");
  assert.equal(sessionName("aaaa1111", { order, titles, hide: true }), "Session 1");
  assert.equal(sessionName("cccc3333", { order, titles, hide: true }), "Session 3");
  // Not yet in the order: the next number.
  assert.equal(sessionName("dddd4444", { order, titles, hide: true }), "Session 4");
  assert.equal(sessionName("", { order, hide: true }), "");
  assert.equal(sessionName(null), "");
});

test("panesToName: the new pane of the mod, never a named one", () => {
  const all = [
    { pane: "p1", mod: "ai-brain", name: "AI Brain" },
    { pane: "p2", terminal: "t1", name: null },
    { pane: "p3", mod: "ai-brain", name: null },
    { pane: "p4", mod: "other", name: null },
    { pane: "p5", mod: "ai-brain", name: "my notes" },
  ];
  assert.deepEqual(panesToName(all, "ai-brain"), ["p3"]);
  assert.deepEqual(panesToName(all, "ai-brain", "p3"), ["p3"]);
  assert.deepEqual(panesToName(all, "ai-brain", "p1"), []);
  assert.deepEqual(panesToName(all.slice(0, 1), "ai-brain"), []);
  assert.deepEqual(panesToName(null, "ai-brain"), []);
  // name undefined (not reported) counts as no name.
  assert.deepEqual(panesToName([{ pane: "p9", mod: "ai-brain" }], "ai-brain"), ["p9"]);
});

test("errorKind tells the missing Python from other errors", () => {
  assert.equal(errorKind("ai-brain-helper needs Python 3.9 or newer: none found (tried py -3). Install Python"), "python");
  assert.equal(errorKind("PermissionError: [Errno 13] Permission denied"), "generic");
  assert.equal(errorKind("Error: ai-brain-helper needs Python"), "generic");
  assert.equal(errorKind(undefined), "generic");
});

test("liveState reads pulse's live field", () => {
  assert.deepEqual(liveState({ now: 1, events: [], live: { ok: true } }), { state: "ok", reason: "" });
  assert.deepEqual(liveState({ now: 1, events: [] }), { state: "ok", reason: "" });
  assert.deepEqual(liveState({ live: { ok: false, reason: "transcript lines are not JSON objects (20 in a row)" } }),
    { state: "off", reason: "transcript lines are not JSON objects (20 in a row)" });
  assert.deepEqual(liveState({ live: { ok: false } }), { state: "off", reason: "" });
});

test("lastLines: the last lines of an error, after a count of the earlier ones", () => {
  const msg = ["Traceback (most recent call last):", "  File x", "  line 1", "  line 2", "  line 3", "  line 4", "PermissionError: denied"].join("\n");
  assert.deepEqual(lastLines(msg), ["… 2 earlier lines", "  line 1", "  line 2", "  line 3", "  line 4", "PermissionError: denied"]);
  assert.deepEqual(lastLines("a\nb\nc", 2), ["… 1 earlier line", "b", "c"]);
  assert.deepEqual(lastLines("one line\n\n"), ["one line"]);
  assert.deepEqual(lastLines("a\r\nb"), ["a", "b"]);
  assert.deepEqual(lastLines(undefined), [""]);
});

test("isDevCommand: measuring and test commands only in development mode, the person's commands always", () => {
  for (const c of ["debug", "test-error", "test-context", "test-state:python", "test-state:off", "hit-top", "grow:40", "perf-dump",
    "perf-reset", "perf-clear", "test-slow:60", "bench", "gc-probe", "force-shown", "select-node",
    "hover-node", "width:500", "health-open:format"]) assert.equal(isDevCommand(c), true, c);
  for (const c of ["fit", "zoom-in", "zoom-out", "legend", "settings", "quality", "quality:light", "quality:full",
    "reduce-motion", "hide-titles", "colours:auto", "colours:dark", "colours:light", "settings-reset", "health",
    "back", "clear", "picker", "search:notes", "search-clear", "refresh", "next-agent", "prev-agent", "agent:demo", "focus", "", undefined])
    assert.equal(isDevCommand(c), false, String(c));
});

test("addFeedRow: one row per event, newest first", () => {
  const a = { at: 1000, text: "read", path: "a.md", agent: "s1" };
  assert.deepEqual(addFeedRow([], a), [a]);
  // The same note from the same session within 4 s (tool call and attachment): one row.
  const f = [a];
  assert.equal(addFeedRow(f, { ...a, at: 4999 }), f);
  assert.equal(addFeedRow(f, { ...a, at: 5000 }).length, 2);
  // Another session, or another note: a row of its own.
  assert.equal(addFeedRow(f, { ...a, at: 2000, agent: "s2" }).length, 2);
  assert.equal(addFeedRow(f, { ...a, at: 2000, path: "b.md" })[0].path, "b.md");
});

test("addFeedRow: a session's write takes over the file time's row", () => {
  const fileTime = { at: 1000, text: "wrote", path: "a.md", agent: null };
  const out = addFeedRow([fileTime], { at: 3000, text: "wrote", path: "a.md", agent: "s1" });
  assert.deepEqual(out, [{ ...fileTime, agent: "s1" }]);
  // Too late (10 s or more), a read, or another note: a new row.
  assert.equal(addFeedRow([fileTime], { at: 11000, text: "wrote", path: "a.md", agent: "s1" }).length, 2);
  assert.equal(addFeedRow([fileTime], { at: 3000, text: "read", path: "a.md", agent: "s1" }).length, 2);
  assert.equal(addFeedRow([fileTime], { at: 3000, text: "wrote", path: "b.md", agent: "s1" }).length, 2);
  // A row that already has a session is not taken over.
  const s2 = { ...fileTime, agent: "s2" };
  assert.equal(addFeedRow([s2], { at: 3000, text: "wrote", path: "a.md", agent: "s1" }).length, 2);
});

test("sideBySide: the measured width decides, from 760 px; before a measure the layout's, else side by side", () => {
  assert.equal(SIDE_BY_SIDE, 760);
  assert.equal(sideBySide(920), true);    // half a 1920 px screen: as before
  assert.equal(sideBySide(760), true);
  assert.equal(sideBySide(759), false);
  assert.equal(sideBySide(600, 1200), false); // the measure wins over the layout's size
  assert.equal(sideBySide(null, 700), false);
  assert.equal(sideBySide(null, null), true);
  assert.equal(sideBySide(0, undefined), true);
});
