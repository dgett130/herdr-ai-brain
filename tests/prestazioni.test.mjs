// Tests for main.js's pure parts added for speed (quality, pausing). Run from the mod's folder:
//   node --test tests/prestazioni.test.mjs
// main.js imports Herdr's modules (gpui-kit, gpui-base, herdr), which exist only inside Herdr: here they
// are replaced by empty stand-ins, enough to load the file and call its pure functions.
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { createHash } from "node:crypto";

const el = "const el = () => new Proxy({}, { get: () => () => el() });";
const STUBS = {
  "gpui-kit": `${el} export class View {} export const div = el, svg = el, uniform_list = el; export const PathBuilder = { stroke: () => el() };`,
  "gpui-base": `${el} export const v_flex = el, h_flex = el, TextView = { markdown: el }, Scrollbar = { vertical: el }, InputState = { new: el }, Input = { new: el };`,
  "herdr": "const f = () => null; export const exec = f, run = f, machines = () => [], shared = f, setShared = f, theme = () => ({}), settings = () => ({}), layout = f, nextCommand = f, notify = f, panes = () => [], spaces = () => [], focused = f, props = f, window = f, readTextFile = f, appHome = () => '/x', home = () => '/x';",
};
registerHooks({
  resolve: (spec, ctx, next) => (STUBS[spec] !== undefined ? { url: "data:text/javascript," + encodeURIComponent(STUBS[spec]), shortCircuit: true } : next(spec, ctx)),
});
const M = await import("../mods/ai-brain/main.js");

const points = (h) => h.reduce((n, g) => n + g.lines.reduce((m, l) => m + l.length / 3, 0), 0);
const lines = (h) => h.reduce((n, g) => n + g.lines.length, 0);

// ---- quality

test("full quality is the hologram as it always was (fingerprint of the original model)", () => {
  const sum = createHash("sha256").update(JSON.stringify(M.buildHolo())).digest("hex");
  assert.equal(sum, "e969ce8da9410cafb16da44299b6e531b815b4398fc83fa89c493088a947d00d");
  assert.equal(JSON.stringify(M.buildHolo(false)), JSON.stringify(M.buildHolo()));
});

test("light quality: the same groups, fewer lines and far fewer points", () => {
  const full = M.buildHolo(false), light = M.buildHolo(true);
  assert.equal(light.length, full.length);
  light.forEach((g, i) => {
    assert.ok(g.lines.length < full[i].lines.length, `group ${i}`);
    assert.equal(g.rib, full[i].rib); assert.equal(g.hot, full[i].hot); assert.equal(g.spin, full[i].spin); assert.equal(g.prec, full[i].prec);
  });
  assert.ok(lines(light) <= lines(full) * 0.6);
  assert.ok(points(light) <= points(full) * 0.4);
  assert.ok(light.every((g) => g.lines.every((l) => l.length >= 6 && l.every(Number.isFinite))));
});

// ---- is the panel on screen?

const P = (pane, tab, mod, zoomed = false) => ({ pane, tab, mod, zoomed, terminal: mod ? null : "t1" });
const up = { visible: true, active: true };

test("shown: window in front, a pane of this mod in the tab on screen", () => {
  assert.equal(M.panelShown(up, false, [P("a", "T1", "ai-brain"), P("b", "T1")], "ai-brain", "T1"), true);
  assert.equal(M.panelShown(up, false, [P("a", "T1", "ai-brain", true), P("b", "T1")], "ai-brain", "T1"), true); // it is the zoomed one
});

test("not shown: another tab, window minimised, another pane zoomed, layout hides it", () => {
  assert.equal(M.panelShown(up, false, [P("a", "T1", "ai-brain"), P("b", "T2")], "ai-brain", "T2"), false);
  assert.equal(M.panelShown({ visible: false, active: true }, false, [P("a", "T1", "ai-brain")], "ai-brain", "T1"), false);
  assert.equal(M.panelShown(up, false, [P("a", "T1", "ai-brain"), P("b", "T1", null, true)], "ai-brain", "T1"), false);
  assert.equal(M.panelShown(up, true, [], "ai-brain", "T1"), false);
});

test("shown when the window is up but not in front (another app on top, a second screen)", () => {
  assert.equal(M.panelShown({ visible: true, active: false }, false, [P("a", "T1", "ai-brain")], "ai-brain", "T1"), true);
  assert.equal(M.panelShown({ visible: true, active: false }, false, [P("a", "T1", "ai-brain"), P("b", "T2")], "ai-brain", "T2"), false);
});

test("counted as shown when it can't tell: no pane of this mod, no tab, no window (herdr-app check)", () => {
  assert.equal(M.panelShown(up, false, [P("b", "T1")], "ai-brain", "T1"), true);
  assert.equal(M.panelShown(up, false, [P("a", "T1", "ai-brain")], "ai-brain", undefined), true);
  assert.equal(M.panelShown(null, false, [P("a", "T1", "ai-brain")], "ai-brain", "T1"), true);
});

test("a layout block of the mod makes the pane test ambiguous: counted as shown", () => {
  assert.equal(M.panelShown(up, false, [P("a", "T1", "ai-brain"), P("b", "T2")], "ai-brain", "T2", 1), true);
  assert.equal(M.panelShown({ visible: true, active: false }, false, [P("a", "T1", "ai-brain")], "ai-brain", "T1", 1), true);
  assert.equal(M.panelShown({ visible: false, active: false }, false, [P("a", "T1", "ai-brain")], "ai-brain", "T1", 1), false);
});

test("a test copy looks only at its own panes", () => {
  assert.equal(M.panelShown(up, false, [P("a", "T1", "ai-brain"), P("c", "T2", "ai-brain-dev-c")], "ai-brain-dev-c", "T1"), false);
});

// ---- the tab-bar button (role "toggle") has no panel state: render must not reach the panel's measuring

test("the tab-bar button still draws", () => {
  const v = new M.default();
  v.role = "toggle";
  assert.doesNotThrow(() => v.render({}));
});

// ---- slowing down while the computer is busy (mock-up 11 A)

const F = await import("../mods/ai-brain/force.js"), L = await import("../mods/ai-brain/panel-logic.js");
// A panel with one made-up note, ticked 60 times as if every redraw were drawn at once.
function ticks(light, pace) {
  const v = Object.create(M.default.prototype);
  const sim = F.createSim({ nodes: [{ path: "a.md", kind: "memory", group: "memory", label: "a", size: 100 }], edges: [] });
  Object.assign(v, { data: new Map([["p", { sim }]]), agentId: "p", shown: true, picking: false, drag: null, aim: null, yaw: 0, pace });
  v.light = () => light; v.holoFrame = () => [];
  let drawn = 0;
  for (let i = 0; i < 60; i++) v.animTick({ notify: () => { drawn++; v.waitDraw = null; } });
  return { drawn, yaw: v.yaw, slowed: v.slowed() };
}

test("slowed down: half the redraws, the same turn; normal again when calm", () => {
  const busy = L.newPace(); L.paceCut(busy, Date.now());
  const calm = L.newPace(); L.paceCut(calm, Date.now() - L.PACE.calm);
  const normal = ticks(false, undefined), slow = ticks(false, busy);
  assert.equal(normal.drawn, 60); assert.equal(normal.slowed, false);
  assert.equal(slow.drawn, 30); assert.equal(slow.slowed, true);
  assert.ok(Math.abs(normal.yaw - slow.yaw) < 1e-9, `${normal.yaw} ${slow.yaw}`);
  assert.equal(ticks(false, calm).drawn, 60);
});

test("Light quality is never slowed further", () => {
  const busy = L.newPace(); L.paceCut(busy, Date.now());
  const r = ticks(true, busy);
  assert.equal(r.drawn, 30); assert.equal(r.slowed, false);
});

test("several panels: a copy rests while another space's is on screen", () => {
  const all = [P("a", "T1", "ai-brain"), P("b", "T2", "ai-brain")];
  assert.equal(M.panelShown(up, false, all, "ai-brain", "T2", 0, "T1"), false);
  assert.equal(M.panelShown(up, false, all, "ai-brain", "T2", 0, "T2"), true);
  assert.equal(M.panelShown(up, false, all, "ai-brain", "T3", 0, "T1"), false);
});
