// Small decisions of the panel, kept pure (no import from Herdr) so tests run in Node: the LIVE rows (one per
// event), their age and names, which panes to name "AI Brain", what kind of error the helper gave, and which commands are for development.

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
