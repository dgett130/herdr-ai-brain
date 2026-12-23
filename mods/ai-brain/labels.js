// Which notes get a name in the brain, and where it goes (approved mock-up 05, variant A).
// Pure: no import from Herdr, so tests run in Node. Called by every draw, so it stays cheap: a handful of
// candidates, a few places each, checked against the placed names, the dots and a few fixed boxes.
//
// The names shown: the notes active in LIVE (and the ones just born), MEMORY, then the 8 best-connected notes.
// Each tries right of its dot (as before), then left, above and below. A name that would touch another name, a dot, the LIVE box or the edge is left
// out, never cut short: the box it gets is its whole text (textWidth). The others appear on hover (main.js).

const MEMORY = /(^|\/)MEMORY\.md$/i;

// How wide a text is drawn, in px, at font size `size`. The API can't measure text, so this adds up a width per
// kind of character (in em, close to Segoe UI and other sans fonts, a little generous) plus a small margin:
// rather a box a few px too wide than a name that doesn't fit in it. Capitals were the problem (MEMORY at
// 0.6 em a character came out "MEM…").
export function charEm(ch) {
  if (/[MW]/.test(ch)) return 0.9;
  if (/[IJ]/.test(ch)) return 0.34;
  if (/[A-Z]/.test(ch)) return 0.68;
  if (/[mw]/.test(ch)) return 0.84;
  if (/[ijl]/.test(ch)) return 0.27;
  if (/[ftr]/.test(ch)) return 0.37;
  if (/[a-z]/.test(ch)) return 0.56;
  if (/[0-9]/.test(ch)) return 0.57;
  if (/[ .,:;'!|]/.test(ch)) return 0.29;
  if (/[-_()[\]/\\"]/.test(ch)) return 0.43;
  return 0.7;   // anything else: other letters, symbols
}
const EMS = new Map();   // text → its width in em: every draw asks again for the same few names
export function textWidth(text, size) {
  const s = String(text ?? "");
  let em = EMS.get(s);
  if (em === undefined) {
    em = 0;
    for (const ch of s) em += charEm(ch);
    if (EMS.size > 1000) EMS.clear();
    EMS.set(s, em);
  }
  return em > 0 ? Math.ceil(em * size * 1.08 + 2) : 0;
}

// nodes: [{ path, degree }] → paths in order of priority, without repeats: hot (in the given order, only the
// ones that are nodes), then MEMORY, then the `top` best connected (degree high to low, then path).
export function labelCandidates(nodes, { top = 8, hot = [], isMemory = (p) => MEMORY.test(p) } = {}) {
  const have = new Set(), out = [], seen = new Set();
  for (const n of nodes) have.add(n.path);
  const add = (p) => { if (have.has(p) && !seen.has(p)) { seen.add(p); out.push(p); } };
  for (const p of hot) add(p);
  for (const n of nodes) if (isMemory(n.path)) add(n.path);
  const best = nodes.slice().sort((a, b) => (b.degree ?? 0) - (a.degree ?? 0) || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  for (let i = 0; i < best.length && i < top; i++) add(best[i].path);
  return out;
}

// The box of a name beside its dot: r right, l left, a above, b below (x, y: the dot's centre, r: its radius).
function box(c, side, w, h, gap) {
  const { x, y, r } = c;
  if (side === "r") return [x + r + gap, y - h / 2, x + r + gap + w, y + h / 2];
  if (side === "l") return [x - r - gap - w, y - h / 2, x - r - gap, y + h / 2];
  if (side === "a") return [x - w / 2, y - r - gap - h, x + w / 2, y - r - gap];
  return [x - w / 2, y + r + gap, x + w / 2, y + r + gap + h];
}

const SIDES = ["r", "l", "a", "b"];

// cands: [{ path, text, x, y, r }] by priority; dots: [{ path, x, y, r }]; obstacles: [{ x0, y0, x1, y1 }];
// bounds: { width, height }. Each candidate tries the four places beside its dot. size: the font size (the width comes from
// textWidth; charW, a fixed width per character, is the old estimate, kept for comparison). A name wider than
// maxW is left out, not cut. → [{ path, text, x, y, w, h, side }], x and y the name's top left corner, side
// one of r l a b.
export function placeLabels(cands, dots, obstacles, bounds, { size = 8, charW = 0, h = 12, gap = 4, pad = 2, maxW = 240 } = {}) {
  const placed = [], boxes = [];   // boxes: the placed names, as flat [x0, y0, x1, y1, ...]
  const W = bounds?.width ?? Infinity, H = bounds?.height ?? Infinity;
  for (const c of cands) {
    const text = String(c.text ?? ""), w = charW > 0 ? text.length * charW : textWidth(text, size);
    if (!(w > 0) || w > maxW || !Number.isFinite(c.x) || !Number.isFinite(c.y)) continue;
    const tries = SIDES.map((side) => [side, ...box(c, side, w, h, gap)]);
    for (const [side, x0, y0, x1, y1] of tries) {
      if (x0 < 0 || y0 < 0 || x1 > W || y1 > H) continue;
      const a0 = x0 - pad, b0 = y0 - pad, a1 = x1 + pad, b1 = y1 + pad;
      let hit = false;
      for (let i = 0; i < boxes.length && !hit; i += 4) hit = a0 < boxes[i + 2] && a1 > boxes[i] && b0 < boxes[i + 3] && b1 > boxes[i + 1];
      for (let i = 0; i < obstacles.length && !hit; i++) { const o = obstacles[i]; hit = a0 < o.x1 && a1 > o.x0 && b0 < o.y1 && b1 > o.y0; }
      // A dot touches the box when the box's nearest point to its centre is inside its radius.
      for (let i = 0; i < dots.length && !hit; i++) {
        const d = dots[i]; if (d.path === c.path) continue;
        const nx = d.x < a0 ? a0 : d.x > a1 ? a1 : d.x, ny = d.y < b0 ? b0 : d.y > b1 ? b1 : d.y, dx = d.x - nx, dy = d.y - ny;
        hit = dx * dx + dy * dy < d.r * d.r;
      }
      if (hit) continue;
      boxes.push(x0, y0, x1, y1);
      placed.push({ path: c.path, text: c.text, x: x0, y: y0, w, h, side });
      break;
    }
  }
  return placed;
}
