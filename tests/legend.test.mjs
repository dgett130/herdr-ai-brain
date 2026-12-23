// Tests for legend.js's pure part (which open legend fits the canvas, I: defect D3). Run from the mod's folder:
//   node --test tests/legend.test.mjs
// legend.js imports Herdr's modules (gpui-kit, gpui-base), which exist only inside Herdr: here they are replaced
// by stand-ins that accept any call, enough to load the file and to draw the legends once.
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const el = "const el = () => new Proxy({}, { get: () => () => el() });";
const STUBS = {
  "gpui-kit": `${el} export const div = el, svg = el;`,
  "gpui-base": `${el} export const v_flex = el, h_flex = el;`,
};
registerHooks({
  resolve: (spec, ctx, next) => (STUBS[spec] !== undefined ? { url: "data:text/javascript," + encodeURIComponent(STUBS[spec]), shortCircuit: true } : next(spec, ctx)),
});
const L = await import("../mods/ai-brain/legend.js");
const { DARK, LIGHT } = await import("../mods/ai-brain/palette.js");

test("layout: variant A on a wide canvas, the tabs on a narrow one", () => {
  assert.equal(L.LEGEND_MIN, 480);
  assert.equal(L.legendLayout(600).compact, false);
  assert.equal(L.legendLayout(480).compact, false);
  assert.equal(L.legendLayout(479).compact, true);
  // A narrow panel (~400 px, a canvas of ~380) gets the tabs.
  assert.equal(L.legendLayout(380).compact, true);
});

test("layout: a bigger font needs more room; a width not known yet keeps A", () => {
  assert.equal(L.legendLayout(599, { label: 15 }).compact, true);   // 480 × 15/12 = 600
  assert.equal(L.legendLayout(600, { label: 10 }).compact, false);   // never lower than at 12 px
  assert.equal(L.legendLayout(undefined).compact, false);
  assert.equal(L.legendLayout(NaN).compact, false);
});

test("layout: the tabs are Age and Events; any other tab falls back to Age", () => {
  assert.deepEqual(L.legendLayout(300).tabs, ["age", "events"]);
  assert.equal(L.legendLayout(300, { tab: "age" }).tab, "age");
  assert.equal(L.legendLayout(300, { tab: "events" }).tab, "events");
  assert.equal(L.legendLayout(300, { tab: "nodes" }).tab, "age");
  assert.equal(L.legendLayout(300, { tab: undefined }).tab, "age");
});

test("the legend and its tabs draw, in both palettes, without errors", () => {
  const t = { border: "#333333", foreground: "#eeeeee", muted: "#999999", hover: "#222222", selected: "#2a2a2a" };
  const ui = { S: () => ({ label: 12 }), alpha: (c) => c, stop: () => {} };
  const f = () => {};
  for (const pal of [DARK, LIGHT]) {
    assert.ok(L.legend(t, pal, ui, { onClose: f, onZoomIn: f, onZoomOut: f, onFit: f }));
    for (const tab of ["age", "events"]) assert.ok(L.legendTabs(t, pal, ui, { tab, onTab: f, onClose: f, onZoomIn: f, onZoomOut: f, onFit: f }));
  }
});
