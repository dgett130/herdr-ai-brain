// Tests for palette.js (the brain's dark and light colours). Run from the mod's folder:
//   node --test tests/palette.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import * as P from "../mods/ai-brain/palette.js";

const LIGHT_BG = "#fcfcfd", DARK_BG = "#111720";

test("luminance and contrast: known values", () => {
  assert.equal(P.luminance("#000000"), 0);
  assert.equal(P.luminance("#ffffff"), 1);
  assert.equal(P.contrast("#000000", "#ffffff"), 21);
  assert.equal(P.contrast("#ffffff", "#000000"), 21);
  assert.equal(P.contrast("#777777", "#777777"), 1);
  assert.ok(Math.abs(P.contrast("#767676", "#ffffff") - 4.54) < 0.01);
  // An alpha suffix is ignored, anything unreadable counts as black.
  assert.equal(P.luminance("#ffffff80"), 1);
  assert.equal(P.luminance("red"), 0);
  assert.equal(P.luminance(undefined), 0);
});

test("herdrIsLight reads the canvas, else the background", () => {
  assert.equal(P.herdrIsLight({ canvas: "#fcfcfd", background: "#000000" }), true);
  assert.equal(P.herdrIsLight({ canvas: "#111720", background: "#ffffff" }), false);
  assert.equal(P.herdrIsLight({ background: "#f5f5f5" }), true);
  assert.equal(P.herdrIsLight({ background: "#1e1e1e" }), false);
  assert.equal(P.herdrIsLight(null), false);
  assert.equal(P.herdrIsLight({}), false);
});

test("resolveMode: Auto follows Herdr, Dark and Light are kept", () => {
  const light = { canvas: "#fcfcfd" }, dark = { canvas: "#111720" };
  assert.equal(P.resolveMode("auto", light), "light");
  assert.equal(P.resolveMode("auto", dark), "dark");
  assert.equal(P.resolveMode(undefined, light), "light");
  assert.equal(P.resolveMode("dark", light), "dark");
  assert.equal(P.resolveMode("light", dark), "light");
  assert.equal(P.resolveMode("auto", undefined), "dark");
  assert.equal(P.palette("light"), P.LIGHT);
  assert.equal(P.palette("dark"), P.DARK);
  assert.equal(P.palette("other"), P.DARK);
});

test("DARK keeps today's colours", () => {
  const D = P.DARK;
  assert.deepEqual([D.core, D.skill, D.external], ["#f97316", "#f5b84a", "#e6ddd1"]);
  assert.deepEqual(D.age, ["#fff3c4", "#ffb21e", "#b8862f", "#7c8696", "#5b7a99"]);
  assert.deepEqual(D.agents, ["#4fd8ff", "#ff6bd6", "#7dff9a", "#c4a1ff", "#ff9a5c"]);
  assert.deepEqual([D.read, D.write, D.spread, D.ctx, D.newLink], ["#fbbf24", "#34d399", "#f97316", "#4fd8ff", "#22d3ee"]);
  assert.deepEqual([D.link, D.linkA, D.linkFocusA, D.label, D.outline, D.outlineA], ["#4fd8ff", 0.17, 0.08, "#ffe08a", "#fff3c4", 0.75]);
  assert.deepEqual([D.newNote, D.newNoteRing, D.newNoteLink, D.memory, D.underGlow, D.selected], ["#fff3c4", "#ffe08a", "#bff2ff", "#ff9a5c", "#ffd36b", "#fdba74"]);
  assert.deepEqual(D.holo, { cols: [["#ff7a2a", 0.3], ["#ff9a5c", 0.62], ["#ffc79e", 0.95]], glow: "#ff6a1a", hot: "#ffe2c8" });
  assert.equal(D.glow, true);
});

test("LIGHT uses the approved values of mock-up 03", () => {
  const L = P.LIGHT;
  assert.deepEqual([L.core, L.skill, L.label, L.read, L.write, L.ctx, L.newNote, L.memory, L.link],
    ["#dc5a0a", "#be780a", "#7a480a", "#b47800", "#048c60", "#0078af", "#1e222c", "#e16e28", "#0e6696"]);
  assert.deepEqual(L.age, ["#b08800", "#cd7000", "#8c6014", "#646e7e", "#3c5c87"]);
  assert.equal(L.holo.cols[0][0], "#c2540c");
  assert.equal(L.glow, false);
});

test("both palettes have the same keys and are frozen", () => {
  assert.deepEqual(Object.keys(P.LIGHT).sort(), Object.keys(P.DARK).sort());
  assert.equal(P.LIGHT.age.length, 5); assert.equal(P.LIGHT.agents.length, 5); assert.equal(P.LIGHT.ageNames.length, 5);
  assert.ok(Object.isFrozen(P.DARK) && Object.isFrozen(P.DARK.age) && Object.isFrozen(P.DARK.holo.cols[0]));
  assert.throws(() => { "use strict"; P.LIGHT.age[0] = "#000000"; });
});

// Marks (dots, rings, lines) need 3:1 on the canvas, small text 4.5:1 (WCAG). The light palette on #fcfcfd:
test("LIGHT: dots, rings and lines reach 3:1 on the light canvas", () => {
  const L = P.LIGHT, marks = { core: L.core, skill: L.skill, external: L.external, read: L.read, write: L.write, spread: L.spread, ctx: L.ctx,
    newLink: L.newLink, newNote: L.newNote, newNoteRing: L.newNoteRing, link: L.link, focusLink: L.focusLink, selected: L.selected, contour: L.holo.cols[0][0], memory: L.memory };
  L.age.forEach((c, i) => { marks[`age${i}`] = c; });
  L.agents.forEach((c, i) => { marks[`agent${i}`] = c; });
  const low = Object.entries(marks).filter(([, c]) => P.contrast(c, LIGHT_BG) < 3).map(([k, c]) => `${k} ${c} ${P.contrast(c, LIGHT_BG).toFixed(2)}`);
  assert.deepEqual(low, []);
});

test("LIGHT: label text reaches 4.5:1 on the light canvas", () => {
  assert.ok(P.contrast(P.LIGHT.label, LIGHT_BG) >= 4.5);
  assert.ok(P.contrast(P.LIGHT.labelHot, LIGHT_BG) >= 4.5);
});

test("DARK: label text on the dark canvas (as today)", () => {
  assert.ok(P.contrast(P.DARK.label, DARK_BG) >= 4.5);
});

test("palettes: the choice only inside the canvas, Herdr's theme around it", () => {
  const light = { canvas: "#fcfcfd" }, dark = { canvas: "#111720" };
  assert.deepEqual(P.palettes("auto", light), { canvas: P.LIGHT, around: P.LIGHT, own: false });
  assert.deepEqual(P.palettes("auto", dark), { canvas: P.DARK, around: P.DARK, own: false });
  assert.deepEqual(P.palettes("dark", light), { canvas: P.DARK, around: P.LIGHT, own: true });
  assert.deepEqual(P.palettes("light", dark), { canvas: P.LIGHT, around: P.DARK, own: true });
  assert.deepEqual(P.palettes("light", light), { canvas: P.LIGHT, around: P.LIGHT, own: false });
  assert.deepEqual(P.palettes(undefined, undefined), { canvas: P.DARK, around: P.DARK, own: false });
});
