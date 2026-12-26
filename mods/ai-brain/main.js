// AI Brain: Claude Code's memory (~/.claude/projects/*/memory) beside your agents. Pick a project, see its
// notes inside a turning brain, with the notes the sessions read and write right now (LIVE), and Health's
// checks on them. Read-only. Data comes from `ai-brain-helper`, run on this computer (helper.js).
// Roles (props.role): the panel (default); "toggle", the tab-bar button that shows or hides the panel.
import { View, div, svg, PathBuilder } from "gpui-kit";
import { createSim, step, collide, ALPHA_MIN } from "./force.js";
import { window as herdrWindow } from "herdr";
import { v_flex, h_flex, TextView, InputState, Input } from "gpui-base";
import { exec, run, shared, setShared, theme, settings, layout, nextCommand, panes, focused, spaces, props as blockProps, appHome, home, readTextFile } from "herdr";
import { createMemview } from "./helper.js";
// The approved mock-ups (G): settings menu, legend, empty/loading/error states, names without overlaps, light colours.
import { palette, palettes } from "./palette.js";
import { labelCandidates, placeLabels, textWidth } from "./labels.js";
import { readSettings, nonDefault, writeSetting, resetSettings, migrateKeys } from "./settings-store.js";
import { settingsButton, settingsMenu } from "./settings.js";
import { legend as legendFull, legendMini, legendTabs, legendLayout } from "./legend.js";
import { emptyState, loadingState, errorState } from "./states.js";
import { agoText, sessionName, panesToName, errorKind, liveState, isDevCommand, addFeedRow, sideBySide, newPerf, addRender, newPace, paceRender, paceCut, paceSlow, togglePlan, homeOf, spaceFolder, projectFor, withChoice } from "./panel-logic.js";

const PANEL = "ai-brain-panel";
// The tab-bar button opens the panel as a split pane (pane.split {mod}) beside the tab's first terminal, and closes it:
// one panel per space, each with its own project (mock-up 12; panel-logic.js togglePlan).
const memoryPane = (tab = focused()?.tab) => { const mine = panes().filter((p) => p.mod === MOD_DIR); return mine.find((p) => p.tab === tab) ?? mine[0]; };
function toggleMemoryPane() {
  // A layout that places the panel itself: show or hide that node (a pane as well would be a second copy).
  const node = panelNode();
  if (node) { run("layout.toggle", { id: node.id }); return; }
  const at = focused(), tab = at?.tab, space = spaces().find((s) => s.id === at?.space);
  const plan = togglePlan(panes(), MOD_DIR, tab, (space?.tabs ?? []).map((x) => x.id));
  // Beside the first terminal: the panel goes to its right, between the first and the second agent. It is told which
  // space and tab it is in, and the keyboard goes back to the pane that had it (a new pane takes it).
  if (plan.open) {
    run("pane.split", { ...(plan.beside ? { pane: plan.beside } : {}), direction: "right", mod: MOD_DIR, props: { space: at?.space, tab } });
    const back = at?.pane ?? plan.beside; if (back) run("pane.focus", { pane: back });
  }
  for (const pane of plan.close) run("pane.close", { pane });
}
const PICKED = "aiBrain.agent.v1"; // the project picked last (until 19/12/2026 under an older name: settings-store.js RENAMED)
const SPACES = "aiBrain.spaces.v1"; // the projects picked by hand, one per space: { space id: project id }
const HEAT = "#f97316"; // the accent orange, the same in every theme
// A note's kind colour (core orange, skills amber, external warm white) is in palette.js (G), dark and light: the
// note card's dot shows it; the brain colours its dots by age.

// settings() is a host call: a render reads it once (render sets frame.cfg) and S() is worked out once.
const frame = { cfg: null, s: null };
const cfg = () => frame.cfg ?? settings();
function S() {
  if (frame.s) return frame.s;
  const b = Number(cfg().ui_font_size) || 13;
  const s = { title: b + 1, body: b + 0.5, secondary: b - 0.5, label: b - 1, tiny: Math.max(8, b - 5) };
  if (frame.cfg) frame.s = s;
  return s;
}
const mono = () => cfg().font_family || "Menlo";
const icon = (name, size, color) => svg(`mods/${MOD_DIR}/icons/${name}.svg`).size(size).flex_none().text_color(color);
const stop = (_e, cx) => cx.stop_propagation();
const hiNow = () => globalThis.performance?.now?.() ?? Date.now();
// This copy's folder under mods/ (ai-brain, or a test copy), read from where this file was loaded.
const MOD_DIR = (() => { try { throw new Error(); } catch (e) { return String(e.stack ?? "").match(/mods[\\/]([^\\/]+)[\\/]main\.js/)?.[1] ?? "ai-brain"; } })();
const QUALITY = "aiBrain.quality.v1";
// Is the panel on screen? win: herdr's window() (null during a check); hidden: the layout hides its node;
// all: panes(); mod: this copy's folder; tab: the tab on screen; blocks: how many layout blocks show this mod.
// Shown when the window is up (not minimised: a window behind another, or on a second screen, still counts as
// shown, decision of 19/12/2026) and a pane of this mod sits in that tab, not behind another pane
// zoomed there. When it can't tell which copy this is (a layout block of the mod, or no pane of it) or no tab
// is known, it counts as shown; the render check (animTick) still stops a copy that isn't drawn.
export function panelShown(win, hidden, all, mod, tab, blocks = 0, home = null) {
  if (win && !win.visible) return false;
  if (hidden) return false;
  const mine = (all ?? []).filter((p) => p.mod === mod);
  if (!mine.length || !tab || blocks > 0) return true;
  if (home && home !== tab) return false; // each space has its panel: this copy's is in another tab
  return mine.some((p) => p.tab === tab && !all.some((q) => q.tab === tab && q.zoomed && q.pane !== p.pane));
}
// The header's first row on a narrow panel (I, defect B): the search gives way first, down to search[0], and only
// then the agent's name, down to minName (about 7 characters, so it stays readable). row: the row's width; fixed: the
// px of everything else in it (icon, buttons, gaps); chrome: the picker's px besides the name; name: the name's
// estimated width. → { search, name }: the widths to give them (name: the most it may take).
export function headerFit(row, fixed, chrome, name, minName, [sMin, sMax] = [72, 260]) {
  const free = Math.max(0, row - fixed - chrome);
  const search = Math.max(sMin, Math.min(sMax, free - name));
  return { search, name: Math.max(Math.min(name, minName), Math.min(name, free - search)) };
}
const later = (cx, fn) => cx.spawn(async (cx) => { await cx.sleep(0); return fn(cx); });
// Opacity as two hex digits, kept in 0..1 (a value outside, or NaN, would make a colour Herdr cannot draw).
const alpha = (c, a) => {
  if (!/^#[0-9a-f]{6}$/i.test(c)) return c;
  if (!Number.isFinite(a)) { noteBad("alpha", a); a = 0; }
  return c + Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, "0");
};
// The first value that is not a finite number, per place, is noted in the shared key aiBrain.badValue.v1.
const badSeen = new Set();
function noteBad(where, v) {
  if (badSeen.has(where)) return; badSeen.add(where);
  try { setShared("aiBrain.badValue.v1", { ...(shared("aiBrain.badValue.v1") ?? {}), [where]: { value: String(v), at: new Date().toISOString() } }); } catch {}
}

// What the new interface modules (settings.js, legend.js, states.js) need from here.
const ui = { S, icon, alpha, stop, mono, accent: HEAT };
const PLATFORM = /^(win32|windows)$/.test(process.platform) ? "windows" : /^(darwin|macos)$/.test(process.platform) ? "macos" : "linux";

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) { const f = find(child, id); if (f) return f; }
  return null;
}
function findWhere(node, test) {
  if (node && test(node)) return node;
  for (const child of node?.children ?? []) { const f = findWhere(child, test); if (f) return f; }
  return null;
}
// The layout node that holds the panel, if the layout places it: the node with id ai-brain-panel (as in Loci's
// layout), else a block of this mod that is not the tab-bar button. null when the panel lives in a pane.
const panelNode = (l = layout()) => find(l, PANEL)
  ?? findWhere(l, (n) => n.content?.mod === MOD_DIR && n.content?.props?.role !== "toggle");
// Herdr's own zoom (settings.zoom) scales what a mod draws, but sizes and pointer positions
// arrive unscaled: divide them by this to get the units left()/top() use.
const appZoom = () => Number(cfg().zoom) || 1;
const panelWidth = () => Number(panelNode()?.size?.px) || null;
// AI Brain reads the memory of this computer only. props.pinned lists project names shown first, under "Pinned".
const pinnedNames = () => (Array.isArray(blockProps()?.pinned) ? blockProps().pinned : []);
// Development mode: a `.dev` file in the mod's folder. Without it the measuring and test commands are ignored
// (panel-logic.js isDevCommand). Read when such a command arrives, so creating the file needs no reload.
async function devMode() {
  try { return (await readTextFile(`${appHome()}/mods/${MOD_DIR}/.dev`)) != null; } catch { return false; }
}

// Runs the helper with the Python this machine has (native, or on Windows the default WSL
// distribution), found once at the first call: see helper.js.
const memview = createMemview({ exec, appHome: appHome(), home: home(), platform: process.platform, mod: MOD_DIR });

function splitFrontmatter(text) {
  if (!text.startsWith("---")) return { meta: {}, body: text };
  const end = text.indexOf("\n---", 3);
  if (end < 0) return { meta: {}, body: text };
  const meta = {};
  for (const line of text.slice(3, end).split("\n")) {
    const m = line.match(/^(\w+):\s*(.*)$/);
    if (m) meta[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return { meta, body: text.slice(text.indexOf("\n", end + 1) + 1) };
}


// ---- The tab-bar button ----

function toggle(side) {
  // Lit when the panel is in the tab on screen: another space's panel doesn't count.
  const tab = focused()?.tab, node = panelNode(), t = theme(), on = node ? !node.hidden : panes().some((p) => p.mod === MOD_DIR && p.tab === tab);
  return h_flex().size_full().when(side === "left", (el) => el.pl(10)).when(side !== "left", (el) => el.pr(6)).items_center().bg(t.chrome).border_b(1).border_color(t.border)
    .child(h_flex().id("toggle-ai-brain").h(26).px(8).gap(5).flex_none().items_center().rounded(6)
      .text_size(12).bg(on ? t.selected : t.chrome).text_color(on ? t.foreground : t.muted)
      .hover((s) => s.bg(t.hover)).on_mouse_down("left", stop)
      .on_click(() => toggleMemoryPane())
      .child(icon("mark", 15, on ? t.foreground : t.muted)).child("AI Brain"));
}

const card = (t) => v_flex().min_h(0).min_w(0).rounded(10).border_1().border_color(t.border).bg(t.background).overflow_hidden();

// The AI Brain hologram (after the approved Blender model, v4): groups of thin polylines, each a flat
// [x, y, z, ...] array in its group's own frame, built once with a fixed seed. y is up/down, as in the panel.
// light (quality "light"): fewer patches and ribbon streaks, shorter patches and sparser ribbons; the full
// model draws the same random numbers in the same order as always, so it looks exactly as before.
export function buildHolo(light = false) {
  let seed = 7;
  const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const U = (a, b) => a + (b - a) * rnd(), pick = (arr) => arr[Math.floor(rnd() * arr.length)], sgn = () => (rnd() < 0.5 ? -1 : 1);
  const rotM = (ax, ay) => { const cx = Math.cos(ax), sx = Math.sin(ax), cy = Math.cos(ay), sy = Math.sin(ay); return [cy, sx * sy, cx * sy, 0, cx, -sx, -sy, sx * cy, cx * cy]; };
  const apply = (M, x, y, z) => [M[0] * x + M[1] * y + M[2] * z, M[3] * x + M[4] * y + M[5] * z, M[6] * x + M[7] * y + M[8] * z];
  const sph = (la, lo, r) => [Math.cos(la) * Math.cos(lo) * r, Math.sin(la) * r, Math.cos(la) * Math.sin(lo) * r];
  // Circuit traces on a sphere: mostly along the parallels with right-angle jogs, gathered in patches.
  const traces = (count, r0, r1, step, len, along, clusters) => {
    const centers = Array.from({ length: clusters }, () => [Math.asin(U(-0.85, 0.85)), U(0, Math.PI * 2), U(0.25, 0.6)]);
    const frames = Array.from({ length: 5 }, () => rotM(U(-1.5, 1.5), U(0, 6.28)));
    const out = [];
    for (let n = 0; n < count; n++) {
      const c = pick(centers), M = pick(frames), d = sgn(), r = U(r0, r1), pts = [];
      let la = Math.max(-1.2, Math.min(1.2, c[0] + (rnd() - 0.5) * c[2] * 2)), lo = c[1] + (rnd() - 0.5) * c[2] * 3;
      const push = () => pts.push(...apply(M, ...sph(la, lo, r)));
      push();
      for (let k = 0, steps = 2 + Math.floor(rnd() * (len - 1)); k < steps; k++) {
        const st = U(step[0], step[1]);
        if (rnd() < along) { lo += (d * st) / Math.max(0.3, Math.cos(la)); push(); }
        else { la = Math.max(-1.3, Math.min(1.3, la + sgn() * st * 0.6)); push(); }
      }
      out.push(pts);
    }
    return out;
  };
  // A patch of circuit: one long right-angle zig-zag kept inside a small area of a sphere, so a whole patch
  // is a single line to draw (each line is a host call, and those cost more than points).
  const patches = (count, r0, r1, step, corners, spread) => {
    const out = [];
    for (let n = 0; n < count; n++) {
      const M = rotM(U(-1.5, 1.5), U(0, 6.28)), la0 = Math.asin(U(-0.8, 0.8)), lo0 = U(0, Math.PI * 2), pts = [];
      let la = la0, lo = lo0, r = U(r0, r1), d = sgn();
      const push = () => pts.push(...apply(M, ...sph(la, lo, r)));
      push();
      for (let k = 0; k < corners; k++) {
        const st = U(step[0], step[1]), dla = la - la0, dlo = (lo - lo0) * Math.cos(la0);
        if (rnd() < 0.55) {                                   // along the parallel, turning back at the patch's edge
          if (Math.abs(dlo) > spread) d = dlo > 0 ? -1 : 1; else if (rnd() < 0.25) d = -d;
          lo += (d * st) / Math.max(0.3, Math.cos(la));
        } else la += (Math.abs(dla) > spread * 0.7 ? -Math.sign(dla) : sgn()) * st * 0.6;   // a jog across
        if (rnd() < 0.08) r += sgn() * U(0.004, 0.012);       // now and then a step to the next layer
        push();
      }
      out.push(pts);
    }
    return out;
  };
  // A ribbon: broken streaks around a ring in the local x-y plane, with small jogs between tracks.
  const band = (count, R, w, th, a0, a1, step = 0.15) => {
    const out = [];
    for (let n = 0; n < count; n++) {
      let t = U(a0, a1), r = R + (rnd() - 0.5) * 2 * w, z = (rnd() - 0.5) * 2 * th;
      const end = t + U(0.25, 1.1), pts = [];
      while (t < end) {
        pts.push(r * Math.cos(t), r * Math.sin(t), z); t += step;
        if (rnd() < 0.12) { if (rnd() < 0.5) r += sgn() * U(0.01, 0.03); else z += sgn() * U(0.008, 0.02); pts.push(r * Math.cos(t), r * Math.sin(t), z); }
      }
      out.push(pts);
    }
    return out;
  };
  // spin: turns in the group's own plane (rad/s); prec: the group's slow turn about the vertical; rib: a ribbon.
  const g = (lines, spin, tilt, prec, rib, hot = false) => ({ lines, spin, tilt, prec, rib, hot });
  // [full, light]: how many lines, how many corners per patch, the ribbons' spacing between points.
  const Q = (full, lite) => (light ? lite : full), RS = Q(0.15, 0.26);
  return [
    g(patches(Q(12, 7), 0.97, 1.02, [0.05, 0.11], Q(19, 13), 0.32), 0.52, rotM(0.25, 0.12), 0, false),   // shell
    g(patches(Q(14, 7), 0.42, 0.5, [0.04, 0.08], Q(21, 14), 0.32), -0.52, rotM(-0.35, 0.2), 0, false, true),     // dense ball
    g(patches(Q(6, 3), 0.24, 0.37, [0.04, 0.08], Q(15, 11), 0.35), 1.05, rotM(0.6, -0.5), 0, false, true),      // inner ball
    g(patches(Q(3, 2), 0.06, 0.18, [0.04, 0.08], Q(11, 9), 0.6), -1.6, rotM(1.1, 0.2), 0, false, true),        // nucleus
    g(band(Q(9, 5), 1.07, 0.03, 0.018, 0, 6.283, RS), 0.52, rotM(0.2, 0), 0.52, true),                  // equator
    g(band(Q(9, 5), 1.24, 0.022, 0.018, 0, 6.283, RS), 1.05, rotM(1.05, 0.9), -0.52, true),             // big ribbon (edge-on: the bright line)
    g(band(Q(6, 3), 0.72, 0.014, 0.012, 0, 6.283, RS), -1.05, rotM(1.3, 2.4), 0.52, true),              // tight loop
    g(band(Q(7, 4), 1.13, 0.028, 0.075, 0, 2.7, RS), 0.52, rotM(0.75, 4.0), -0.52, true),               // broken crescent
  ];
}

export default class AiBrain extends View {
  init(_props, cx) {
    // The values saved under the old key names move to AI Brain's own once (the old keys stay): before anything
    // reads them, the tab-bar button included.
    migrateKeys(shared, setShared);
    this.role = blockProps()?.role ?? "panel";
    if (this.role === "toggle") return;
    // The pane header shows the folder name unless the pane has one of its own. A copy doesn't know its own pane
    // (props().pane is only given to pane-header mods), so every pane of this mod without a name gets one: that is
    // the new one, never a pane already named (panel-logic.js).
    later(cx, () => { for (const pane of panesToName(panes(), MOD_DIR, blockProps()?.pane ?? null)) run("pane.rename", { pane, name: "AI Brain" }); });
    this.agents = []; this.agentId = null; this.picking = false;
    // Where this copy lives ({ space, tab }), known once it is drawn; null in a layout block, which is one for every
    // space and shows the project picked last. own: the space's own project ({ id, name, has }), from its folder.
    this.drawn = false; this.home = null; this.homed = false; this.own = null; this.folder = null; this.folderNext = null;
    this.data = new Map();
    this.pts = null; this.yaw = 0.7; this.pitch = -0.28; this.bz = 1; this.zx = 0; this.zy = 0;
    this.trail = new Map(); this.ctxPulse = new Map(); this.born = new Map(); this.agentCol = new Map(); this.agentTitle = new Map(); this.aim = null; this.pendingAim = null; this.lastDrag = 0; this.p3 = new Map(); this.ringCache = null;
    // The second card shows one thing: the chosen note (this.node), or Health (this.healthOpen; mock-up 10).
    this.node = null; this.hover = null; this.docs = new Map(); this.healthOpen = false;
    // One search for the whole panel: it lights matching dots and filters Health.
    this.health = new Map(); // project id -> { issues } | { error }
    this.query = ""; this.search = InputState.new({ placeholder: "Search memory" });
    this.search.on("change", (_e, cx) => { this.query = this.search.value(); cx.notify(); });
    this.drag = null; this.gsize = null;
    this.loading = false; this.error = null; this.token = 0; this.wasHidden = true; this.shown = true;
    // Live brain: nodes that fired (read / written), links just made, and a short feed of both.
    this.act = new Map(); this.newLinks = new Map(); this.feed = []; this.pulseSince = null; this.pulsing = false;
    // LIVE: "waiting" until pulse answers, then "ok" or "off" with the helper's reason (pulse's live field).
    this.live = { state: "waiting", reason: "" };
    // The settings menu (G); the brain's colours (palette.js), set by every render; the panel's own width.
    // this.pal: the canvas's palette (the Colours choice); this.palUi: Herdr's own, for everything around it.
    this.settingsOpen = false; this.pal = palette("dark"); this.palUi = this.pal; this.paneW = null;
    const hidden = () => this.panelHidden();
    cx.timer.every(33, (cx) => {
      this.cutCheck();
      const tk0 = hiNow();
      this.animTick(cx);
      const tk = hiNow() - tk0, pf = this.perfStats();
      pf.tickMax = Math.max(pf.tickMax ?? 0, tk); if (tk > 25) pf.tickSlow = (pf.tickSlow ?? 0) + 1;
    });
    // Off screen (another tab, a minimised window, a hidden layout node) the panel asks the helper nothing; back
    // on screen, LIVE looks back 15 s again, not over the whole time away.
    // A space with no notes yet looks for them again.
    cx.timer.every(60000, (cx) => { if (hidden() || !this.shown) return; if (this.home && !this.agentId) this.loadAgents(cx, true); else this.loadAgent(cx, this.agentId, false); });
    cx.timer.every(2000, (cx) => {
      if (!this.shown) { this.pulseSince = null; return; }
      if (hidden() || this.pulsing || !this.agentId || !this.data.get(this.agentId)?.sim) return;
      const id = this.agentId; this.pulsing = true; this.pulseStart = Date.now();
      cx.spawn(async (cx) => {
        try {
          const r = JSON.parse(await memview(["pulse", id, String(this.pulseSince ?? Date.now() / 1000 - 15)]));
          this.pulseSince = r.now; this.live = liveState(r);
          for (const [k, v] of Object.entries(r.titles ?? {})) this.agentTitle.set(k, v);
          if (id !== this.agentId) return;
          const at = Date.now(); let wrote = false;
          for (const e of r.events) {
            // The session (agent id) is kept, not its colour or title: both are worked out when drawn, so the
            // colours follow the theme and "Hide session titles" applies to rows already shown.
            const agent = e.agent || null;
            if (agent) this.colorFor(agent);
            // A prompt: the index is in that session's context. A soft halo only: no ring, no LIVE row.
            if (e.op === "context") { this.ctxPulse.set(e.path, { t: at, agent }); continue; }
            if (e.op === "write") wrote = true;
            // The file time of a write a session's tool call already showed (helper: mark_echoes): the project
            // is read again, now that the file has changed, but no second row and no second light.
            if (e.echo) continue;
            this.act.set(e.path, { t: at, op: e.op, agent });
            if (agent) this.trail.set(e.path, { t: at, agent });
            this.aimAt(e.path);
            this.feed = addFeedRow(this.feed, { at, text: e.op === "read" ? "read" : "wrote", path: e.path, agent });
          }
          this.feed = this.feed.slice(0, 12);
          // A written file may have new [[links]]: reload so the brain shows them.
          if (wrote) await this.fetchAgent(id);
          cx.notify();
        } catch (e) { this.live = { state: "off", reason: String(e?.message ?? e).split("\n")[0].slice(0, 120) }; } finally { this.pulsing = false; this.pulseEnd = Date.now(); }
      });
    });
    cx.timer.every(500, (cx) => {
      // The space it was opened in, known before it is drawn when its props say it.
      if (!this.home && !panelNode()) this.home = homeOf(panes(), MOD_DIR, blockProps(), null);
      // The animation runs only while the panel is on screen; coming back, one redraw catches up, and notes read
      // more than a minute ago are read again.
      const shown = this.forceShown || this.shownNow(), back = shown && !this.shown; this.shown = shown;
      if (back) cx.notify();
      // The projects are read once the panel is on screen and its space is known (or it is drawn without one):
      // never another project's memory first.
      if (hidden()) this.wasHidden = true;
      else if (shown && (this.home || this.drawn || panelNode()) && (this.wasHidden || (this.home && !this.homed))) { this.wasHidden = false; this.loadAgents(cx); }
      else if (back && this.fetchedAt && Date.now() - this.fetchedAt > 60000) this.loadAgent(cx, this.agentId, false);
      if (shown) this.followSpace(cx);
      // Health results arrive in the background; redraw once when a new one lands.
      if (this.healthAt && this.healthAt !== this.healthSeen) { this.healthSeen = this.healthAt; cx.notify(); }
    });
    // Commands for keys.json and scripted checks: ai-brain.<command>. The measuring and test ones run only in
    // development mode (devMode, panel-logic.js isDevCommand); without it they are ignored.
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (isDevCommand(c) && !(await devMode())) continue;
        const i = this.agents.findIndex((a) => a.id === this.agentId), n = this.agents.length;
        const d = this.current();
        if ((c === "next-agent" || c === "prev-agent") && n) this.pick(this.agents[(i + (c === "next-agent" ? 1 : n - 1)) % n].id, cx);
        else if (c.startsWith("grow:")) { const me = memoryPane(this.home?.tab); if (me) run("pane.resize", { pane: me.pane, direction: "left", px: Number(c.slice(5)) }); }
        else if (c === "legend") setShared("aiBrain.legend.v1", shared("aiBrain.legend.v1") === false);
        else if (c === "test-error") this.testError = true;
        else if (c === "test-context") this.ctxPulse.set("MEMORY.md", { t: Date.now(), agent: null });
        // Settings (G): open the menu, or change one setting, as the menu does.
        else if (c === "settings") this.settingsOpen = !this.settingsOpen;
        else if (c === "reduce-motion") writeSetting(setShared, "reduceMotion", !this.prefs().reduceMotion);
        else if (c === "hide-titles") writeSetting(setShared, "hideTitles", !this.prefs().hideTitles);
        else if (c.startsWith("colours:")) writeSetting(setShared, "colours", c.slice(8));
        else if (c === "settings-reset") resetSettings(setShared);
        // Shows one of the states (empty, loading, python, error, live-off) without breaking anything; test-state:off ends it.
        else if (c.startsWith("test-state:")) this.testState = c.slice(11) === "off" ? null : c.slice(11);
        else if (c === "debug") this.debug = !this.debug;
        // Quality: "quality" switches light / full, "quality:light" and "quality:full" choose; saved in aiBrain.quality.v1.
        else if (c === "quality" || c.startsWith("quality:")) setShared(QUALITY, (c === "quality" ? !this.light() : c.slice(8) === "light") ? "light" : "full");
        // Measuring (see render): perf-dump writes the render figures to aiBrain.perf.v1; test-slow:<ms> makes
        // the next render that long; gc-probe and bench time the engine's pauses and the host calls.
        else if (c === "perf-dump") this.perfDump(this.probe());
        else if (c === "perf-reset") { this.perf = null; this.perfDump(); }
        else if (c === "perf-clear") setShared("aiBrain.perf.v1", null);
        else if (c.startsWith("test-slow:")) this.testSlow = Number(c.slice(10)) || 0;
        else if (c === "force-shown") this.forceShown = !this.forceShown; // measuring a copy in a tab not on screen
        else if (c === "bench") this.perfDump(this.probe(true));
        else if (c === "gc-probe") {
          // Allocate in 20 ms slices and note the longest stall between two steps: the engine's collection pauses.
          const gaps = [];
          for (let round = 0; round < 10; round++) {
            let junk = [], prev = hiNow(), worst = 0; const end = prev + 20;
            while (prev < end) { for (let i = 0; i < 200; i++) junk.push({ a: [i, i + 1], b: String(i) }); if (junk.length > 20000) junk = []; const t1 = hiNow(); worst = Math.max(worst, t1 - prev); prev = t1; }
            gaps.push(Math.round(worst * 10) / 10); junk = null;
            await cx.sleep(60);
          }
          this.perfDump({ ...this.probe(), gcGaps: gaps });
        }
        else if (c === "hit-top" && d) {
          // The click path without a mouse: find the best-connected neuron at its drawn position, then open it.
          const a = [...d.sim.nodes].sort((p, q) => (d.sim.degree.get(q) ?? 0) - (d.sim.degree.get(p) ?? 0))[0], p = this.pts?.get(a), n = p ? this.hit(d.sim, p.x, p.y) : null;
          this.hover = n?.path ?? null; if (n) this.selectNode(cx, n.path);
        }
        else if (c === "back") { this.node = null; this.hover = null; } // the same as clear: closes the open note
        else if (c === "health") { this.healthOpen = !this.healthOpen; if (this.healthOpen) this.node = null; }
        else if (c.startsWith("width:")) { const node = panelNode(); if (node) run("layout.resize", { id: node.id, px: Number(c.slice(6)) }); }
        else if (c === "select-node" && d) this.selectNode(cx, [...d.sim.nodes].sort((a, b) => (d.sim.degree.get(b) ?? 0) - (d.sim.degree.get(a) ?? 0))[0]?.path ?? null);
        else if (c === "hover-node" && d) this.hover = [...d.sim.nodes].sort((a, b) => (d.sim.degree.get(b) ?? 0) - (d.sim.degree.get(a) ?? 0))[0]?.path ?? null;
        else if (c === "clear") { this.node = null; this.hover = null; }
        else if (c === "zoom-in" || c === "zoom-out") { const f = c === "zoom-in" ? 1.25 : 0.8; this.bz = Math.max(0.4, Math.min(4, this.bz * f)); }
        else if (c === "fit") { this.bz = 1; this.zx = 0; this.zy = 0; }
        else if (c === "picker") this.picking = !this.picking;
        else if (c.startsWith("search:")) { this.search.set_value(c.slice(7)); this.query = c.slice(7); }
        else if (c === "search-clear") { this.search.set_value(""); this.query = ""; }
        else if (c.startsWith("health-open:") && d) {
          const want = c.slice(12), hl = this.health.get(this.agentId);
          const i = (hl?.issues ?? []).filter((x) => x.path && d.sim.at.has(x.path)).find((x) => x.kind === want || x.path === want);
          if (i) this.selectNode(cx, i.path);
        }
        else if (c.startsWith("agent:")) { const a = this.agents.find((x) => x.name === c.slice(6)); if (a) this.pick(a.id, cx); }
        else if (c === "refresh") this.loadAgents(cx);
        cx.notify();
      }
    });
  }

  // One animation step, only while the panel is on screen (this.shown): the brain turns all the time, and the
  // hologram is rebuilt (half of it per tick; light quality: all of it, every other tick). While the computer is
  // busy, full quality draws every other tick too: the same drawing, turning as fast (mock-up 11 A).
  animTick(cx) {
    const d = this.current();
    if (!d?.sim || !this.shown || this.picking) return;
    const busy = d.sim.alpha > ALPHA_MIN, light = this.light();
    const still = this.prefs().reduceMotion; // reduce motion (G): read once per tick
    this.frame = (this.frame ?? 0) + 1;
    // Asked to redraw a second ago and not drawn since: this copy is not on screen (a tab not shown). Only a
    // cheap redraw request twice a second, to notice when it is drawn again.
    if (this.waitDraw && Date.now() - this.waitDraw > 1000) { if (this.frame % 15 === 0) cx.notify(); return; }
    const halved = light || this.slowed();
    if (halved && this.frame % 2) return;
    const k = halved ? 2 : 1;
    if (this.drag?.moved) this.lastDrag = Date.now();
    else if (still) { /* reduce motion (G): no turning by itself nor toward a note; only a drag turns the brain */ }
    else if (this.aim && Date.now() < this.aim.until) { const df = Math.atan2(Math.sin(this.aim.yaw - this.yaw), Math.cos(this.aim.yaw - this.yaw)); this.yaw += df * (k === 1 ? 0.07 : 1 - Math.pow(0.93, k)); }
    else this.yaw += 0.007 * k;
    // Half of the hologram per tick, alternating, so no single tick runs long; the timer itself is measured for the debug line.
    const t0 = hiNow();
    try {
      if (this.holoLight !== light) { this.holo = null; this.holoParts = null; this.holoLight = light; }
      if (light) this.holoParts = [this.holoFrame(), []];
      else if (!this.holoParts) { this.holoParts = [this.holoFrame(0), this.holoFrame(1)]; this.holoHalf = 1; }
      else { const half = (this.holoHalf = 1 - (this.holoHalf ?? 0)); this.holoParts[half] = this.holoFrame(half); }
      this.holoPaths = [...this.holoParts[0], ...this.holoParts[1]];
    }
    catch (e) { noteBad("holoFrame", e?.message ?? e); }
    const dt = hiNow() - t0; this.tickMs = (this.tickMs ?? dt) * 0.9 + dt * 0.1; this.tickMax = Math.max((this.tickMax ?? 0) * 0.995, dt);
    // reduce motion (G): no drift; a layout that still has energy settles faster, then the dots stay put.
    step(d.sim, still ? (busy ? 4 : 0) : busy ? 2 : 1, !still);
    this.redraw(cx);
  }
  redraw(cx) { this.waitDraw ??= Date.now(); cx.notify(); }

  // Quality (shared key aiBrain.quality.v1, command ai-brain.quality): "light" draws a lighter hologram at half
  // the frame rate; anything else is the full one.
  light() { return shared(QUALITY) === "light"; }
  // Full quality slowed down for now, because the computer is busy (panel-logic.js PACE). Light never is: it
  // already draws at half the frame rate.
  slowed() { return paceSlow((this.pace ??= newPace()), Date.now()) && !this.light(); }

  // Is the panel on screen? The window is shown and in front, and a pane of this mod sits in the tab on screen
  // (not behind another zoomed pane). Read by the 500 ms timer; the animation only reads the result.
  shownNow() {
    let blocks = 0;
    const walk = (n) => { if (n?.content?.mod === MOD_DIR && n.content.props?.role !== "toggle") blocks++; for (const c of n?.children ?? []) walk(c); };
    walk(layout());
    return panelShown(herdrWindow?.(), this.panelHidden(), panes(), MOD_DIR, focused()?.tab, blocks, this.home?.tab);
  }

  // Paths whose name, path or description contain every word of the search, or null without one.
  matches(d) {
    const q = this.query.trim().toLowerCase();
    if (!q || !d) return null;
    const key = `${this.agentId}\u0000${q}\u0000${d.tree.files.length}`;
    if (this.matchKey === key) return this.matchSet;
    const words = q.split(/\s+/);
    const set = new Set();
    for (const f of d.tree.files) {
      const hay = `${f.path} ${f.description ?? ""}`.toLowerCase();
      if (words.every((w) => hay.includes(w))) set.add(f.path);
    }
    this.matchKey = key; this.matchSet = set;
    return set;
  }

  current() { const d = this.data.get(this.agentId); return d && !d.error ? d : null; }
  panelHidden() { return Boolean(panelNode()?.hidden); }

  // The settings of the menu (G), saved with setShared for this computer: reduceMotion, quality, colours, hideTitles.
  // Read from Herdr once per render (fresh); the timers and the drawing use that copy. setShared redraws every mod.
  prefs(fresh) { if (fresh || !this.prefsNow) this.prefsNow = readSettings(shared); return this.prefsNow; }

  // The animation's clock, in ms (G). With Reduce motion it stops, and starts again where it stopped, so the
  // hologram's spin and the centre's pulse hold still and nothing jumps when the setting is turned off.
  clock() {
    const now = Date.now();
    if (this.prefs().reduceMotion) { this.frozeAt ??= now; return this.frozeAt - (this.lostMs ?? 0); }
    if (this.frozeAt != null) { this.lostMs = (this.lostMs ?? 0) + now - this.frozeAt; this.frozeAt = null; }
    return now - (this.lostMs ?? 0);
  }

  // The hologram's lines for this moment, as built paths: spin, tilt, precession and the view are one matrix per
  // group; three depth bins of a few paths each. Called by the animation timer, so render only shows them.
  holoFrame(part = -1) {
    const g0 = this.gsize ?? { width: 600, height: 600 };
    const SC = Math.min(g0.width * 0.36, g0.height * 0.47) * this.bz, CX = g0.width / 2 + 40 + this.zx, CY = g0.height * 0.52 + this.zy, F = 3.4;
    const cyw = Math.cos(this.yaw), syw = Math.sin(this.yaw), cpt = Math.cos(this.pitch), spt = Math.sin(this.pitch);
    const T = this.clock() / 1000; // reduce motion (G): the frozen clock stops the spin and the precession
    if (!this.holo) { this.holo = buildHolo(this.light()); this.holoPts = this.holo.reduce((n, g) => n + g.lines.reduce((m, l) => m + l.length / 3, 0), 0); }
    // Three depth bins (back, middle, front), each with thin lines, ribbons and a faint wide glow under the ribbons.
    const B = [0, 1, 2].map(() => ({ line: PathBuilder.stroke(1.0), hot: PathBuilder.stroke(1.0), rib: PathBuilder.stroke(1.2), glow: PathBuilder.stroke(3.2), n: [0, 0, 0, 0] }));
    const mul = (A, Q) => [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => A[r * 3] * Q[c] + A[r * 3 + 1] * Q[3 + c] + A[r * 3 + 2] * Q[6 + c]));
    const VIEW = mul([1, 0, 0, 0, cpt, -spt, 0, spt, cpt], [cyw, 0, syw, 0, 1, 0, -syw, 0, cyw]);
    const out = [];
    for (const [gi, g] of this.holo.entries()) {
      if (part >= 0 && gi % 2 !== part) continue;
      const a = g.spin * T, ca = Math.cos(a), sa = Math.sin(a), p = g.prec * T, cp = Math.cos(p), sp = Math.sin(p);
      const R = mul(mul(VIEW, [cp, 0, sp, 0, 1, 0, -sp, 0, cp]), mul(g.tilt, [ca, -sa, 0, sa, ca, 0, 0, 0, 1]));
      for (const line of g.lines) {
        const pts = (line.scr ??= Array.from({ length: line.length / 3 }, () => [0, 0])); let zs = 0;
        for (let i = 0, j = 0; i < line.length; i += 3, j++) {
          const lx = line[i], ly = line[i + 1], lz = line[i + 2];
          const zb = R[6] * lx + R[7] * ly + R[8] * lz, sc = (F / (F - zb)) * SC, q = pts[j];
          q[0] = CX + (R[0] * lx + R[1] * ly + R[2] * lz) * sc; q[1] = CY + (R[3] * lx + R[4] * ly + R[5] * lz) * sc; zs += zb;
        }
        if (!pts.every((q) => Number.isFinite(q[0]) && Number.isFinite(q[1]))) { noteBad("holo point", JSON.stringify(pts[0])); continue; }
        out.push(g, pts, zs / pts.length);
      }
    }
    for (let i = 0; i < out.length; i += 3) {
      const g = out[i], pts = out[i + 1], zm = out[i + 2], bin = zm > 0.2 ? 2 : zm > -0.25 ? 1 : 0, b = B[bin];
      if (g.rib) { b.rib = b.rib.add_polygon(pts, false); b.n[1]++;  }
      else if (g.hot) { b.hot = b.hot.add_polygon(pts, false); b.n[3]++; }
      else { b.line = b.line.add_polygon(pts, false); b.n[0]++; }
    }
    const res = [], paintSpec = (pb, color) => ({ path: pb.build(), color });
    const HP = this.pal.holo, COLS = HP.cols; // colours (G): dark or light palette (palette.js)
    B.forEach((b, i) => {
      const [c, a] = COLS[i];
      if (b.n[2]) res.push(paintSpec(b.glow, alpha(HP.glow, 0.07 * i)));
      if (b.n[0]) res.push(paintSpec(b.line, alpha(c, a)));
      if (b.n[1]) res.push(paintSpec(b.rib, alpha(c, Math.min(1, a * 1.15))));
      if (b.n[3]) res.push(paintSpec(b.hot, alpha(i === 2 ? HP.hot : c, Math.min(1, a * 1.25))));
    });
    return res;
  }

  // One colour per reading session (agent), in order of arrival: agentCol keeps each session's place, the colour
  // comes from the palette when drawn (G). The camera turns to a neuron that just fired.
  colorFor(id) { if (!this.agentCol.has(id)) this.agentCol.set(id, this.agentCol.size); return this.pal.agents[this.agentCol.get(id) % this.pal.agents.length]; }
  aimAt(path) {
    const p = this.p3.get(path);
    if (Date.now() - this.lastDrag < 8000 || this.prefs().reduceMotion) return; // reduce motion (G): no turn toward a note
    if (!p) { this.pendingAim = path; return; }
    this.aim = { yaw: Math.atan2(-p[0], p[2]), until: Date.now() + 6000 };
  }

  // The folder this copy's space works in, "/" only; null when it can't tell (panel-logic.js).
  folderNow() { return this.home ? spaceFolder(panes(), this.home.tab, spaces().find((s) => s.id === this.home.space)) : null; }

  // The space's own project follows its first terminal: a folder that changed, and has stayed for 2 s, is looked up
  // again. A pane moved to another tab finds its place again when drawn.
  followSpace(cx) {
    if (!this.home || !this.homed || this.loading) return;
    if (!panes().some((p) => p.mod === MOD_DIR && p.tab === this.home.tab)) { this.home = null; this.homed = false; cx.notify(); return; }
    const f = this.folderNow();
    if (f === this.folder) { this.folderNext = null; return; }
    if (this.folderNext?.f !== f) { this.folderNext = { f, at: Date.now() }; return; }
    if (Date.now() - this.folderNext.at >= 2000) { this.folderNext = null; this.loadAgents(cx, true); }
  }

  // quiet: what is on screen stays while it loads, an error included.
  loadAgents(cx, quiet = false) {
    const token = ++this.token;
    // Noted before any call that can fail: a failed look-up isn't tried again until the folder changes.
    const folder = this.folderNow(); this.homed = Boolean(this.home); this.folder = folder; this.folderNext = null;
    if (!quiet) { this.loading = true; this.error = null; cx.notify(); }
    cx.spawn(async (cx) => {
      try {
        const list = JSON.parse(await memview(["agents"]));
        if (token !== this.token) return;
        const PINNED = pinnedNames(), pin = (a) => { const i = PINNED.indexOf(a.name); return i < 0 ? PINNED.length : i; };
        this.agents = list.filter((a) => a.name !== a.id).sort((a, b) => pin(a) - pin(b) || a.name.localeCompare(b.name) || a.kind.localeCompare(b.kind));
        const ids = this.agents.map((a) => a.id);
        let id;
        if (this.home) {
          const own = folder ? JSON.parse(await memview(["where", folder])) : null;
          if (token !== this.token) return;
          this.own = own;
          id = projectFor({ choice: shared(SPACES)?.[this.home.space], own, last: shared(PICKED), ids });
        } else id = projectFor({ last: this.agentId ?? shared(PICKED), ids });
        if (id !== this.agentId) this.switchTo(id);
        this.loading = false; this.listed = true; this.error = null; cx.notify();
        this.loadAgent(cx, this.agentId, true);
        // Warm the pinned projects (with none pinned, the first three) so switching to them is instant. A space's
        // panel stays on its own project: nothing to warm.
        if (this.home) return;
        cx.spawn(async (cx) => {
          for (const a of this.agents.filter((x) => pinnedNames().includes(x.name) && !this.data.has(x.id)).concat(pinnedNames().length ? [] : this.agents.slice(0, 3))) await this.fetchAgent(a.id);
          cx.notify();
        });
      } catch (e) {
        if (token !== this.token) return;
        this.loading = false; this.error = String(e.message ?? e); cx.notify();
      }
    });
  }

  async fetchAgent(id) {
    try {
      const d = JSON.parse(await memview(["overview", id]));
      memview(["health", id]).then((out) => { this.health.set(id, JSON.parse(out)); this.healthAt = Date.now(); })
        .catch((e) => { this.health.set(id, { error: String(e.message ?? e) }); this.healthAt = Date.now(); });
      // Keep a settled layout across refreshes: same files keep their places, only new ones move in.
      const old = this.data.get(id)?.sim;
      d.sim = createSim(d.graph);
      if (old) {
        // Only where the dot's box hasn't moved; otherwise it starts fresh inside its new box.
        for (const a of d.sim.nodes) { const o = old.at.get(a.path); if (o && o.box.x === a.box.x && o.box.y === a.box.y && o.box.w === a.box.w) { a.x = o.x; a.y = o.y; } }
        d.sim.alpha = d.sim.nodes.every((a) => old.at.has(a.path)) ? Math.min(old.alpha, 0.1) : 0.3;
        collide(d.sim);
      }
      if (old) {
        const key = (l) => [l.s.path, l.t.path].sort().join("|"), had = new Set(old.links.map(key));
        for (const a of d.sim.nodes) if (!old.at.has(a.path)) { this.born.set(a.path, Date.now()); this.feed.unshift({ at: Date.now(), text: "new note", path: a.path }); this.aimAt(a.path); }
        for (const l of d.sim.links) if (!had.has(key(l))) { this.newLinks.set(key(l), Date.now()); this.feed.unshift({ at: Date.now(), text: "new link", path: key(l).replace("|", "  ↔  ") }); }
        this.feed = this.feed.slice(0, 12);
      }
      this.data.set(id, d); this.fetchedAt = Date.now();
    } catch (e) {
      if (!this.data.get(id) || this.data.get(id).error) this.data.set(id, { error: String(e.message ?? e) });
    }
  }

  loadAgent(cx, id, showLoading) {
    if (!id) return;
    if (showLoading && !this.data.has(id)) { this.loading = true; cx.notify(); }
    cx.spawn(async (cx) => {
      await this.fetchAgent(id);
      if (this.agentId !== id) return;
      this.loading = false; cx.notify();
    });
  }

  // A project chosen by hand. In a space's panel the choice holds for that space; its own project (THIS SPACE in the
  // picker) goes back to following it.
  pick(id, cx) {
    this.picking = false;
    const own = this.home && this.own?.id === id ? this.own : null, to = own && !own.has ? null : id;
    if (this.home) setShared(SPACES, withChoice(shared(SPACES), this.home.space, own ? null : id)); else setShared(PICKED, id);
    if (to !== this.agentId) { this.switchTo(to); this.loading = false; this.loadAgent(cx, to, true); }
    cx.notify();
  }
  switchTo(id) {
    this.agentId = id;
    this.node = null; this.hover = null; this.healthOpen = false; this.drag = null;
    // LIVE starts again with the new project (looking back 15 s): the old one's rows, lights and rings named
    // notes of another memory.
    this.feed = []; this.act.clear(); this.trail.clear(); this.ctxPulse.clear(); this.born.clear(); this.newLinks.clear(); this.pulseSince = null;
  }

  // Herdr stops a render that runs past about 50 ms with "interrupted", an error no catch sees. A render
  // that began and never finished is found here (next render or animation tick) and counted, with the
  // section it had reached; the record goes to the shared key aiBrain.perf.v1, at most every 10 s.
  cutCheck() {
    const r = this.inRender; if (!r) return;
    this.inRender = null; frame.cfg = null; frame.s = null;
    const pf = this.perfStats(), slowed = this.slowed();
    paceCut(this.pace, Date.now());
    pf.cut++; pf.cuts = [{ at: new Date().toISOString(), slowed, stage: r.stage, parts: r.parts, nodes: r.nodes, nodeOpen: r.nodeOpen, sinceFetch: r.sinceFetch, sinceSize: r.sinceSize, sincePulseStart: r.sincePulseStart, sincePulseEnd: r.sincePulseEnd }, ...pf.cuts].slice(0, 10);
    if (Date.now() - (this.perfSaved ?? 0) > 10000) { this.perfSaved = Date.now(); this.perfDump(); }
  }
  // Marks the section a render has reached, and how long each took (kept for the slow ones).
  stage(name) { const r = this.inRender; if (!r) return; const t = hiNow(); (r.parts ??= {})[r.stage] = Math.round((t - (r.last ?? r.t0)) * 10) / 10; r.stage = name; r.last = t; }
  perfStats() { return (this.perf ??= newPerf(new Date().toISOString())); }
  // What the pause logic sees (is the panel shown?) and, with bench, what the host calls cost.
  probe(bench) {
    const mine = panes().filter((p) => p.mod === MOD_DIR);
    const out = { layoutPanel: Boolean(panelNode()), layoutHidden: Boolean(panelNode()?.hidden), props: Object.keys(blockProps() ?? {}),
      mine: mine.map((p) => ({ pane: p.pane, tab: p.tab, focused: p.focused, zoomed: p.zoomed })), focusedTab: focused()?.tab ?? null, home: this.home, own: this.own, agent: this.agentId, width: this.paneW, win: herdrWindow?.() ?? null, gsize: this.gsize, nodes: this.current()?.sim?.nodes.length ?? 0, links: this.current()?.sim?.links.length ?? 0, holoPts: this.holoPts ?? 0, light: this.light(), graphMs: this.fr?.ms, graphParts: this.fr?.p, tickMs: this.tickMs };
    if (bench) {
      const time = (name, fn) => { let worst = 0; const t0 = hiNow(); for (let i = 0; i < 50; i++) { const a = hiNow(); fn(); worst = Math.max(worst, hiNow() - a); } out["us_" + name] = { avg: Math.round(((hiNow() - t0) / 50) * 1000), max: Math.round(worst * 1000) }; };
      time("layout", () => layout()); time("settings", () => settings()); time("theme", () => theme()); time("panes", () => panes()); time("focused", () => focused());
      time("shared", () => shared(QUALITY)); time("window", () => herdrWindow?.()); time("props", () => blockProps()); time("div10", () => div().absolute().left(1).top(2).w(3).h(4).rounded_full().bg("#ffffff").opacity(0.5).border_1().border_color("#ffffff"));
      time("path20", () => { let pb = PathBuilder.stroke(1); for (let i = 0; i < 10; i++) pb = pb.move_to(i, i).line_to(i + 5, i + 5); pb.build(); });
    }
    return out;
  }
  perfDump(extra) { try { setShared("aiBrain.perf.v1", { ...this.perfStats(), ...extra, mod: MOD_DIR, saved: new Date().toISOString() }); } catch {} }

  // An error while drawing is recorded (shared key aiBrain.lastError.v1), then shown as usual.
  render(cx) {
    // The tab-bar button has no panel state: drawn as it always was, nothing measured.
    if (this.role === "toggle") { try { return this.renderView(cx); } catch (e) { this.noteError(e); throw e; } }
    this.cutCheck(); this.waitDraw = null;
    // Drawn, so the tab on screen is this copy's (unless it was opened knowing its own).
    if (!this.home && !panelNode()) this.home = homeOf(panes(), MOD_DIR, blockProps(), focused());
    this.drawn = true;
    const pf = this.perfStats(), t0 = hiNow(), now = Date.now();
    frame.cfg = settings(); frame.s = null;
    this.inRender = { t0, stage: "start", nodes: this.current()?.sim?.nodes.length ?? 0, nodeOpen: Boolean(this.node), sinceFetch: now - (this.fetchedAt ?? 0), sinceSize: now - (this.sizedAt ?? 0),
      // The helper (a WSL process every 2 s for LIVE) is a suspect for the rare slow renders: how long since it last started and ended.
      sincePulseStart: now - (this.pulseStart ?? 0), sincePulseEnd: now - (this.pulseEnd ?? 0) };
    try {
      if (this.testError) { this.testError = false; throw new Error("test error (on purpose)"); }
      if (this.testSlow) { const w = this.testSlow; this.testSlow = 0; while (hiNow() - t0 < w); }
      const el = this.renderView(cx), dt = hiNow() - t0;
      // Render length: the mean, the recent average, the worst, how many passed 10 / 20 / 40 ms (panel-logic.js),
      // and the last slow ones.
      addRender(pf, dt); paceRender((this.pace ??= newPace()), dt, Date.now());
      if (dt > 20) { this.stage("end"); const r = this.inRender; pf.slow = [{ ms: Math.round(dt), at: new Date().toISOString(), parts: r?.parts, nodeOpen: Boolean(this.node), sincePulseStart: r?.sincePulseStart, sincePulseEnd: r?.sincePulseEnd, sinceFetch: r?.sinceFetch }, ...pf.slow].slice(0, 10); }
      this.inRender = null;
      return el;
    }
    catch (e) { this.inRender = null; this.noteError(e); throw e; }
    finally { frame.cfg = null; frame.s = null; }
  }
  noteError(e) {
    const msg = String(e?.message ?? e), stack = String(e?.stack ?? "").split("\n").slice(0, 8).join(" | ");
    const prev = shared("aiBrain.lastError.v1"); setShared("aiBrain.lastError.v1", { msg, stack, at: new Date().toISOString(), count: (prev?.msg === msg ? prev.count ?? 1 : 0) + 1 });
  }

  renderView(cx) {
    if (this.role === "toggle") return toggle(blockProps()?.side);
    const t = theme(), agent = this.agents.find((a) => a.id === this.agentId), wide = sideBySide(this.paneW, panelWidth());
    // Settings and colours (G): the brain's palette follows Herdr's theme, or the Colours choice.
    const prefs = this.prefs(true), pals = palettes(prefs.colours, t);
    this.pal = pals.canvas; this.palUi = pals.around; this.ownCanvas = pals.own;
    // The agent picker is a dropdown over the panel, so the view under it stays put.
    this.stage("header");
    const root = v_flex().relative().size_full().min_h(0).bg(t.canvas ?? t.background).text_size(S().body).text_color(t.foreground)
      // The panel's own width (G): panelWidth() knows only the layout block, not a pane opened by pane.split.
      .on_size_change((size, cx) => { const w = size.width / appZoom(); if (Math.abs(w - (this.paneW ?? 0)) > 1) { this.paneW = w; cx.notify(); } })
      .child(this.header(t, agent, wide, prefs));
    this.stage("content");
    // An error while drawing is recorded (shared key aiBrain.lastError.v1) so it can be found and fixed.
    let body;
    try { body = this.content(t, agent, wide); }
    catch (e) {
      const msg = String(e?.message ?? e), stack = String(e?.stack ?? "").split("\n").slice(0, 8).join(" | ");
      const prev = shared("aiBrain.lastError.v1"); setShared("aiBrain.lastError.v1", { msg, stack, at: new Date().toISOString(), count: (prev?.msg === msg ? prev.count ?? 1 : 0) + 1 });
      throw e;
    }
    this.stage("menu");
    const menu = this.settingsOpen ? settingsMenu(t, ui, prefs, {
      slowed: this.slowed(),
      onChange: (name, value, cx) => { writeSetting(setShared, name, value); cx.notify(); },
      onReset: (cx) => { resetSettings(setShared); cx.notify(); },
      onClose: (cx) => { this.settingsOpen = false; this.settingsClosedAt = Date.now(); cx.notify(); },
    }) : null;
    return root.child(body).children(this.picking ? [this.agentMenu(t)] : []).children([menu].filter(Boolean));
  }

  content(t, agent, wide) {
    const d = this.data.get(this.agentId);
    // Empty, loading and error states (G, mock-up 02) in place of the view.
    const state = this.stateNow(d);
    if (state) return card(t).flex_1().mx(8).mb(8).child(this.stateView(t, state));
    const left = this.graphView(t, d, wide);
    // The second card (mock-up 10): Health, opened by the header's button, or the note chosen in the brain or in
    // Health; beside the brain, or under it (mock-up 09b).
    const second = this.healthOpen ? this.healthView(t, d) : this.node && d.sim.at.has(this.node) ? this.nodePane(t, d) : null;
    if (wide) return h_flex().flex_1().min_h(0).px(8).pb(8).gap(8)
      .child(card(t).flex_1().h_full().child(left))
      .children(second ? [card(t).flex_1().h_full().child(second)] : []);
    // Narrow: the brain on top and the second card below, so a pick above shows its result right underneath.
    return v_flex().flex_1().min_h(0).px(8).pb(8).gap(8)
      // 40 / 60 while the second card is open: it needs the height more than the brain.
      .child(card(t).flex_basis(0).flex_grow(second ? 2 : 1).min_h(0).w_full().child(left))
      .children(second ? [card(t).flex_basis(0).flex_grow(3).min_h(0).w_full().child(second)] : []);
  }

  header(t, agent, wide, prefs) {
    const iconButton = (id, name, onClick) => h_flex().id(id).size(26).flex_none().justify_center().items_center().rounded(6).cursor_pointer()
      .hover((s) => s.bg(t.hover)).on_mouse_down("left", stop).on_click(onClick).child(icon(name, 14, t.muted));
    // A space whose project has no notes yet shows its name all the same.
    const own = this.home && this.listed && !this.agentId ? this.own?.name : null;
    const name = agent?.name ?? own ?? (this.loading ? "Loading…" : "No project");
    const hl = this.health.get(this.agentId), worth = hl?.issues?.filter((i) => i.severity !== "low").length ?? 0;
    // Health's button (mock-up 10): a triangle and how many issues are not low; yellow when there are some.
    const ALERT = "#facc15", count = String(worth), healthW = 8 + 13 + 5 + textWidth(count, S().label) + 8;
    const healthButton = h_flex().id("lm-health").h(26).px(8).gap(5).flex_none().items_center().rounded(6).border_1().cursor_pointer()
      .border_color(worth ? alpha(ALERT, 0.6) : t.border).bg(this.healthOpen ? t.selected : alpha(t.foreground, 0)).hover((s) => s.bg(t.hover))
      .on_mouse_down("left", stop).on_click((_e, cx) => { this.healthOpen = !this.healthOpen; if (this.healthOpen) this.node = null; this.picking = false; this.settingsOpen = false; cx.notify(); })
      .child(icon("alert", 13, worth ? ALERT : t.muted)).child(div().text_size(S().label).text_color(worth ? t.foreground : t.muted).child(count));
    // A narrow panel (G, I: defect B): the machine's pill goes, the second row wraps, and in the first row the search
    // gets narrower first, then the agent's name (headerFit), which keeps at least about 7 characters.
    const narrow = (this.paneW ?? 960) < 640, host = "this machine";
    const chars = [...name], nameW = textWidth(name, S().body), minName = chars.length > 7 ? textWidth(chars.slice(0, 7).join("") + "…", S().body) : nameW;
    // The project picker: padding, gap and arrow (no "local" label: every project is on this computer).
    const chrome = 10 + 6 + 2 + 6 + 13;
    const fixed = 16 + 3 * 26 + healthW + (narrow ? 0 : textWidth(host, S().label) + 16) + 8 * (7 + (narrow ? 0 : 1));
    const fit = headerFit((this.paneW ?? 960) - 20, fixed, chrome, Math.min(220, nameW), minName);
    return v_flex().flex_none().px(10).pt(8).pb(8).gap(6)
      .child(h_flex().h(30).gap(8).items_center()
        .child(icon("mark", 16, t.foreground))
        .child(h_flex().id("lm-agent").h(28).flex_none().pl(10).pr(6).gap(6).items_center().rounded(7).border_1().border_color(t.border)
          .bg(this.picking ? t.selected : t.background).cursor_pointer().hover((s) => s.bg(t.hover))
          .on_mouse_down("left", stop).on_click((_e, cx) => {
            if (!this.picking && Date.now() - (this.menuClosedAt ?? 0) < 250) return; // the press that just closed it
            this.picking = !this.picking; this.settingsOpen = false; cx.notify();
          })
          .child(div().max_w(fit.name).truncate().font_medium().child(name))
          .child(icon(this.picking ? "chevron-down" : "chevron-right", 13, t.muted)))
        .children(narrow ? [] : [h_flex().h(20).px(8).flex_none().items_center().rounded(10).bg(t.selected).text_size(S().label).text_color(t.muted).child(host)])
        .child(div().flex_1())
        .child(this.searchBox(t, fit.search))
        .child(healthButton)
        // The settings menu (G, mock-up 04-06-07), between search and refresh; a dot when a setting isn't the default.
        .child(settingsButton(t, ui, { open: this.settingsOpen, dot: nonDefault(prefs).length > 0, onClick: (_e, cx) => {
          if (!this.settingsOpen && Date.now() - (this.settingsClosedAt ?? 0) < 250) return; // the press that just closed it
          this.settingsOpen = !this.settingsOpen; this.picking = false; cx.notify();
        } }))
        .child(iconButton("lm-refresh", "refresh", (_e, cx) => { this.data.delete(this.agentId); this.loadAgents(cx); }))
        .child(iconButton("lm-close", "close", () => { const m = memoryPane(this.home?.tab); if (m) run("pane.close", { pane: m.pane }); else { const node = panelNode(); if (node) run("layout.hide", { id: node.id }); } })))
      // The project's title: no tabs or switches under it any more (mock-up 10).
      .child(h_flex().h(30).items_center().border_b(1).border_color(t.border)
        .child(div().text_size(S().body).font_semibold().text_color(t.foreground).child(`${agent?.name ?? own ?? "Project"}'s memory`)));
  }

  searchBox(t, w = 260) {
    const m = this.matches(this.current());
    return h_flex().w(w).flex_shrink(1).min_w(Math.min(w, 72)).h(28).pl(9).pr(4).gap(6).items_center().rounded(7).border_1()
      .border_color(m ? alpha(HEAT, 0.6) : t.border).bg(t.background)
      .child(icon("search", 13, m ? HEAT : t.muted))
      .child(Input.new(this.search).flex_1().min_w(0).h_full().text_size(S().secondary).text_color(t.foreground))
      .children(m ? [
        div().flex_none().text_size(S().label).text_color(m.size ? t.muted : t.ansi1).child(`${m.size} file${m.size === 1 ? "" : "s"}`),
        h_flex().id("lm-search-clear").size(20).flex_none().justify_center().items_center().rounded_full().cursor_pointer().hover((s) => s.bg(t.hover))
          .on_mouse_down("left", stop).on_click((_e, cx) => { this.search.set_value(""); this.query = ""; cx.notify(); }).child(icon("close", 11, t.muted)),
      ] : []);
  }

  // Which state shows in place of the view (G): null when there is memory to draw. The agents list failing (no
  // Python, for one) or coming back empty used to leave "Reading memory…" up for good.
  stateNow(d) {
    const test = this.testState;
    if (test === "empty" || test === "loading") return { kind: test };
    if (test === "python") return { kind: "python", message: "ai-brain-helper needs Python 3.9 or newer: none found (test)." };
    if (test === "error") return { kind: "generic", message: "Traceback (most recent call last):\n  File \"memview\", line 1, in load\nPermissionError: test error\n(test)\nline 5\nline 6\nline 7" };
    // The list failed (the agent picked last time may still be set, with nothing read for it).
    if (this.error && (!this.agentId || !d)) return { kind: errorKind(this.error), message: this.error };
    if (!this.agentId) return this.listed && !this.loading ? { kind: "empty" } : { kind: "loading" };
    if (!d) return { kind: "loading" };
    if (d.error) return { kind: errorKind(d.error), message: d.error };
    if (!d.tree.files.some((f) => f.path.endsWith(".md"))) return { kind: "empty" };
    return null;
  }

  stateView(t, st) {
    // The states follow Herdr's theme, whatever the Colours choice (palUi).
    if (st.kind === "empty") return emptyState(t, this.palUi, ui);
    if (st.kind === "loading") return loadingState(t, this.palUi, ui, { reduceMotion: this.prefs().reduceMotion });
    return errorState(t, this.palUi, ui, {
      kind: st.kind, message: st.message, platform: PLATFORM, copied: Date.now() - (this.detailsCopiedAt ?? 0) < 2500,
      // Retry reads everything again. The helper looks for Python again at most once a minute (helper.js RETRY).
      onRetry: (_e, cx) => { this.testState = null; this.data.delete(this.agentId); this.loadAgents(cx); },
      onCopy: (_e, cx) => { cx.write_to_clipboard(st.message ?? ""); this.detailsCopiedAt = Date.now(); cx.notify(); },
    });
  }

  agentMenu(t) {
    const row = (a) => {
      const on = a.id === this.agentId || (a === this.own && !a.has && !this.agentId);
      return h_flex().id(`lm-a-${a.id}`).h(32).mx(8).px(10).gap(8).items_center().rounded(6).cursor_pointer()
        .bg(on ? t.selected : alpha(t.foreground, 0)).hover((s) => s.bg(t.hover)).on_mouse_down("left", stop)
        .on_click((_e, cx) => this.pick(a.id, cx))
        .child(div().flex_1().min_w(0).truncate().when(on, (el) => el.font_semibold()).child(a.name));
    };
    // In a space's panel its own project comes first (mock-up 12), and not again in the lists below.
    const own = this.home ? this.own : null, others = this.agents.filter((a) => a.id !== own?.id);
    const PINNED = pinnedNames(), pinned = others.filter((a) => PINNED.includes(a.name)), rest = others.filter((a) => !PINNED.includes(a.name));
    const label = (text) => div().px(18).pt(8).pb(4).text_size(S().label).font_semibold().text_color(t.muted).child(text);
    // A dropdown under the picker button: fixed width, capped height, scrolls inside. A press
    // anywhere else closes it.
    return v_flex().absolute().top(42).left(10).w(320).max_h(460).rounded(10).border_1().border_color(t.input ?? t.border)
      .bg(t.popover ?? t.chrome).shadow_lg().overflow_hidden()
      .on_mouse_down_out((_e, cx) => { this.picking = false; this.menuClosedAt = Date.now(); cx.notify(); })
      .child(div().id("lm-agents").max_h(458).overflow_y_scrollbar()
        .child(v_flex().py(6).children(own ? [label("THIS SPACE"), row(own)] : []).children(pinned.length ? [label("PINNED"), ...pinned.map(row)] : [])
          .children(rest.length ? [label(own || pinned.length ? "OTHER PROJECTS" : "PROJECTS"), ...rest.map(row)] : [])));
  }

  // ---- The brain ----
  // The dot under the pointer, as last drawn (this.pts: its place and radius).
  hit(sim, lx, ly) {
    let best = null, bestD = Infinity;
    for (const a of sim.nodes) {
      const pp = this.pts?.get(a); if (!pp) continue;
      const dx = pp.x - lx, dy = pp.y - ly, d = Math.sqrt(dx * dx + dy * dy);
      if (d <= Math.max(5, pp.r ?? a.r) + 3 && d < bestD) { best = a; bestD = d; }
    }
    return best;
  }

  graphView(t, d, wide) {
    // Colours (G): the palette of this render (dark or light, palette.js); still: Reduce motion is on.
    const pal = this.pal, still = this.prefs().reduceMotion;
    const sim = d.sim, T0 = hiNow();
    const fr = (this.fr ??= { n: 0, t: Date.now(), fps: 0, ms: 0, p: {} });
    let last = T0; const mark = (n) => { const t1 = hiNow(); fr.p[n] = (fr.p[n] ?? 0) * 0.9 + (t1 - last) * 0.1; last = t1; this.stage(n); };
    const g0 = this.gsize ?? { width: 600, height: 600 };
    const xs = sim.nodes.map((n) => n.x), ys = sim.nodes.map((n) => n.y), bb = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    const bcx = (bb.x0 + bb.x1) / 2, bcy = (bb.y0 + bb.y1) / 2, bhw = Math.max(1, (bb.x1 - bb.x0) / 2), bhh = Math.max(1, (bb.y1 - bb.y0) / 2);
    const hsh = (str) => { let h = 7; for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0; return h; };
    // ---- 3D: a rotating ellipsoid brain, seen in perspective (x left-right, y down, z front-back, +z toward you) ----
    const SC = Math.min(g0.width * 0.36, g0.height * 0.47) * this.bz, CX = g0.width / 2 + 40 + this.zx, CY = g0.height * 0.52 + this.zy, F = 3.4;
    const cyw = Math.cos(this.yaw), syw = Math.sin(this.yaw), cpt = Math.cos(this.pitch), spt = Math.sin(this.pitch);
    const rot = (x, y, z) => { const x1 = x * cyw + z * syw, z1 = -x * syw + z * cyw; return { x: x1, y: y * cpt - z1 * spt, z: y * spt + z1 * cpt }; };
    const proj = (q) => { const sc = F / (F - q.z); return { x: CX + q.x * sc * SC, y: CY + q.y * sc * SC, sc, d: Math.max(0, Math.min(1, (q.z + 1.2) / 2.4)) }; };
    const pts = new Map(), dep = new Map(), dsc = new Map(), r3 = new Map();
    for (const a of sim.nodes) {
      // The layout's square becomes the brain's side view; the depth (left-right) comes from the file's name.
      const u = (a.x - bcx) / bhw, v = (a.y - bcy) / bhh;
      const dx = u * Math.sqrt(Math.max(0, 1 - v * v / 2)), dy = v * Math.sqrt(Math.max(0, 1 - u * u / 2));
      const wz = ((hsh(a.path) % 2001) / 1000 - 1) * Math.sqrt(Math.max(0, 1 - dx * dx - dy * dy));
      this.p3.set(a.path, [wz * 0.8, dy * 0.8, dx * 0.8]);
      if (this.pendingAim === a.path) { this.pendingAim = null; this.aimAt(a.path); }
      const q = rot(wz * 0.8, dy * 0.8, dx * 0.8), pr = proj(q);
      pts.set(a, { x: pr.x, y: pr.y, r: Math.max(2.5, a.r * 0.72 * Math.sqrt(this.bz) * pr.sc) }); dep.set(a, pr.d); dsc.set(a, pr.sc); r3.set(a, q);
    }
    for (const [a, p] of pts) if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) { noteBad("node position", `${a.path} ${p.x},${p.y}`); p.x = Number.isFinite(p.x) ? p.x : 0; p.y = Number.isFinite(p.y) ? p.y : 0; }
    for (const a of sim.nodes) if (!Number.isFinite(a.r)) { noteBad("node radius", `${a.path} ${a.r}`); a.r = 4; }
    this.pts = pts; mark("pos");
    const X = (a) => pts.get(a).x, Y = (a) => pts.get(a).y;
    // Control point of a link, pushed to one side (an axon's curve).
    const ctl = (s0, q0) => {
      // An axon bows out of the straight line, in 3D: the control point is projected like any other.
      const A = r3.get(s0), B = r3.get(q0), sg = hsh(s0.path + q0.path) % 2 ? 1 : -1;
      const c = proj({ x: (A.x + B.x) / 2 - (B.y - A.y) * 0.25 * sg, y: (A.y + B.y) / 2 + (B.x - A.x) * 0.25 * sg, z: (A.z + B.z) / 2 + 0.12 * sg });
      return [c.x, c.y];
    };
    const focus = this.hover ?? this.node, found = this.matches(d), flags = this.flags();
    const near = focus ? sim.neighbours.get(focus) ?? new Set([focus]) : null;
    const g = this.gsize ?? { width: 600, height: 600 };
    const lines = (links, color, width) => {
      if (!links.length) return null;
      let pb = PathBuilder.stroke(width);
      for (const { s, t: q } of links) { const [cx0, cy0] = ctl(s, q); pb = pb.move_to(X(s), Y(s)).curve_to(X(q), Y(q), cx0, cy0); }
      return globalThis.window.paint_path(pb.build(), color).absolute().top(0).left(0).size_full();
    };
    const touching = (l) => focus && (l.s.path === focus || l.t.path === focus);
    const dimLinks = sim.links.filter((l) => !touching(l)), litLinks = focus ? sim.links.filter(touching) : [];
    // Age: a note's colour, size and strength follow how long ago it changed (today, a week, a month, 3 months, older).
    d.mt ??= new Map(d.tree.files.map((f) => [f.path, f.mtime ?? 0]));
    const hexc = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
    const mixc = (c1, c2, f) => { const p = hexc(c1), q = hexc(c2); return "#" + p.map((v, i) => Math.round(v + (q[i] - v) * f).toString(16).padStart(2, "0")).join(""); };
    const now0 = Date.now();
    const AGE = { days: [0.5, 7, 30, 90, 180], col: pal.age, k: [1.15, 1, 0.9, 0.8, 0.7], op: [1, 1, 0.9, 0.8, 0.65] };
    // Worked out once a minute per note (it changes over days), not on every frame; a new palette (G) starts again.
    if (d.agePal !== pal.mode) { d.agePal = pal.mode; d.ageSeen = new Map(); }
    const ageSeen = (d.ageSeen ??= new Map()), agePaint = (a) => {
      const c = ageSeen.get(a.path); if (c && now0 - c.at < 60000) return c.v;
      const v = agePaintNow(a); ageSeen.set(a.path, { at: now0, v }); return v;
    };
    const agePaintNow = (a) => {
      const m = d.mt.get(a.path), days = m ? Math.max(0, (Date.now() / 1000 - m) / 86400) : 7, D = AGE.days;
      let i = 0; while (i < D.length - 2 && days > D[i + 1]) i++;
      const f = Math.max(0, Math.min(1, (days - D[i]) / (D[i + 1] - D[i])));
      return { col: mixc(AGE.col[i], AGE.col[i + 1], f), k: AGE.k[i] + (AGE.k[i + 1] - AGE.k[i]) * f, op: AGE.op[i] + (AGE.op[i + 1] - AGE.op[i]) * f };
    };
    const drawn = []; // labels (G): every dot as drawn, so a name doesn't cover one
    const dots = [...sim.nodes].sort((p, q) => dep.get(p) - dep.get(q)).map((a) => {
      const ap = agePaint(a), r = Math.max(2.5, a.r * 0.72 * Math.sqrt(this.bz) * (dsc.get(a) ?? 1) * ap.k), on = a.path === this.node, hov = a.path === this.hover;
      drawn.push({ path: a.path, x: X(a), y: Y(a), r });
      const lit = (!found || found.has(a.path)) && (!near || near.has(a.path));
      return div().absolute().left(X(a) - r).top(Y(a) - r).w(2 * r).h(2 * r).rounded_full()
        .bg(ap.col).when(!(on || hov), (el) => el.border_1().border_color(alpha(pal.outline, pal.outlineA))).opacity((lit ? (a.kind === "external" && !near && !found ? 0.82 : 1) : 0.3) * (0.35 + 0.65 * (dep.get(a) ?? 1)) * ap.op)
        .when(on || hov, (el) => el.border_2().border_color(on ? pal.selected : t.foreground))
        .when(!on && !hov && flags.has(a.path), (el) => el.border_1().border_color(flags.get(a.path) === "high" ? t.ansi1 : "#facc15"));
    });
    // ---- The AI Brain hologram, thin circuit lines in 3D (the approved Blender model, v4) ----
    const brainArt = [];
    {
      const T = this.clock() / 1000; // reduce motion (G): the frozen clock holds the centre's pulse
      const paint = (pb, color) => globalThis.window.paint_path(pb.build(), color).absolute().top(0).left(0).size_full();
      // The lines are built by the animation timer (holoFrame), never here: Herdr interrupts a render that takes
      // too long, and building the model and a whole frame took most of a render.
      for (const h of this.holoPaths ?? []) brainArt.push(globalThis.window.paint_path(h.path, h.color).absolute().top(0).left(0).size_full());
      mark("holo");
      // a soft light at the centre
      const c0 = proj(rot(0, 0, 0)), pulse = (1 + 0.08 * Math.sin(T * 2)) * Math.sqrt(this.bz);
      for (const [r0, a0] of [[40, 0.04], [24, 0.07], [12, 0.12]]) { const r1 = r0 * pulse; brainArt.push(div().absolute().left(c0.x - r1).top(c0.y - r1).w(2 * r1).h(2 * r1).rounded_full().bg(alpha(pal.memory, pal.glow ? a0 : a0 * 2))); }
    }
    mark("art");
    // ---- Live brain: what Claude just read or wrote lights up, the glow spreads along the links ----
    fr.n++; if (Date.now() - fr.t >= 1000) { fr.fps = (fr.n * 1000) / (Date.now() - fr.t); fr.n = 0; fr.t = Date.now(); }
    const now = Date.now(), LIFE = 7000, COL = { read: pal.read, write: pal.write, spread: pal.spread };
    const agentCol = (agent) => (agent ? this.colorFor(agent) : null); // a session's colour, from the palette (G)
    const curve = (age) => (age < 0 ? 0 : age < 300 ? age / 300 : Math.max(0, 1 - (age - 300) / (LIFE - 300)));
    const fired = new Map();
    for (const [p, e] of this.act) { const age = now - e.t; if (age > LIFE) { this.act.delete(p); continue; } if (sim.at.has(p)) fired.set(p, { v: curve(age), op: e.op, age, col: agentCol(e.agent) }); }
    const glow = new Map(fired);
    for (const [p, f] of fired) for (const q of sim.neighbours.get(p) ?? []) { if (q === p || fired.has(q)) continue; const v = 0.6 * curve(f.age - 600); if (v > (glow.get(q)?.v ?? 0)) glow.set(q, { v, op: "spread", age: f.age }); }
    // reduce motion (G): the ring keeps its size and only fades. Light palette (G): a sharp ring, no filled halo.
    const halos = [...glow].map(([p, gl]) => { const a = sim.at.get(p), r = Math.max(2.5, a.r * 0.72 * Math.sqrt(this.bz) * (dsc.get(a) ?? 1)) + 4 + (still ? 8 : 14 * gl.v);
      return div().absolute().left(X(a) - r).top(Y(a) - r).w(2 * r).h(2 * r).rounded_full().when(pal.glow, (el) => el.bg(alpha((gl.col ?? COL[gl.op]), 0.35 * gl.v)))
        .when(pal.glow, (el) => el.border_1()).when(!pal.glow, (el) => el.border_2()).border_color(alpha((gl.col ?? COL[gl.op]), 0.9 * gl.v)); });
    const pulses = [];
    for (const l of sim.links) {
      const fs = fired.get(l.s.path), ft = fired.get(l.t.path), f = fs && (!ft || fs.age <= ft.age) ? fs : ft;
      if (!f || pulses.length > 120) continue;
      const from = f === fs ? l.s : l.t, to = from === l.s ? l.t : l.s;
      pulses.push(lines([{ s: l.s, t: l.t }], alpha((f.col ?? COL[f.op]), 0.15 + 0.75 * f.v), 1.6));
      if (f.age < 900 && !still) { // reduce motion (G): no dot travelling along the link
        const u = f.age / 900, [qx, qy] = ctl(from, to), w0 = (1 - u) * (1 - u), w1 = 2 * u * (1 - u), w2 = u * u;
        pulses.push(div().absolute().left(w0 * X(from) + w1 * qx + w2 * X(to) - 3).top(w0 * Y(from) + w1 * qy + w2 * Y(to) - 3).w(6).h(6).rounded_full().bg((f.col ?? COL[f.op])));
      }
    }
    for (const [key, t0] of this.newLinks) {
      const age = now - t0; if (age > 12000) { this.newLinks.delete(key); continue; }
      const [pa, pb] = key.split("|"), a = sim.at.get(pa), b = sim.at.get(pb); if (!a || !b) continue;
      pulses.push(lines([{ s: a, t: b }], alpha(pal.newLink, 0.35 + 0.6 * (1 - age / 12000)), 2.6));
    }
    mark("live");
    // ---- v2: glow under every neuron, fading trail rings per agent, new notes, and names ----
    const under = [];
    if (pal.glow) for (const a of sim.nodes) { const d0 = dep.get(a) ?? 0, r0 = Math.max(2.5, a.r * 0.72 * Math.sqrt(this.bz) * (dsc.get(a) ?? 1)) * 2.4;
      under.push(div().absolute().left(X(a) - r0).top(Y(a) - r0).w(2 * r0).h(2 * r0).rounded_full().bg(alpha(pal.underGlow, 0.03 + 0.05 * d0))); }
    for (const [p, tr] of this.trail) {
      const age = now - tr.t; if (age > 300000) { this.trail.delete(p); continue; }
      const a = sim.at.get(p); if (!a) continue;
      const f = Math.pow(1 - age / 300000, 1.5), r = Math.max(2.5, a.r * 0.72 * Math.sqrt(this.bz) * (dsc.get(a) ?? 1)) + 6;
      under.push(div().absolute().left(X(a) - r).top(Y(a) - r).w(2 * r).h(2 * r).rounded_full().border_2().border_color(alpha(agentCol(tr.agent) ?? pal.read, 0.15 + 0.7 * f)));
    }
    for (const [p, cp] of this.ctxPulse) {
      const age = now - cp.t; if (age > 1500) { this.ctxPulse.delete(p); continue; }
      const a = sim.at.get(p); if (!a) continue;
      const u = age / 1500, r0 = Math.max(2.5, a.r * 0.72 * Math.sqrt(this.bz) * (dsc.get(a) ?? 1)), col = agentCol(cp.agent) ?? pal.ctx;
      // reduce motion (G): the rings stay at a middle size and fade. Light palette (G): rings, not filled halos.
      for (const [grow, op] of [[1, 0.16], [0.6, 0.22], [0.3, 0.3]]) { const r = r0 + 6 + 28 * (still ? 0.5 : u) * grow + 6 * grow;
        under.push(div().absolute().left(X(a) - r).top(Y(a) - r).w(2 * r).h(2 * r).rounded_full()
          .when(pal.glow, (el) => el.bg(alpha(col, op * (1 - u)))).when(!pal.glow, (el) => el.border_1().border_color(alpha(col, Math.min(1, op * 3) * (1 - u))))); }
    }
    for (const [p, t0] of this.born) {
      const age = now - t0; if (age > 4000) { this.born.delete(p); continue; }
      const a = sim.at.get(p); if (!a) continue;
      // reduce motion (G): the burst doesn't grow (a fixed ring that fades) and its links show whole at once.
      const u = Math.min(1, age / 1200), r = still ? 22 : 8 + 52 * u, fa = still ? 1 - age / 4000 : 1 - u, g2 = still ? 1 : Math.min(1, age / 2200);
      pulses.push(div().absolute().left(X(a) - r).top(Y(a) - r).w(2 * r).h(2 * r).rounded_full().when(pal.glow, (el) => el.bg(alpha(pal.newNote, 0.35 * fa))).border_1().border_color(alpha(pal.newNoteRing, 0.9 * fa)));
      for (const q of sim.neighbours.get(p) ?? []) {
        const b = sim.at.get(q); if (!b || b === a) continue;
        const [qx, qy] = ctl(a, b); let pb = PathBuilder.stroke(1.8).move_to(X(a), Y(a));
        for (let i = 1; i <= 12; i++) { const u2 = (g2 * i) / 12, w0 = (1 - u2) * (1 - u2), w1 = 2 * u2 * (1 - u2), w2 = u2 * u2; pb = pb.line_to(w0 * X(a) + w1 * qx + w2 * X(b), w0 * Y(a) + w1 * qy + w2 * Y(b)); }
        pulses.push(globalThis.window.paint_path(pb.build(), alpha(pal.newNoteLink, still ? 0.9 * fa : 0.9)).absolute().top(0).left(0).size_full());
      }
    }
    const feedRows = this.feed.filter((x) => now - x.at < 600000).slice(0, 3);
    // Names (G, mock-up 05 A): the notes active in LIVE and new ones, MEMORY, then the 8 best connected, while
    // they face you. Each goes right, left, above or below its dot and is left out when it would cover a name, a
    // dot or the LIVE box (labels.js). Always whole:
    // the box is the text's estimated width, and the text isn't cut to it. The others show on hover (the tag below).
    const nameTags = [];
    {
      const hot = [...fired.keys(), ...this.born.keys()], hk = hot.join("\u0000");
      if (sim.lblKey !== hk || !sim.lblOrder) { sim.lblKey = hk; sim.lblOrder = labelCandidates((sim.lblNodes ??= sim.nodes.map((a) => ({ path: a.path, degree: sim.degree.get(a) ?? 0 }))), { top: 8, hot }); }
      const lh = S().tiny + 4, liveBox = { x0: 10, y0: 10, x1: 260, y1: 10 + 10 + lh * (1 + Math.max(1, feedRows.length)) };
      const cands = [];
      for (const p of sim.lblOrder) {
        const a = sim.at.get(p); if (!a) continue;
        const dd = dep.get(a) ?? 0, isHot = fired.has(p) || this.born.has(p); if (dd < 0.3 && !isHot) continue;
        cands.push({ path: p, text: a.label ?? p.split("/").pop().replace(".md", ""), x: X(a), y: Y(a), r: Math.max(2.5, a.r * 0.72 * Math.sqrt(this.bz) * (dsc.get(a) ?? 1)), dd, isHot });
      }
      for (const n of placeLabels(cands, drawn, [liveBox], g, { size: S().tiny, h: lh, gap: 4, pad: 2, maxW: 240 })) {
        const c = cands.find((x) => x.path === n.path);
        const col = alpha(fired.get(n.path)?.col ?? (c.isHot ? pal.labelHot : pal.label), c.isHot ? 1 : 0.35 + 0.55 * c.dd);
        nameTags.push(div().absolute().left(n.x).top(n.y).h(n.h).whitespace_nowrap().text_size(S().tiny).text_color(col).child(n.text));
      }
    }
    mark("extras");
    // LIVE (G): the light is green when pulse reads the transcripts, grey with the helper's reason when it can't;
    // with "Hide session titles" the sessions show as Session 1, 2… (in order of arrival, as their colours).
    const hide = this.prefs().hideTitles, order = [...this.agentCol.keys()];
    const liveOff = this.live.state === "off" || this.testState === "live-off";
    // The LIVE box is a surface (I, D2, road a): box, texts and lights follow Herdr's theme (palUi), never the
    // canvas's Colours. A session keeps its place in the order, so its colour has the same hue as in the canvas.
    const ui0 = this.palUi, liveCol = (agent) => (agent ? (this.colorFor(agent), ui0.agents[this.agentCol.get(agent) % ui0.agents.length]) : null);
    const debugLine = this.debug ? `${fr.fps.toFixed(0)} fps · ${this.holoPts ?? 0} pts${this.light() ? " (light)" : this.slowed() ? " (slowed)" : ""} · tick ${(this.tickMs ?? 0).toFixed(1)}/${(this.tickMax ?? 0).toFixed(0)} ms · ${fr.ms.toFixed(1)} ms (${Object.entries(fr.p).map(([k, v]) => k + " " + v.toFixed(1)).join(" ")}) · render ${(this.perf?.recent ?? 0).toFixed(1)} (mean ${(this.perf?.avg ?? 0).toFixed(1)}, max ${(this.perf?.max ?? 0).toFixed(0)}) ms · cut ${this.perf?.cut ?? 0}` : null;
    const feedBox = v_flex().absolute().left(10).top(10).gap(2).max_w(250).px(6).py(4).rounded(6).bg(alpha(t.canvas ?? t.background, 0.82)).border_1().border_color(t.border).text_size(S().tiny)
      .child(h_flex().gap(6).items_center().child(div().flex_none().w(8).h(8).rounded_full().bg(this.live.state === "ok" && !liveOff ? ui0.write : t.muted)).child(div().flex_none().font_semibold().text_color(t.foreground).child("LIVE"))
        .children(debugLine && g.width >= 640 ? [div().text_color(t.muted).child(debugLine)] : [])
        .children(liveOff ? [div().flex_1().min_w(0).truncate().text_color(t.muted).child(this.testState === "live-off" ? "live unavailable · test" : this.live.reason ? `live unavailable · ${this.live.reason}` : "live unavailable")]
          : feedRows.length ? [] : [div().text_color(t.muted).child("waiting for activity")])
        .children(hide ? [div().flex_1().min_w(0)] : []).children(hide ? [div().flex_none().text_color(t.muted).child("titles hidden")] : []))
      // The debug line (I): on a narrow canvas it gets a row of its own and wraps, instead of being cut at the edge.
      .children(debugLine && g.width < 640 ? [div().w(Math.max(120, g.width - 32)).whitespace_normal().text_color(t.muted).child(debugLine)] : [])
      .children(feedRows.map((x) => { const c0 = liveCol(x.agent) ?? (x.text === "read" ? ui0.read : x.text === "wrote" ? ui0.write : x.text === "new note" ? ui0.labelHot : ui0.newLink);
        return h_flex().gap(6).items_center().opacity(Math.max(0.4, 1 - (now - x.at) / 600000))
          .child(div().flex_none().w(8).h(8).rounded_full().bg(c0))
          .child(div().flex_none().max_w(96).truncate().text_color(c0).child(x.agent ? sessionName(x.agent, { order, titles: this.agentTitle, hide }) : x.text))
          .child(div().flex_none().text_color(t.muted).child("· " + agoText(now - x.at)))
          .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(x.path)); }));
    // The hovered file's name, in a small tag beside its dot.
    const h = this.hover ? sim.at.get(this.hover) : null;
    const tag = h ? h_flex().absolute().left(Math.min(X(h) + (pts.get(h)?.r ?? h.r) + 6, g.width - 220)).top(Y(h) - 12).max_w(260).px(8).py(3).rounded(6)
      .bg(t.popover ?? t.chrome).border_1().border_color(t.border).text_size(S().label).text_color(t.foreground).child(div().truncate().child(h.path)) : null;
    const canvas = div().id("lm-graph-canvas").relative().flex_1().w_full().min_w(0).min_h(0).overflow_hidden()
      .when(this.ownCanvas, (el) => el.bg(pal.canvas)) // Colours (G): a forced choice unlike Herdr's theme draws on its own canvas
      .when(Boolean(this.drag?.moved), (el) => el.cursor_grabbing()).when(!this.drag?.moved && Boolean(this.hover), (el) => el.cursor_pointer())
      .on_size_change((size, cx) => { const z = appZoom(); this.gsize = { width: size.width / z, height: size.height / z }; this.sizedAt = Date.now(); cx.notify(); })
      .on_scroll_wheel((e, cx) => {
        const z = appZoom(), lx = e.local_position ? e.local_position.x / z : g.width / 2, ly = e.local_position ? e.local_position.y / z : g.height / 2;
        const dy = e.delta_lines ? e.delta_lines.y * 40 : e.delta.y;
        // Zoom toward the pointer: the point under it stays under it.
        const b2 = Math.max(0.4, Math.min(4, this.bz * Math.exp(dy * 0.005))), fe = b2 / this.bz, c0x = g.width / 2 + 40 + this.zx, c0y = g.height * 0.52 + this.zy;
        this.zx = lx - (lx - c0x) * fe - g.width / 2 - 40; this.zy = ly - (ly - c0y) * fe - g.height * 0.52; this.bz = b2;
        cx.stop_propagation(); cx.notify();
      })
      .on_mouse_down("left", (e, cx) => {
        this.drag = { x: e.position.x, y: e.position.y, moved: false, yaw0: this.yaw, pitch0: this.pitch };
        cx.stop_propagation();
      })
      .on_mouse_move((e, cx) => {
        if (this.drag) {
          const dx = (e.position.x - this.drag.x) / appZoom(), dy = (e.position.y - this.drag.y) / appZoom();
          if (this.drag.moved || Math.abs(dx) + Math.abs(dy) > 3) {
            this.drag.moved = true;
            // Right-button drag moves the view sideways, up or down; the left one turns the brain.
            if (this.drag.pan) { this.zx = this.drag.zx + dx; this.zy = this.drag.zy + dy; }
            else { this.yaw = this.drag.yaw0 + dx * 0.01; this.pitch = Math.max(-1.2, Math.min(1.2, this.drag.pitch0 - dy * 0.01)); }
            this.hover = null;
            cx.notify();
          }
          return;
        }
        if (!e.local_position) return;
        const n = this.hit(sim, e.local_position.x / appZoom(), e.local_position.y / appZoom()), path = n?.path ?? null;
        if (path !== this.hover) { this.hover = path; cx.notify(); }
      })
      .on_mouse_down("right", (e, cx) => {
        this.drag = { x: e.position.x, y: e.position.y, zx: this.zx, zy: this.zy, moved: false, pan: true };
        cx.stop_propagation();
      })
      .on_mouse_up("right", (_e, cx) => { this.drag = null; cx.stop_propagation(); cx.notify(); })
      .on_mouse_up("left", (e, cx) => {
        const drag = this.drag; this.drag = null;
        if (drag && !drag.moved) {
          const n = e.local_position ? this.hit(sim, e.local_position.x / appZoom(), e.local_position.y / appZoom()) : null;
          this.selectNode(cx, n?.path ?? null);
        }
        cx.notify();
      })
      .on_hover((inside, cx) => { if (!inside) { this.drag = null; if (this.hover) { this.hover = null; cx.notify(); } } })
      .children(brainArt).children(under)
      .children([lines(dimLinks, alpha(pal.link, focus ? pal.linkFocusA : pal.linkA), 1.1), lines(litLinks, alpha(pal.focusLink, 0.85), 1.4)].filter(Boolean)).children(halos)
      .children(dots).children(pulses.filter(Boolean)).children(nameTags).children([tag, feedBox].filter(Boolean));
    const zoomBy = (f) => (_e, cx) => { const b2 = Math.max(0.4, Math.min(4, this.bz * f)), fe = b2 / this.bz; this.zx *= fe; this.zy *= fe; this.bz = b2; cx.notify(); };
    const fit = (_e, cx) => { this.bz = 1; this.zx = 0; this.zy = 0; cx.notify(); };
    mark("canvas");
    fr.ms = fr.ms * 0.9 + (hiNow() - T0) * 0.1;
    // The legend (G, mock-up 01 A: two compact rows; closed, Legend + − Fit), in legend.js. On a narrow canvas
    // (I, D3) the open one is the tabs of variant B, one tab at a time; the tab chosen is this copy's own.
    const zooms = { onZoomIn: zoomBy(1.25), onZoomOut: zoomBy(0.8), onFit: fit };
    const onClose = (_e, cx) => { setShared("aiBrain.legend.v1", false); cx.notify(); };
    const lay = legendLayout(g.width, { label: S().label, tab: this.legendTab });
    return v_flex().flex_1().min_h(0).child(canvas).child(shared("aiBrain.legend.v1") === false
      ? legendMini(t, ui, { ...zooms, onOpen: (_e, cx) => { setShared("aiBrain.legend.v1", true); cx.notify(); } })
      : lay.compact ? legendTabs(t, this.palUi, ui, { ...zooms, tab: lay.tab, onClose, onTab: (k, _e, cx) => { this.legendTab = k; cx.notify(); } })
      : legendFull(t, this.palUi, ui, { ...zooms, onClose }));
  }

  selectNode(cx, path) {
    this.node = path;
    if (!path) return;
    this.healthOpen = false; // one second card: the note takes Health's place
    const id = this.agentId, key = `${id}:${path}`;
    if (this.docs.has(key)) return;
    cx.spawn(async (cx) => {
      try { this.docs.set(key, { text: await memview(["read", id, path]) }); }
      catch (e) { this.docs.set(key, { error: String(e.message ?? e) }); }
      cx.notify();
    });
  }

  // The selected dot's file, where the recent changes were; empty space brings them back.
  nodePane(t, d) {
    const n = d.sim.at.get(this.node), doc = this.docs.get(`${this.agentId}:${this.node}`);
    const colors = { core: this.palUi.core, skill: this.palUi.skill, external: this.palUi.external }; // colours (G): Herdr's theme, outside the canvas
    const links = [...(d.sim.neighbours.get(this.node) ?? [])].filter((p) => p !== this.node);
    const own = (this.health.get(this.agentId)?.issues ?? []).filter((i) => i.path === this.node);
    const issueBox = own.length ? v_flex().mx(16).mt(12).px(12).py(8).gap(4).rounded(8).border_1().border_color(alpha("#facc15", 0.4)).bg(alpha("#facc15", 0.06))
      .children(own.map((i) => h_flex().gap(8).items_start().child(div().mt(5).w(6).h(6).flex_none().rounded_full().bg(i.severity === "high" ? t.ansi1 : i.severity === "medium" ? "#facc15" : t.muted))
        .child(div().flex_1().text_size(S().secondary).text_color(t.foreground).child(i.detail)))) : null;
    const head = h_flex().h(44).pl(14).pr(8).gap(10).items_center().border_b(1).border_color(t.border).flex_none()
      .child(div().w(10).h(10).flex_none().rounded_full().bg(colors[n?.kind] ?? t.foreground))
      .child(v_flex().flex_1().min_w(0)
        .child(div().truncate().font_semibold().child(this.node))
        // One line: the header is 44 px tall, so a second line (narrow panel) would push the name out at the top.
        .child(div().truncate().text_size(S().label).text_color(t.muted).child(`${n?.kind ?? ""} · ${((n?.size ?? 0) / 1024).toFixed(1)} KB · ${links.length} reference${links.length === 1 ? "" : "s"}`)))
      .child(h_flex().id("lm-node-close").size(26).flex_none().justify_center().items_center().rounded(6).cursor_pointer()
        .hover((s) => s.bg(t.hover)).on_mouse_down("left", stop).on_click((_e, cx) => { this.node = null; cx.notify(); }).child(icon("close", 14, t.muted)));
    if (!doc) return v_flex().flex_1().min_h(0).child(head).child(div().p(16).text_color(t.muted).child("Reading…"));
    if (doc.error) return v_flex().flex_1().min_h(0).child(head).child(div().p(16).text_color(t.ansi1).child(doc.error));
    const { meta, body } = splitFrontmatter(doc.text);
    const refs = links.length ? v_flex().mx(16).mt(10).gap(4)
      .child(div().text_size(S().label).font_semibold().text_color(t.muted).child("REFERENCES"))
      .children(links.slice(0, 30).map((p) => div().id(`lm-ref-${p}`).text_size(S().secondary).text_color(HEAT).cursor_pointer()
        .hover((s) => s.text_color(t.foreground)).on_mouse_down("left", stop).on_click((_e, cx) => { this.selectNode(cx, p); cx.notify(); }).child(p))) : null;
    return v_flex().flex_1().min_h(0).child(head)
      .child(div().id(`lm-node-doc-${this.node}`).flex_1().min_h(0).overflow_y_scrollbar().child(v_flex().pb(16)
        .children([issueBox, meta.description ? div().mx(16).mt(12).px(12).py(8).rounded(8).bg(t.chrome).text_size(S().secondary).text_color(t.muted).child(meta.description) : null, refs].filter(Boolean))
        .child(div().px(16).pt(12).child(TextView.markdown(`lm-node-md-${this.node}`, body).selectable(true)))));
  }
  // ---- Health ----

  // Worst non-low severity per file, for the brain's warning rings.
  flags() {
    const hl = this.health.get(this.agentId), m = new Map();
    for (const i of hl?.issues ?? []) if (i.path && i.severity !== "low" && m.get(i.path) !== "high") m.set(i.path, i.severity);
    return m;
  }

  // Health in the second card (mock-up 10): a title row with ×, then the counts, the cleanup request and the issues.
  healthView(t, d) {
    const hl = this.health.get(this.agentId);
    const title = h_flex().h(44).pl(14).pr(8).gap(10).items_center().border_b(1).border_color(t.border).flex_none()
      .child(div().flex_1().font_semibold().child("Health"))
      .child(h_flex().id("lm-health-close").size(26).flex_none().justify_center().items_center().rounded(6).cursor_pointer()
        .hover((s) => s.bg(t.hover)).on_mouse_down("left", stop).on_click((_e, cx) => { this.healthOpen = false; cx.notify(); }).child(icon("close", 14, t.muted)));
    if (!hl) return v_flex().flex_1().min_h(0).child(title).child(div().p(16).text_color(t.muted).when(!this.prefs().reduceMotion, (el) => el.loop("opacity", { from: 0.4, to: 1, period: 1200 })).child("Checking memory…")); // reduce motion (G)
    if (hl.error) return v_flex().flex_1().min_h(0).child(title).child(v_flex().p(16).gap(6).child(div().text_color(t.ansi1).child("Couldn't check memory")).child(div().text_size(S().secondary).text_color(t.muted).child(hl.error)));
    const found = this.matches(d);
    const issues = hl.issues.filter((i) => !found || !i.path || found.has(i.path));
    const titles = { secret: "Possible secrets", "index-size": "MEMORY.md over its load limit", "broken-ref": "Broken links", "missing-path": "Paths that no longer exist", unindexed: "Notes not listed in MEMORY.md", format: "Missing or weak descriptions" };
    const order = Object.keys(titles), sevColor = { high: t.ansi1, medium: "#facc15", low: t.muted };
    const rows = [];
    for (const kind of order) {
      const list = issues.filter((i) => i.kind === kind);
      if (!list.length) continue;
      rows.push(h_flex().px(16).pt(12).pb(4).gap(6).items_center()
        .child(div().text_size(S().label).font_semibold().text_color(t.muted).child(titles[kind].toUpperCase()))
        .child(div().text_size(S().label).text_color(t.muted).child(String(list.length))));
      list.forEach((i, n) => {
        // A note's issue opens that note in this card's place.
        const openable = i.path && d.sim.at.has(i.path);
        rows.push(h_flex().id(`lm-h-${kind}-${n}`).mx(8).px(8).py(5).gap(10).items_start().rounded(6)
          .when(openable, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_mouse_down("left", stop)
            .on_click((_e, cx) => { this.selectNode(cx, i.path); cx.notify(); }))
          .child(div().mt(5).w(7).h(7).flex_none().rounded_full().bg(sevColor[i.severity]))
          .child(v_flex().flex_1().min_w(0).gap(1)
            .children([i.path ? div().truncate().font_family(mono()).text_size(S().secondary).child(i.path) : null].filter(Boolean))
            .child(div().text_size(S().secondary).text_color(t.muted).child(i.detail))));
      });
    }
    const counts = ["high", "medium", "low"].map((sv) => [sv, issues.filter((i) => i.severity === sv).length]);
    const prompt = () => "Please tidy your memory. A checker found:\n" + issues.filter((i) => i.severity !== "low")
      .map((i) => `- [${i.severity}] ${titles[i.kind]}${i.path ? ` — ${i.path}` : ""}: ${i.detail}`).join("\n")
      + "\nFix what is real (update or remove stale paths, fix broken links, add missing descriptions, take secrets out, list missing notes in MEMORY.md, shorten MEMORY.md under 140 lines and 20 KB), and tell me what you changed and what you left on purpose.";
    const head = v_flex().flex_none().px(16).pt(12).pb(10).gap(8).border_b(1).border_color(t.border)
      .child(h_flex().gap(12).items_center()
        .children(counts.map(([sv, n]) => h_flex().gap(5).items_center().child(div().w(7).h(7).rounded_full().bg(sevColor[sv])).child(div().text_size(S().label).text_color(t.muted).child(`${n} ${sv}`))))
        .child(div().flex_1())
        .child(h_flex().id("lm-health-copy").h(26).px(10).gap(6).items_center().rounded(6).border_1().border_color(t.border).text_size(S().label).cursor_pointer()
          .hover((s) => s.bg(t.hover)).on_mouse_down("left", stop).on_click((_e, cx) => { cx.write_to_clipboard(prompt()); this.copiedAt = Date.now(); cx.notify(); })
          .child(icon("copy", 12, t.muted)).child(Date.now() - (this.copiedAt ?? 0) < 2500 ? "Copied" : "Copy cleanup request")));
    return v_flex().flex_1().min_h(0).child(title).child(head)
      .child(rows.length ? div().id(`lm-health-${this.agentId}`).flex_1().min_h(0).overflow_y_scrollbar().child(v_flex().pb(12).children(rows))
        : div().p(16).text_color(t.muted).child(found ? "No issues in the matching files." : "No issues found."));
  }
}
