// Tests for settings-store.js (the gear menu's settings). Run from the mod's folder:
//   node --test tests/settings-store.test.mjs
// shared/setShared are faked with a Map.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { KEYS, DEFAULTS, normalize, readSettings, nonDefault, writeSetting, resetSettings } from "../mods/ai-brain/settings-store.js";

const store = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { m, get: (k) => m.get(k), set: (k, v) => m.set(k, v) };
};

describe("KEYS and DEFAULTS", () => {
  test("the four settings, with the contract's keys and defaults", () => {
    assert.deepEqual(KEYS, { reduceMotion: "aiBrain.reduceMotion.v1", quality: "aiBrain.quality.v1", colours: "aiBrain.colours.v1", hideTitles: "aiBrain.hideTitles.v1" });
    assert.deepEqual(DEFAULTS, { reduceMotion: false, quality: "full", colours: "auto", hideTitles: false });
  });
});

describe("normalize", () => {
  test("valid values pass through", () => {
    assert.equal(normalize("reduceMotion", true), true);
    assert.equal(normalize("reduceMotion", false), false);
    assert.equal(normalize("hideTitles", true), true);
    assert.equal(normalize("quality", "light"), "light");
    assert.equal(normalize("quality", "full"), "full");
    for (const c of ["auto", "dark", "light"]) assert.equal(normalize("colours", c), c);
  });
  test("missing, null and invalid values give the default", () => {
    for (const name of Object.keys(DEFAULTS)) {
      for (const v of [undefined, null, "", 0, 1, NaN, {}, [], "nonsense"]) assert.equal(normalize(name, v), DEFAULTS[name], `${name} ${String(v)}`);
    }
  });
  test("booleans must be true/false, not strings or numbers", () => {
    assert.equal(normalize("reduceMotion", "true"), false);
    assert.equal(normalize("hideTitles", 1), false);
  });
  test("choices are case-sensitive", () => {
    assert.equal(normalize("quality", "Light"), "full");
    assert.equal(normalize("colours", "DARK"), "auto");
    assert.equal(normalize("quality", "dark"), "full");
  });
  test("an unknown name gives undefined", () => {
    assert.equal(normalize("nope", true), undefined);
    assert.equal(normalize("toString", "x"), undefined);
    assert.equal(normalize("__proto__", "x"), undefined);
  });
});

describe("readSettings", () => {
  test("an empty store reads as the defaults", () => {
    assert.deepEqual(readSettings(store().get), DEFAULTS);
  });
  test("reads the four keys and normalizes each", () => {
    const { get } = store({ [KEYS.reduceMotion]: true, [KEYS.quality]: "light", [KEYS.colours]: "dark", [KEYS.hideTitles]: true });
    assert.deepEqual(readSettings(get), { reduceMotion: true, quality: "light", colours: "dark", hideTitles: true });
  });
  test("null and bad values read as defaults, good ones are kept", () => {
    const { get } = store({ [KEYS.reduceMotion]: null, [KEYS.quality]: "ultra", [KEYS.colours]: "light", [KEYS.hideTitles]: "yes" });
    assert.deepEqual(readSettings(get), { ...DEFAULTS, colours: "light" });
  });
  test("a get that throws reads as the defaults", () => {
    assert.deepEqual(readSettings(() => { throw new Error("no store"); }), DEFAULTS);
  });
});

describe("nonDefault", () => {
  test("defaults give none", () => {
    assert.deepEqual(nonDefault(DEFAULTS), []);
    assert.deepEqual(nonDefault({ ...DEFAULTS }), []);
  });
  test("names the changed ones, in KEYS order", () => {
    assert.deepEqual(nonDefault({ ...DEFAULTS, hideTitles: true, reduceMotion: true }), ["reduceMotion", "hideTitles"]);
    assert.deepEqual(nonDefault({ reduceMotion: true, quality: "light", colours: "dark", hideTitles: true }), ["reduceMotion", "quality", "colours", "hideTitles"]);
    assert.deepEqual(nonDefault({ ...DEFAULTS, colours: "light" }), ["colours"]);
  });
  test("missing or invalid values count as the default", () => {
    assert.deepEqual(nonDefault({}), []);
    assert.deepEqual(nonDefault(undefined), []);
    assert.deepEqual(nonDefault({ quality: "ultra", hideTitles: null }), []);
  });
});

describe("writeSetting", () => {
  test("writes a valid value under its key and returns true", () => {
    const { m, set } = store();
    assert.equal(writeSetting(set, "quality", "light"), true);
    assert.equal(writeSetting(set, "reduceMotion", true), true);
    assert.deepEqual([...m], [[KEYS.quality, "light"], [KEYS.reduceMotion, true]]);
  });
  test("an invalid value is written as the default", () => {
    const { m, set } = store();
    assert.equal(writeSetting(set, "colours", "Dark"), true);
    assert.equal(writeSetting(set, "hideTitles", "true"), true);
    assert.equal(m.get(KEYS.colours), "auto");
    assert.equal(m.get(KEYS.hideTitles), false);
  });
  test("an unknown name writes nothing and returns false", () => {
    const { m, set } = store();
    for (const name of ["nope", "toString", "__proto__", "constructor", undefined]) assert.equal(writeSetting(set, name, true), false);
    assert.equal(m.size, 0);
  });
  test("what is written reads back", () => {
    const { get, set } = store();
    writeSetting(set, "colours", "light");
    assert.deepEqual(readSettings(get), { ...DEFAULTS, colours: "light" });
  });
});

describe("resetSettings", () => {
  test("writes null in exactly the four keys", () => {
    const writes = [];
    resetSettings((k, v) => writes.push([k, v]));
    assert.deepEqual(writes.sort(), Object.values(KEYS).map((k) => [k, null]).sort());
  });
  test("after a reset the store reads as the defaults and nothing is non-default", () => {
    const { m, get, set } = store({ [KEYS.reduceMotion]: true, [KEYS.quality]: "light", [KEYS.colours]: "dark", [KEYS.hideTitles]: true, other: 5 });
    resetSettings(set);
    assert.deepEqual(readSettings(get), DEFAULTS);
    assert.deepEqual(nonDefault(readSettings(get)), []);
    assert.equal(m.get("other"), 5);
  });
});
