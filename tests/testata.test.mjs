// Tests for the header's first row on a narrow panel (main.js headerFit, I: defect B). Run from the mod's folder:
//   node --test tests/testata.test.mjs
// main.js imports Herdr's modules, replaced here by empty stand-ins, as in prestazioni.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { textWidth } from "../mods/ai-brain/labels.js";

const el = "const el = () => new Proxy({}, { get: () => () => el() });";
const STUBS = {
  "gpui-kit": `${el} export class View {} export const div = el, svg = el, uniform_list = el; export const PathBuilder = { stroke: () => el() };`,
  "gpui-base": `${el} export const v_flex = el, h_flex = el, TextView = { markdown: el }, Scrollbar = { vertical: el }, InputState = { new: el }, Input = { new: el };`,
  "herdr": "const f = () => null; export const exec = f, run = f, machines = () => [], shared = f, setShared = f, theme = () => ({}), settings = () => ({}), layout = f, nextCommand = f, notify = f, panes = () => [], spaces = () => [], focused = f, props = f, window = f, readTextFile = f, appHome = () => '/x', home = () => '/x';",
};
registerHooks({
  resolve: (spec, ctx, next) => (STUBS[spec] !== undefined ? { url: "data:text/javascript," + encodeURIComponent(STUBS[spec]), shortCircuit: true } : next(spec, ctx)),
});
const { headerFit } = await import("../mods/ai-brain/main.js");

// The narrow panel's row as main.js works it out: icon, 3 buttons, 6 gaps; the picker's chrome (no "local" label).
const FIXED = 16 + 3 * 26 + 8 * 6, CHROME = 10 + 6 + 2 + 6 + 13;
const fit = (pane, name) => {
  const nameW = textWidth(name, 13.5), minName = name.length > 7 ? textWidth(name.slice(0, 7) + "…", 13.5) : nameW;
  return { ...headerFit(pane - 20, FIXED, CHROME, nameW, minName), nameW, minName };
};

test("wide: the search keeps its 260 px and the name is whole", () => {
  const f = fit(960, "Sample");
  assert.equal(f.search, 260);
  assert.equal(f.name, f.nameW);
});

test("the collaudo's ~416 px panel: the search gives way, a short name stays whole", () => {
  const f = fit(416, "Sample1");
  assert.equal(f.name, f.nameW);
  assert.ok(f.search >= 72 && f.search < 260, `search ${f.search}`);
  assert.ok(f.search + f.name + CHROME + FIXED <= 416 - 20);
});

test("narrower: the search goes down to its minimum first, then the name, never under ~7 characters", () => {
  const long = "a-rather-long-agent-name";
  const a = fit(416, long), b = fit(360, long), c = fit(300, long);
  assert.ok(a.name < a.nameW && a.name >= a.minName);
  assert.equal(b.search, 72);
  assert.ok(b.name >= b.minName);
  assert.equal(c.search, 72);
  assert.equal(c.name, c.minName);
  assert.ok(c.minName >= textWidth("a-rathe", 13.5));
});

test("no room at all: never negative", () => {
  const f = headerFit(0, 200, 80, 50, 40);
  assert.deepEqual(f, { search: 72, name: 40 });
});
