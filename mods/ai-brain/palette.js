// The brain's colours, dark and light (approved mock-up 03, values from its contrast table).
// Pure: no import from Herdr, so tests run in Node. main.js picks one with palette(resolveMode(...)) and passes
// it to the drawing as a parameter; the drawing logic stays the same, only the colours change.
//
// DARK is the palette the panel always had (the values that were written in main.js). LIGHT is the approved
// one for Herdr's light themes: darker tones, measured against the light canvas (#fcfcfd) for at least 3:1 on
// dots, rings and lines and 4.5:1 on small text. glow: false draws sharp rings where the dark palette has soft halos.

const freeze = (o) => { for (const v of Object.values(o)) if (v && typeof v === "object") freeze(v); return Object.freeze(o); };

export const DARK = freeze({
  mode: "dark",
  canvas: "#111720",                               // only when the choice differs from Herdr's theme (Colours: Dark on a light Herdr)
  core: "#f97316", skill: "#f5b84a", external: "#e6ddd1",
  age: ["#fff3c4", "#ffb21e", "#b8862f", "#7c8696", "#5b7a99"],
  ageNames: ["cream", "amber", "ochre", "grey", "slate"],
  outline: "#fff3c4", outlineA: 0.75,
  link: "#4fd8ff", linkA: 0.17, linkFocusA: 0.08, focusLink: "#f97316",
  label: "#ffe08a", labelHot: "#ffffff",
  read: "#fbbf24", write: "#34d399", spread: "#f97316", ctx: "#4fd8ff", newLink: "#22d3ee",
  newNote: "#fff3c4", newNoteRing: "#ffe08a", newNoteLink: "#bff2ff",
  memory: "#ff9a5c", underGlow: "#ffd36b", selected: "#fdba74",
  agents: ["#4fd8ff", "#ff6bd6", "#7dff9a", "#c4a1ff", "#ff9a5c"],
  glow: true,
  holo: { cols: [["#ff7a2a", 0.3], ["#ff9a5c", 0.62], ["#ffc79e", 0.95]], glow: "#ff6a1a", hot: "#ffe2c8" },
});

export const LIGHT = freeze({
  mode: "light",
  canvas: "#fcfcfd",
  core: "#dc5a0a", skill: "#be780a", external: "#7a6a58",
  age: ["#b08800", "#cd7000", "#8c6014", "#646e7e", "#3c5c87"],
  ageNames: ["cream", "amber", "ochre", "grey", "slate"],
  outline: "#3c2d14", outlineA: 0.55,
  link: "#0e6696", linkA: 0.34, linkFocusA: 0.16, focusLink: "#c2540c",
  label: "#7a480a", labelHot: "#1e222c",
  read: "#b47800", write: "#048c60", spread: "#c2540c", ctx: "#0078af", newLink: "#0078af",
  newNote: "#1e222c", newNoteRing: "#7a480a", newNoteLink: "#0e6696",
  memory: "#e16e28", underGlow: "#b47800", selected: "#c2540c",
  agents: ["#0078af", "#be1e96", "#0a843a", "#6e46c8", "#b44c0e"],
  glow: false,
  // The contours in the darker, browner orange of the table; the front bin stays the strongest.
  holo: { cols: [["#c2540c", 0.22], ["#c2540c", 0.42], ["#a8460a", 0.7]], glow: "#c2540c", hot: "#8a3a08" },
});

// WCAG relative luminance of "#rrggbb" (0 black .. 1 white); anything else counts as black.
export function luminance(hex) {
  const m = /^#?([0-9a-f]{6})/i.exec(String(hex ?? ""));
  if (!m) return 0;
  const ch = (i) => { const v = parseInt(m[1].slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return 0.2126 * ch(0) + 0.7152 * ch(2) + 0.0722 * ch(4);
}

// WCAG contrast ratio between two colours (1 .. 21).
export function contrast(a, b) {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

// Is Herdr's theme a light one? theme() gives colours only, so its canvas (or background) decides.
export function herdrIsLight(t) {
  const c = t?.canvas ?? t?.background;
  return typeof c === "string" && luminance(c) > 0.5;
}

// The Colours setting ("auto" | "dark" | "light") with Herdr's theme → "dark" | "light".
export function resolveMode(colours, t) {
  if (colours === "dark" || colours === "light") return colours;
  return herdrIsLight(t) ? "light" : "dark";
}

export function palette(mode) { return mode === "light" ? LIGHT : DARK; }

// The two palettes of a render (decision of 19/12/2026, road a): `canvas`, the Colours choice, only inside the
// brain or graph canvas; `around`, always Herdr's own, for the legend, the states and every surface around.
// own: the canvas then draws its own background (the choice is the opposite of Herdr's theme).
export function palettes(colours, t) {
  const herdr = herdrIsLight(t) ? "light" : "dark", mode = resolveMode(colours, t);
  return { canvas: palette(mode), around: palette(herdr), own: mode !== herdr };
}
