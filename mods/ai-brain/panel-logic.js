// Small decisions of the panel, kept pure (no import from Herdr) so tests run in Node: the LIVE rows (one per
// event), their age and names, which panes to name "AI Brain", what kind of error the helper gave, the render
// figures and when to slow down, one panel per space, and which commands are for development.

// How long ago, for a LIVE row: "now" under 10 s, then seconds, then minutes.
export function agoText(ms) {
  const sec = Math.floor(Math.max(0, Number(ms) || 0) / 1000);
  return sec < 10 ? "now" : sec < 60 ? sec + " s" : Math.floor(sec / 60) + " min";
}

// The name a LIVE row shows for a session (agent id). order: the ids in order of arrival (the same order that
// gives each session its colour); titles: id → session title. With hide (the "Hide session titles" setting) it is
// "Session N", N its place in that order; otherwise the title, else the id's first 4 characters.
export function sessionName(id, { order = [], titles = new Map(), hide = false } = {}) {
  if (!id) return "";
  if (hide) { const i = order.indexOf(id); return `Session ${i < 0 ? order.length + 1 : i + 1}`; }
  return titles.get(id) ?? String(id).slice(0, 4);
}

// The panes this mod should name "AI Brain": its own when Herdr says which it is (own), else every pane of the
// mod that has no name yet. A copy can't tell which pane is its own; a new pane has no name, the ones already
// open are named, so running this from any copy names the new one and leaves the others (and any name the
// person chose) alone.
export function panesToName(all, mod, own = null) {
  const mine = (all ?? []).filter((p) => p.mod === mod);
  if (own) return mine.filter((p) => p.pane === own && p.name == null).map((p) => p.pane);
  return mine.filter((p) => p.name == null).map((p) => p.pane);
}

// The helper's error: "python" when no Python could run it (helper.js's sentence), else "generic".
export function errorKind(message) {
  return /^ai-brain-helper needs Python/.test(String(message ?? "")) ? "python" : "generic";
}

// The lines of an error to show: the LAST `max` (in a traceback the real error is at the bottom), after a first
// line that says how many earlier ones are left out (decision of 19/12/2026).
export function lastLines(message, max = 5) {
  const lines = String(message ?? "").replace(/\s+$/, "").split(/\r?\n/);
  if (lines.length <= max) return lines;
  const more = lines.length - max;
  return [`… ${more} earlier line${more === 1 ? "" : "s"}`, ...lines.slice(-max)];
}

// The LIVE light from pulse's answer: { ok: true } (or no live field: an older helper) is "ok"; { ok: false,
// reason } is "off" with the reason. Before the first answer the state is "waiting".
export function liveState(reply) {
  const live = reply?.live;
  if (live && live.ok === false) return { state: "off", reason: String(live.reason ?? "").trim() };
  return { state: "ok", reason: "" };
}

// A LIVE row (`{ at, text: "read" | "wrote", path, agent }`) added to the feed, newest first; the feed comes back
// unchanged when the row says nothing new. The same note from the same session within `same` ms is one row (a read
// arrives as a tool call and as an attachment). A session's write that the file time showed first, with no session
// yet, takes over that row within `claim` ms instead of adding a second one.
export function addFeedRow(feed, row, { same = 4000, claim = 10000 } = {}) {
  if (feed.some((f) => f.path === row.path && f.agent === row.agent && row.at - f.at < same)) return feed;
  if (row.agent && row.text === "wrote") {
    const i = feed.findIndex((f) => f.path === row.path && !f.agent && f.text === "wrote" && row.at - f.at < claim);
    if (i >= 0) return feed.map((f, k) => (k === i ? { ...f, agent: row.agent } : f));
  }
  return [row, ...feed];
}

// The brain and the second card (a note, or Health) side by side, or one above the other (mock-up 09b, 23/12/2026):
// side by side from SIDE_BY_SIDE px of the panel's measured width (a pane opened by the button has no layout size);
// before the first measure, the layout node's width, and 960 px when the layout has none.
export const SIDE_BY_SIDE = 760;
export function sideBySide(measured, layoutWidth) {
  const w = Number(measured) > 0 ? Number(measured) : Number(layoutWidth) > 0 ? Number(layoutWidth) : 960;
  return w >= SIDE_BY_SIDE;
}

// The render figures (shared key aiBrain.perf.v1), from `since` on. n, avg, max and over cover every finished render:
// avg is their real mean. recent is a moving average of about the last 50: the record is saved when a render is
// interrupted, so recent shows that bad moment, not the whole time. An interrupted render never finishes: it is
// counted in cut, not in n, avg or max.
export function newPerf(since) {
  return { since, n: 0, avg: 0, recent: 0, max: 0, over: { 10: 0, 20: 0, 40: 0 }, cut: 0, cuts: [], slow: [] };
}
// Adds a finished render of `ms` to pf, in place: it runs on every render, so it creates nothing.
export function addRender(pf, ms) {
  pf.n++;
  pf.avg += (ms - pf.avg) / pf.n;
  pf.recent = pf.n === 1 ? ms : pf.recent * 0.98 + ms * 0.02;
  if (ms > pf.max) pf.max = ms;
  if (ms > 10) pf.over[10]++;
  if (ms > 20) pf.over[20]++;
  if (ms > 40) pf.over[40]++;
  return pf;
}

// When Full quality slows down by itself, from 30 to 15 frames a second (mock-up 11 A, 26/12/2026): the computer is
// busy when `hits` renders in `within` ms took longer than `ms`, or Herdr interrupted one; back to normal after
// `calm` ms without either. Fewer renders make an interruption less likely; each one takes just as long.
export const PACE = Object.freeze({ ms: 20, hits: 5, within: 2000, calm: 10000 });
export function newPace() { return { slow: false, hits: [], last: 0 }; }
// A finished render of `ms`, at the time `now`.
export function paceRender(p, ms, now) {
  if (ms <= PACE.ms) return;
  p.last = now;
  p.hits = p.hits.filter((t) => now - t <= PACE.within); p.hits.push(now);
  if (p.hits.length >= PACE.hits) p.slow = true;
}
// An interrupted render, found at the time `now`.
export function paceCut(p, now) { p.last = now; p.slow = true; }
// Slowed down at the time `now`? Goes back to normal here.
export function paceSlow(p, now) {
  if (p.slow && now - p.last >= PACE.calm) { p.slow = false; p.hits = []; }
  return p.slow;
}

// ---- One panel per space (mock-up 12, 26/12/2026) ----
// all: panes(); mod: this mod's folder; tab: the tab on screen; tabs: the ids of all the tabs of its space.

// What the tab-bar button does. The panel is in this tab: close it. Otherwise open it here, beside the tab's first
// terminal, and close the one in another tab of the same space, if any (one per space: it moves). The other
// spaces' panels are left alone.
export function togglePlan(all, mod, tab, tabs = []) {
  const mine = (all ?? []).filter((p) => p.mod === mod), here = mine.filter((p) => p.tab === tab);
  if (here.length) return { close: here.map((p) => p.pane), open: false, beside: null };
  return { close: mine.filter((p) => tabs.includes(p.tab)).map((p) => p.pane), open: true,
    beside: (all ?? []).find((p) => p.tab === tab && p.terminal)?.pane ?? null };
}

// The space and tab a copy of the panel lives in: the ones it was opened with (its props), or the ones on screen
// while it is drawn. null when no pane of this mod is there.
export function homeOf(all, mod, props, shown) {
  const has = (tab) => Boolean(tab) && (all ?? []).some((p) => p.mod === mod && p.tab === tab);
  if (has(props?.tab) && props.space) return { space: props.space, tab: props.tab };
  return shown?.space && has(shown.tab) ? { space: shown.space, tab: shown.tab } : null;
}

// The folder a space works in: where the first terminal of the panel's tab is now, else the first one of the space,
// else the folder its new terminals start in. "/" only, so it goes through wsl.exe unchanged. null on another machine.
export function spaceFolder(all, tab, space) {
  if (!space || space.machine) return null;
  const tabs = (space.tabs ?? []).map((x) => x.id), term = (p) => p.terminal && p.cwd;
  const at = (all ?? []).find((p) => p.tab === tab && term(p)) ?? (all ?? []).find((p) => tabs.includes(p.tab) && term(p));
  return (at?.cwd || space.folder || "").replace(/\\/g, "/") || null;
}

// The project a space's panel shows: the one chosen by hand there; else the space's own (own: the helper's `where`),
// null while it has no notes; else, with no folder to go by, the last one picked or the first.
export function projectFor({ choice = null, own = null, last = null, ids = [] }) {
  if (choice && ids.includes(choice)) return choice;
  if (own) return own.has ? own.id : null;
  return ids.includes(last) ? last : ids[0] ?? null;
}

// The hand-made choices, { space: project id }, with one set, or taken away (id null: back to the space's own).
export function withChoice(map, space, id) {
  const next = { ...(map && typeof map === "object" ? map : {}) };
  if (id) next[space] = id; else delete next[space];
  return next;
}

// Commands for measuring and testing the panel (ai-brain.<command>): they run only in development mode (a `.dev`
// file in the mod's folder), otherwise they are ignored. Everything else (views, zoom, legend, settings, quality,
// colours, search, project and view switching, refresh) always runs.
const DEV_EXACT = new Set(["debug", "test-error", "test-context", "hit-top", "bench", "gc-probe", "force-shown",
  "select-node", "hover-node"]);
const DEV_PREFIX = ["test-state:", "grow:", "perf-", "test-slow:", "width:", "health-open:"];
export function isDevCommand(c) {
  const s = String(c ?? "");
  return DEV_EXACT.has(s) || DEV_PREFIX.some((p) => s.startsWith(p));
}
