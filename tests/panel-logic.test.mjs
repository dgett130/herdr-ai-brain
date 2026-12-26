// Tests for panel-logic.js. Run from the mod's folder:
//   node --test tests/panel-logic.test.mjs
// Made-up sessions and panes only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { agoText, sessionName, panesToName, errorKind, liveState, lastLines, isDevCommand, addFeedRow, sideBySide, SIDE_BY_SIDE, newPerf, addRender,
  newPace, paceRender, paceCut, paceSlow, PACE, togglePlan, homeOf, spaceFolder, projectFor, withChoice } from "../mods/ai-brain/panel-logic.js";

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

test("render figures: avg is the mean of every render, recent only of the last ones", () => {
  const pf = newPerf("2026-12-25T17:31:36.615Z");
  // A long quiet time, then a short slow burst (as on 25/12/2026): the mean hardly moves, recent does.
  for (let i = 0; i < 9900; i++) addRender(pf, 5);
  for (let i = 0; i < 100; i++) addRender(pf, 25);
  assert.equal(pf.n, 10000);
  assert.ok(Math.abs(pf.avg - 5.2) < 1e-6, String(pf.avg));
  assert.ok(pf.recent > 20 && pf.recent < 25, String(pf.recent));
  assert.equal(pf.max, 25);
  assert.deepEqual(pf.over, { 10: 100, 20: 100, 40: 0 });
  assert.equal(pf.since, "2026-12-25T17:31:36.615Z");
});

test("render figures: the first render, the limits, and cuts left alone", () => {
  const pf = newPerf("x");
  assert.equal(addRender(pf, 10), pf); // changed in place
  assert.equal(pf.avg, 10); assert.equal(pf.recent, 10);
  assert.deepEqual(pf.over, { 10: 0, 20: 0, 40: 0 }); // exactly at a limit is not over it
  addRender(pf, 41);
  assert.deepEqual(pf.over, { 10: 1, 20: 1, 40: 1 });
  assert.equal(pf.avg, 25.5);
  assert.equal(pf.cut, 0); assert.deepEqual(pf.cuts, []); assert.deepEqual(pf.slow, []);
  assert.notEqual(newPerf("a").over, newPerf("b").over); // each record has its own counts
});

test("slowing down: the slow renders of 25/12/2026 start it about 2 s before the one Herdr interrupted", () => {
  const p = newPace(), t0 = 1e12;
  const slow = [[138, 25], [192, 22], [407, 25], [639, 33], [864, 27]];
  for (const [at, ms] of slow.slice(0, 4)) { paceRender(p, ms, t0 + at); assert.equal(paceSlow(p, t0 + at), false); }
  paceRender(p, slow[4][1], t0 + slow[4][0]);
  assert.equal(paceSlow(p, t0 + 864), true);
});

test("slowing down: not for renders up to 20 ms, nor for slow ones far apart", () => {
  const p = newPace();
  for (let i = 0; i < 100; i++) paceRender(p, 20, 1000 + i * 33);
  assert.equal(paceSlow(p, 5000), false);
  for (let i = 0; i < 20; i++) paceRender(p, 30, 10000 + i * 600); // 4 in any 2 s
  assert.equal(paceSlow(p, 10000 + 19 * 600), false);
  assert.ok(p.hits.length <= PACE.hits);
});

test("slowing down: an interrupted render starts it at once; it ends after 10 s of calm, and can start again", () => {
  const p = newPace();
  paceCut(p, 1000);
  assert.equal(paceSlow(p, 1000), true);
  assert.equal(paceSlow(p, 10999), true);
  paceRender(p, 25, 10999); // one more slow render: the 10 s start again
  assert.equal(paceSlow(p, 11000), true);
  assert.equal(paceSlow(p, 20998), true);
  assert.equal(paceSlow(p, 20999), false);
  // Back to normal, one slow render is not enough.
  paceRender(p, 25, 21000);
  assert.equal(paceSlow(p, 21000), false);
  paceCut(p, 22000);
  assert.equal(paceSlow(p, 22000), true);
});

// ---- one panel per space (mock-up 12)

const pane = (id, tab, extra = {}) => ({ pane: id, tab, mod: null, terminal: null, cwd: null, ...extra });
const term = (id, tab, cwd = null) => pane(id, tab, { terminal: "t" + id, cwd });
const brain = (id, tab) => pane(id, tab, { mod: "ai-brain" });

test("the button opens the panel here, beside the first terminal, and leaves the other spaces' panels alone", () => {
  const all = [term("a", "T1"), brain("m1", "T1"), term("b", "T2"), term("c", "T2")];
  assert.deepEqual(togglePlan(all, "ai-brain", "T2", ["T2"]), { close: [], open: true, beside: "b" });
});

test("the button closes only the panel of the tab on screen", () => {
  const all = [brain("m1", "T1"), brain("m2", "T2"), term("b", "T2")];
  assert.deepEqual(togglePlan(all, "ai-brain", "T2", ["T2"]), { close: ["m2"], open: false, beside: null });
});

test("one panel per space: from another tab of the same space it moves there", () => {
  const all = [term("a", "T1"), brain("m1", "T1"), term("b", "T2"), brain("m3", "T3")];
  assert.deepEqual(togglePlan(all, "ai-brain", "T2", ["T1", "T2"]), { close: ["m1"], open: true, beside: "b" });
});

test("the button with no terminal in the tab, or no panes at all", () => {
  assert.deepEqual(togglePlan([brain("m1", "T1")], "ai-brain", "T2", ["T2"]), { close: [], open: true, beside: null });
  assert.deepEqual(togglePlan(null, "ai-brain", undefined), { close: [], open: true, beside: null });
});

test("homeOf: the props it was opened with win over the tab on screen", () => {
  const all = [brain("m1", "T1"), brain("m2", "T2")];
  assert.deepEqual(homeOf(all, "ai-brain", { space: "S1", tab: "T1" }, { space: "S2", tab: "T2" }), { space: "S1", tab: "T1" });
  // Opened by hand (no props), or moved out of the tab it was opened in: the tab on screen.
  assert.deepEqual(homeOf(all, "ai-brain", null, { space: "S2", tab: "T2" }), { space: "S2", tab: "T2" });
  assert.deepEqual(homeOf([brain("m2", "T2")], "ai-brain", { space: "S1", tab: "T1" }, { space: "S2", tab: "T2" }), { space: "S2", tab: "T2" });
  assert.equal(homeOf(all, "ai-brain", null, { space: "S3", tab: "T3" }), null);
  assert.equal(homeOf(all, "ai-brain", null, null), null);
});

test("spaceFolder: the panel's tab first, then the space's terminals, then its own folder", () => {
  const space = { id: "S1", machine: null, folder: "C:\\Work\\start", tabs: [{ id: "T1" }, { id: "T2" }] };
  const all = [term("x", "T9", "C:\\Work\\other"), term("a", "T1", "C:\\Work\\site"), term("b", "T2", "C:\\Work\\recipes")];
  assert.equal(spaceFolder(all, "T2", space), "C:/Work/recipes");
  assert.equal(spaceFolder([all[0], all[1], brain("m", "T2")], "T2", space), "C:/Work/site");
  assert.equal(spaceFolder([all[0]], "T2", space), "C:/Work/start");
  assert.equal(spaceFolder(all, "T2", { ...space, machine: "server" }), null);
  assert.equal(spaceFolder([], "T1", { ...space, folder: "" }), null);
  assert.equal(spaceFolder(all, "T1", undefined), null);
});

test("projectFor: the choice, then the space's own project, never another project's memory", () => {
  const ids = ["claude-a", "claude-b"], own = { id: "claude-b", name: "b", has: true };
  assert.equal(projectFor({ choice: "claude-a", own, ids }), "claude-a");
  assert.equal(projectFor({ choice: "claude-gone", own, ids }), "claude-b");
  assert.equal(projectFor({ own, last: "claude-a", ids }), "claude-b");
  assert.equal(projectFor({ own: { id: "claude-c", name: "c", has: false }, last: "claude-a", ids }), null);
  assert.equal(projectFor({ last: "claude-b", ids }), "claude-b");
  assert.equal(projectFor({ last: "claude-gone", ids }), "claude-a");
  assert.equal(projectFor({}), null);
});

test("withChoice sets or removes one space's choice, on a copy", () => {
  const map = { S1: "claude-a" };
  assert.deepEqual(withChoice(map, "S2", "claude-b"), { S1: "claude-a", S2: "claude-b" });
  assert.deepEqual(withChoice(map, "S1", null), {});
  assert.deepEqual(map, { S1: "claude-a" });
  assert.deepEqual(withChoice(null, "S1", "claude-a"), { S1: "claude-a" });
});
