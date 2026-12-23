// The gear menu's settings, kept in Herdr's shared store (they hold for this computer). Pure: the
// panel passes shared/setShared in, so the tests run in Node with a Map.
// A missing, null or unknown value reads as the default; "Reset to defaults" writes null in all four.
export const KEYS = Object.freeze({ reduceMotion: "aiBrain.reduceMotion.v1", quality: "aiBrain.quality.v1", colours: "aiBrain.colours.v1", hideTitles: "aiBrain.hideTitles.v1" });
export const DEFAULTS = Object.freeze({ reduceMotion: false, quality: "full", colours: "auto", hideTitles: false });
// The values each string setting accepts; the others are true/false.
const CHOICES = { quality: ["light", "full"], colours: ["auto", "dark", "light"] };

const known = (name) => Object.prototype.hasOwnProperty.call(DEFAULTS, name);

// The value if it is valid for `name`, else the default; undefined for a name that isn't a setting.
export function normalize(name, value) {
  if (!known(name)) return undefined;
  const choices = CHOICES[name];
  if (choices) return choices.includes(value) ? value : DEFAULTS[name];
  return typeof value === "boolean" ? value : DEFAULTS[name];
}

// get = shared: all four settings, normalized.
export function readSettings(get) {
  const s = {};
  for (const name of Object.keys(KEYS)) {
    let v;
    try { v = get(KEYS[name]); } catch { v = undefined; }
    s[name] = normalize(name, v);
  }
  return s;
}

// The names whose value differs from the default, in KEYS order (the gear's dot, the Reset row).
export function nonDefault(s) {
  return Object.keys(KEYS).filter((name) => normalize(name, s?.[name]) !== DEFAULTS[name]);
}

// set = setShared: writes the normalized value; an unknown name writes nothing and returns false.
export function writeSetting(set, name, value) {
  if (!known(name)) return false;
  set(KEYS[name], normalize(name, value));
  return true;
}

// Back to the defaults: null in all four keys.
export function resetSettings(set) {
  for (const key of Object.values(KEYS)) set(key, null);
}

// The panel's own state, saved under its old name before AI Brain had its own (19/12/2026): the project
// picked. Only this one: the other old keys meant things that are gone (the Classic / Brain choice too).
export const RENAMED = Object.freeze([["lettaMemory.agent.v1", "aiBrain.agent.v1"]]);

// get = shared, set = setShared: for each [old, new] pair, copies the old value when the new key holds
// nothing (missing or null) and the old one holds something. The old keys are left as they are. Returns the
// new keys written.
export function migrateKeys(get, set, pairs = RENAMED) {
  const done = [];
  for (const [from, to] of pairs) {
    let now, was;
    try { now = get(to); was = get(from); } catch { continue; }
    if (now != null || was == null) continue;
    set(to, was);
    done.push(to);
  }
  return done;
}
