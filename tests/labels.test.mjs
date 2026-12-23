// Tests for labels.js (which notes get a name in the Brain view, and where). Run from the mod's folder:
//   node --test tests/labels.test.mjs
// Made-up notes only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { labelCandidates, placeLabels, textWidth } from "../mods/ai-brain/labels.js";

const nodes = (degrees) => Object.entries(degrees).map(([path, degree]) => ({ path, degree }));

test("candidates: hot first, then MEMORY, then the 8 best connected", () => {
  const n = nodes({ "a.md": 9, "b.md": 8, "c.md": 7, "d.md": 6, "e.md": 5, "f.md": 4, "g.md": 3, "h.md": 2, "i.md": 1, "j.md": 0, "MEMORY.md": 0 });
  assert.deepEqual(labelCandidates(n, { hot: ["j.md"] }),
    ["j.md", "MEMORY.md", "a.md", "b.md", "c.md", "d.md", "e.md", "f.md", "g.md", "h.md"]);
});

test("candidates: no repeats, missing hot notes ignored, MEMORY in a folder", () => {
  const n = nodes({ "x/MEMORY.md": 10, "a.md": 3, "b.md": 2 });
  assert.deepEqual(labelCandidates(n, { hot: ["gone.md", "a.md", "a.md"] }), ["a.md", "x/MEMORY.md", "b.md"]);
  assert.deepEqual(labelCandidates(n, { top: 1 }), ["x/MEMORY.md"]);
  assert.deepEqual(labelCandidates([], { hot: ["a.md"] }), []);
});

test("candidates: equal degree sorted by path, the input left as it was", () => {
  const n = nodes({ "z.md": 2, "m.md": 2, "a.md": 2, "q.md": 5 });
  const before = n.map((x) => x.path);
  assert.deepEqual(labelCandidates(n, { top: 3 }), ["q.md", "a.md", "m.md"]);
  assert.deepEqual(n.map((x) => x.path), before);
});

const B = { width: 400, height: 300 }, O = { charW: 6, h: 12, gap: 4, pad: 2, maxW: 150 };

test("placement: right of the dot by default", () => {
  const [p] = placeLabels([{ path: "a", text: "note", x: 100, y: 100, r: 5 }], [{ path: "a", x: 100, y: 100, r: 5 }], [], B, O);
  assert.deepEqual(p, { path: "a", text: "note", x: 109, y: 94, w: 24, h: 12, side: "r" });
});

test("placement: left, above, below when the right is taken", () => {
  const c = { path: "a", text: "note", x: 100, y: 100, r: 5 };
  const right = { x0: 115, y0: 90, x1: 140, y1: 110 };
  assert.equal(placeLabels([c], [], [right], B, O)[0].side, "l");
  const left = { x0: 60, y0: 90, x1: 85, y1: 110 };
  assert.equal(placeLabels([c], [], [right, left], B, O)[0].side, "a");
  const above = { x0: 80, y0: 70, x1: 120, y1: 92 };
  assert.equal(placeLabels([c], [], [right, left, above], B, O)[0].side, "b");
  const below = { x0: 80, y0: 108, x1: 120, y1: 130 };
  assert.deepEqual(placeLabels([c], [], [right, left, above, below], B, O), []);
});

test("placement: kept inside the bounds", () => {
  // At the right edge the name goes left; in the corner it finds no place.
  assert.equal(placeLabels([{ path: "a", text: "a long note", x: 395, y: 150, r: 3 }], [], [], B, O)[0].side, "l");
  assert.deepEqual(placeLabels([{ path: "a", text: "x".repeat(40), x: 2, y: 2, r: 2 }], [], [], { width: 60, height: 10 }, O), []);
});

test("placement: another dot blocks a place, its own dot does not", () => {
  const c = { path: "a", text: "note", x: 100, y: 100, r: 5 };
  const own = { path: "a", x: 100, y: 100, r: 5 }, other = { path: "b", x: 120, y: 100, r: 4 };
  assert.equal(placeLabels([c], [own], [], B, O)[0].side, "r");
  assert.equal(placeLabels([c], [own, other], [], B, O)[0].side, "l");
});

test("placement: a later name gives way to an earlier one", () => {
  const out = placeLabels([{ path: "a", text: "first", x: 100, y: 100, r: 4 }, { path: "b", text: "second", x: 100, y: 104, r: 4 }], [], [], B, O);
  assert.equal(out.length, 2);
  assert.deepEqual(out.map((p) => p.side), ["r", "l"]);
});

// Changed by I (D1): a name too wide used to get a box 150 px wide and be drawn cut short ("MEM…"); names are
// now whole or left out.
test("placement: a name wider than maxW is left out, not cut; empty text and bad positions skipped", () => {
  assert.deepEqual(placeLabels([{ path: "a", text: "x".repeat(100), x: 10, y: 100, r: 2 }], [], [], { width: 800, height: 300 }, O), []);
  const [p] = placeLabels([{ path: "a", text: "x".repeat(25), x: 10, y: 100, r: 2 }], [], [], { width: 800, height: 300 }, O);
  assert.equal(p.w, 150);
  assert.deepEqual(placeLabels([{ path: "a", text: "", x: 10, y: 10, r: 2 }, { path: "b", text: "b", x: NaN, y: 10, r: 2 }], [], [], B, O), []);
});

test("a dense made-up brain: 70 dots, no two names overlap, none touches a dot or the LIVE box", () => {
  let seed = 3; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const dots = Array.from({ length: 70 }, (_, i) => ({ path: `note-${i}.md`, x: 60 + rnd() * 500, y: 60 + rnd() * 420, r: 3 + rnd() * 5, degree: Math.floor(rnd() * 12) }));
  dots.push({ path: "MEMORY.md", x: 310, y: 270, r: 7, degree: 30 });
  const live = { x0: 10, y0: 10, x1: 260, y1: 70 };
  const order = labelCandidates(dots, { hot: ["note-5.md", "note-9.md"] });
  const byPath = new Map(dots.map((d) => [d.path, d]));
  const cands = order.map((p) => ({ ...byPath.get(p), text: p.replace(".md", "") }));
  const out = placeLabels(cands, dots, [live], { width: 626, height: 540 }, O);
  assert.ok(out.length >= 6, `placed ${out.length}`);
  const touch = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) assert.ok(!touch(out[i], out[j]), `${out[i].path} / ${out[j].path}`);
  for (const p of out) {
    assert.ok(!touch(p, { x: live.x0, y: live.y0, w: live.x1 - live.x0, h: live.y1 - live.y0 }));
    for (const d of dots) {
      if (d.path === p.path) continue;
      const nx = Math.max(p.x, Math.min(d.x, p.x + p.w)), ny = Math.max(p.y, Math.min(d.y, p.y + p.h));
      assert.ok((d.x - nx) ** 2 + (d.y - ny) ** 2 >= d.r * d.r, `${p.path} touches ${d.path}`);
    }
  }
  // The hot notes and MEMORY have priority: placed when they fit.
  assert.equal(out[0].path, "note-5.md");
});

// ---- I (D1): names drawn whole. Made-up names only.

// Advance widths of Segoe UI (em), for the check: what Herdr really draws, a little less than the estimate.
const SEGOE = { M: 0.884, E: 0.513, O: 0.735, R: 0.587, Y: 0.547, W: 0.92, A: 0.64, a: 0.51, e: 0.53, i: 0.24, l: 0.24, m: 0.84, n: 0.55, o: 0.57, p: 0.57, r: 0.35, s: 0.43, t: 0.32, "-": 0.39 };
const segoe = (text, size) => [...text].reduce((n, ch) => n + (SEGOE[ch] ?? 0.6), 0) * size;

test("text width: capitals are wider than 0.6 em, MEMORY fits whole", () => {
  const old = "MEMORY".length * 8 * 0.6;
  assert.ok(textWidth("MEMORY", 8) > old, `${textWidth("MEMORY", 8)} vs ${old}`);
  assert.ok(textWidth("MEMORY", 8) >= 0.7 * 8 * 6);
  assert.ok(textWidth("MEMORY", 8) >= segoe("MEMORY", 8));
  assert.ok(textWidth("WARM AREA", 8) >= segoe("WARM AREA", 8));
});

test("text width: lowercase names covered, not much wider than drawn", () => {
  for (const name of ["plain-notes-sample", "simple-test-items", "mini-map-entries", "a"]) {
    const w = textWidth(name, 8), real = segoe(name, 8);
    assert.ok(w >= real, `${name}: ${w} < ${real}`);
    assert.ok(w <= real * 1.35 + 4, `${name}: ${w} too wide for ${real}`);
  }
  assert.equal(textWidth("", 8), 0);
  assert.ok(textWidth("MEMORY", 16) > textWidth("MEMORY", 8));
});

test("MEMORY and a long lowercase name close by: whole boxes, no overlap", () => {
  // MEMORY's dot just left of a note with a long name; with 0.6 em a character MEMORY's box came out short.
  const dots = [{ path: "MEMORY.md", x: 100, y: 100, r: 5 }, { path: "n.md", x: 150, y: 112, r: 4 }];
  const cands = [{ path: "MEMORY.md", text: "MEMORY", x: 100, y: 100, r: 5 }, { path: "n.md", text: "plain-notes-sample-items", x: 150, y: 112, r: 4 }];
  const out = placeLabels(cands, dots, [], { width: 400, height: 300 }, { size: 8, h: 12 });
  assert.equal(out.length, 2);
  for (const p of out) assert.ok(p.w >= segoe(p.text, 8), `${p.text}: box ${p.w}`);
  const [a, b] = out;
  assert.ok(!(a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y), "overlap");
  // The old estimate gave MEMORY a box narrower than its text.
  const [old] = placeLabels([cands[0]], dots, [], { width: 400, height: 300 }, { charW: 8 * 0.6, h: 12 });
  assert.ok(old.w < segoe("MEMORY", 8));
});
