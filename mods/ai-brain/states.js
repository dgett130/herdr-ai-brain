// The canvas when there is nothing to draw yet (approved mock-up 02): no memory, reading, Python missing, helper error.
// Each state fills the card and centres itself over a faint silhouette of the brain: a few thin elliptic arcs in
// the hologram's orange, no nodes and no data. The arcs are built once and kept (building paths in every render
// would cost time Herdr does not give a render); only their colours change with the palette.

import { div, PathBuilder } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { lastLines } from "./panel-logic.js";

// ---- the silhouette ----
const SIL_W = 400, SIL_H = 340, SIL_ARCS = 22;
let silPaths = null;   // three built paths (back, middle, front): the geometry is the same for every palette

// A small seeded generator, so the arcs are the same at every start (mulberry32).
function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let r = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function silhouettePaths() {
  if (silPaths) return silPaths;
  const rnd = seeded(5), cx = SIL_W / 2, cy = SIL_H / 2, RX = SIL_W / 2 / 1.2, RY = SIL_H / 2 / 1.2;
  const B = [PathBuilder.stroke(1.2), PathBuilder.stroke(1.2), PathBuilder.stroke(1.2)];
  for (let k = 0; k < SIL_ARCS; k++) {
    const a0 = rnd() * 2 * Math.PI, da = 0.2 + rnd() * 0.5, rr = 0.8 + rnd() * 0.35;
    const pts = Array.from({ length: 15 }, (_, s) => [cx + Math.cos(a0 + (da * s) / 14) * RX * rr, cy + Math.sin(a0 + (da * s) / 14) * RY * rr]);
    B[k % 3] = B[k % 3].add_polygon(pts, false);
  }
  silPaths = B.map((b) => b.build());
  return silPaths;
}

// The silhouette centred in the card, `a` its strength (0.10 behind the errors .. 0.22 while reading).
function silhouette(pal, ui, a) {
  const cols = pal?.holo?.cols ?? [[ui.accent, 0.3], [ui.accent, 0.62], [ui.accent, 0.95]], k = [0.5, 0.75, 1];
  return h_flex().absolute().inset_0().justify_center().items_center()
    .child(div().relative().flex_none().w(SIL_W).h(SIL_H)
      .children(silhouettePaths().map((p, i) => globalThis.window.paint_path(p, ui.alpha(cols[i][0], a * k[i])).absolute().top(0).left(0).size_full())));
}

// The frame of every state: fills the card, the silhouette behind, the content centred on top.
const frame = (pal, ui, a, content) => v_flex().flex_1().size_full().min_h(0).px(16).relative().overflow_hidden().justify_center().items_center()
  .child(silhouette(pal, ui, a)).child(content);

// A neutral button (Retry is not orange: approved).
const button = (t, ui, id, label, onClick, w) => h_flex().id(id).h(28).min_w(w).px(12).justify_center().items_center().rounded(6).border_1().border_color(t.border)
  .text_color(t.foreground).text_size(ui.S().secondary).cursor_pointer().hover((s) => s.bg(t.hover)).on_mouse_down("left", ui.stop).on_click(onClick).child(label);

// A card for the errors, its round sign (! or ×) and title.
const card = (t, ui) => v_flex().w_full().max_w(420).p(18).gap(6).rounded(10).border_1().border_color(t.border).bg(ui.alpha(t.popover ?? t.chrome, 0.96)).shadow_lg();
const sign = (c, mark) => h_flex().w(20).h(20).flex_none().justify_center().items_center().rounded_full().border_2().border_color(c).text_color(c).font_bold().child(mark);
const title = (ui, c, sign0, label) => h_flex().gap(10).items_center().mb(4).child(sign0).child(div().font_bold().text_size(ui.S().title + 1).text_color(c).child(label));
const monoBox = (t, ui, lines) => v_flex().w_full().mt(8).px(10).py(5).rounded(6).border_1().border_color(t.border).bg(t.background ?? t.canvas)
  .font_family(ui.mono()).text_size(ui.S().label).text_color(t.muted).children(lines.map((l) => div().whitespace_nowrap().truncate().child(l || " ")));

// (a) The project has no memory notes yet.
export function emptyState(t, pal, ui) {
  const S = ui.S();
  return frame(pal, ui, 0.14, v_flex().items_center().gap(4).px(16)
    .child(div().relative().w(36).h(36).mb(8).rounded_full().border_1().border_color(ui.alpha(t.muted, 0.6))
      .child(div().absolute().top(14).left(14).w(8).h(8).rounded_full().bg(ui.alpha(t.muted, 0.7))))
    .child(div().font_bold().text_size(S.title + 2).text_color(t.foreground).mb(6).child("No memory yet"))
    .child(div().text_size(S.secondary).text_color(t.muted).text_center().child("This project has no memory notes yet."))
    .child(div().text_size(S.secondary).text_color(t.muted).text_center().child("They'll show up here as soon as an agent writes one.")));
}

// (b) Reading memory: the text in the middle and three orange dots; with reduceMotion they stand still.
export function loadingState(t, pal, ui, { reduceMotion } = {}) {
  const dots = [0.9, 0.55, 0.25].map((o, i) => div().w(5).h(5).rounded_full().bg(ui.accent).opacity(o)
    .when(!reduceMotion, (el) => el.loop("opacity", { from: 0.2, to: 1, period: 900 + 300 * i })));
  return frame(pal, ui, 0.22, v_flex().items_center().gap(12)
    .child(div().text_size(ui.S().body).text_color(ui.alpha(t.muted, 0.85)).child("Reading memory…"))
    .child(h_flex().gap(7).items_center().children(dots)));
}

// What to do when no Python is found, for the platform the helper runs on. On Windows the mod tries the
// Windows Python first (py -3, python, python3), then python3 in the default WSL distro.
function pythonHelp(platform) {
  if (platform === "windows") return { text: "AI Brain reads memory with a small Python helper. Install Python 3.9 or newer (python.org), or python3 in WSL, then retry.", check: "py -3 --version" };
  return { text: "AI Brain reads memory with a small Python helper. Install python3 (3.9 or newer), then retry.", check: "python3 --version" };
}

// The lines shown: the last ones, after a line that counts the earlier ones (panel-logic.js lastLines).
const clipLines = (message, max = 5) => lastLines(message, max);

// (d) kind "python": Python not found. (e) kind "generic": the helper stopped with an error.
// onRetry / onCopy are click handlers (e, cx); copied = the details were just copied.
export function errorState(t, pal, ui, { kind, message, platform, onRetry, onCopy, copied } = {}) {
  const S = ui.S(), muted = (s) => div().text_size(S.secondary).text_color(t.muted).child(s);
  if (kind === "python") {
    const warn = pal?.mode === "light" ? pal.read : "#facc15", help = pythonHelp(platform);
    return frame(pal, ui, 0.1, card(t, ui)
      .child(title(ui, t.foreground, sign(warn, "!"), "Python not found"))
      .child(muted(help.text))
      .child(div().mt(10).text_size(S.label).text_color(t.muted).child("Check it in a terminal:"))
      .child(monoBox(t, ui, [help.check]).mt(2))
      .child(h_flex().mt(14).justify_center().child(button(t, ui, "lm-retry", "Retry", onRetry, 80))));
  }
  return frame(pal, ui, 0.1, card(t, ui)
    .child(title(ui, t.ansi1, sign(t.ansi1, "×"), "Couldn't read memory"))
    .child(muted("The memory helper stopped with an error. Retry, or copy the details if it keeps happening."))
    .child(monoBox(t, ui, clipLines(message)))
    .child(h_flex().mt(14).gap(12).justify_center()
      .child(button(t, ui, "lm-retry", "Retry", onRetry, 80))
      .child(button(t, ui, "lm-copy-details", copied ? "Copied" : "Copy details", onCopy, 116))));
}
