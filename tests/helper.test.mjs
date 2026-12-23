// Tests for helper.js (how the panel starts ai-brain-helper). Run from the mod's folder:
//   node --test tests/helper.test.mjs
// The pure parts and the search run everywhere, with a fake exec. The "real" tests use this
// machine's programs through Node's child_process (as Herdr's exec would) and skip themselves
// when the machine lacks them: a native Python 3.9+, or (Windows) python3 in the default WSL
// distribution. Their folders are made in the system's temp folder, with spaces in the names,
// and removed at the end.
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, mkdirSync, copyFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as H from "../mods/ai-brain/helper.js";

const PLATFORM = process.platform === "win32" ? "windows" : process.platform === "darwin" ? "macos" : process.platform;

// Herdr's exec, as Node can do it: resolves { code, stdout, stderr }, rejects when the program can't start.
const realExec = (cmd, args, opts = {}) => new Promise((res, rej) => {
  execFile(cmd, args, { timeout: opts.timeout ?? 30000, windowsHide: true, maxBuffer: 8 << 20 }, (err, stdout, stderr) => {
    if (err && typeof err.code !== "number") return rej(err);
    res({ code: err ? err.code : 0, stdout, stderr });
  });
});
const ok = (stdout) => Promise.resolve({ code: 0, stdout, stderr: "" });
const missing = () => Promise.reject(new Error("program not found"));

// ---- pure parts

test("helperPath uses appHome and the platform's separator", () => {
  assert.equal(H.helperPath("C:\\Users\\x\\.config\\herdr-app", "windows"), "C:\\Users\\x\\.config\\herdr-app\\mods\\ai-brain\\ai-brain-helper");
  assert.equal(H.helperPath("/home/x/.config/herdr-app/", "linux"), "/home/x/.config/herdr-app/mods/ai-brain/ai-brain-helper");
  // Installed under another name (Herdr renames a mod whose name is taken): the helper is in that folder.
  assert.equal(H.helperPath("/home/x/.config/herdr-app", "linux", "ai-brain-2"), "/home/x/.config/herdr-app/mods/ai-brain-2/ai-brain-helper");
  assert.equal(H.helperPath("/home/x/.config/herdr-app", "linux", ""), "/home/x/.config/herdr-app/mods/ai-brain/ai-brain-helper");
});

test("candidate order", () => {
  assert.deepEqual(H.nativeCandidates("windows"), [["py", ["-3"]], ["python", []], ["python3", []]]);
  assert.deepEqual(H.nativeCandidates("macos"), [["python3", []]]);
  assert.deepEqual(H.nativeCandidates("linux"), [["python3", []]]);
});

test("parseProbe and usable", () => {
  assert.deepEqual(H.parseProbe("3 12 win32\r\n"), { major: 3, minor: 12, platform: "win32" });
  assert.equal(H.parseProbe("Python was not found; run without arguments to install from the Microsoft Store"), null);
  assert.equal(H.usable(H.parseProbe("3 9 win32"), "windows"), true);
  assert.equal(H.usable(H.parseProbe("3 8 win32"), "windows"), false);
  assert.equal(H.usable(H.parseProbe("2 7 win32"), "windows"), false);
  assert.equal(H.usable(H.parseProbe("4 0 win32"), "windows"), false);
  assert.equal(H.usable(H.parseProbe("3 12 linux"), "windows"), false); // a Linux python seen from Windows
  assert.equal(H.usable(H.parseProbe("3 12 cygwin"), "windows"), false);
  assert.equal(H.usable(H.parseProbe("3 12 darwin"), "macos"), true);
  assert.equal(H.usable(null, "linux"), false);
});

test("parseWsl", () => {
  assert.deepEqual(H.parseWsl("/mnt/c/a b/h\r\n/mnt/c/Users/x\n3 11 linux\n"),
    { helper: "/mnt/c/a b/h", home: "/mnt/c/Users/x", probe: { major: 3, minor: 11, platform: "linux" } });
  assert.equal(H.parseWsl(""), null);
});

test("invocation", () => {
  assert.deepEqual(H.invocation({ kind: "native", command: "py", pre: ["-3"], helper: "C:\\h" }, ["pulse", "a"]),
    { command: "py", args: ["-3", "C:\\h", "pulse", "a"] });
  assert.deepEqual(H.invocation({ kind: "wsl", helper: "/mnt/c/a b/h", home: "/mnt/c/Users/x" }, ["read", "id", "p q.md"]),
    { command: "wsl.exe", args: ["-e", "env", "HOME=/mnt/c/Users/x", "python3", "/mnt/c/a b/h", "read", "id", "p q.md"] });
});

// ---- the search, with a fake exec

test("Windows: skips missing programs and the Store stub, takes the first good Python", async () => {
  const calls = [];
  const exec = (c) => {
    calls.push(c);
    if (c === "python") return Promise.resolve({ code: 9009, stdout: "", stderr: "Python was not found" });
    if (c === "python3") return ok("3 10 win32\n");
    return missing();
  };
  const r = await H.detect({ exec, platform: "windows", appHome: "C:\\A", home: "C:\\U" });
  assert.deepEqual(r, { kind: "native", command: "python3", pre: [], helper: "C:\\A\\mods\\ai-brain\\ai-brain-helper" });
  assert.deepEqual(calls, ["py", "python", "python3"]);
});

test("Windows: an old Python is not enough, falls back to the default WSL distribution", async () => {
  const exec = (c, a) => c === "py" ? ok("3 6 win32")
    : c === "wsl.exe" && a[0] === "-e" && !a.includes("-d") ? ok("/mnt/c/A/mods/ai-brain/ai-brain-helper\n/mnt/c/U\n3 12 linux\n") : missing();
  assert.deepEqual(await H.detect({ exec, platform: "windows", appHome: "C:\\A", home: "C:\\U" }),
    { kind: "wsl", helper: "/mnt/c/A/mods/ai-brain/ai-brain-helper", home: "/mnt/c/U" });
});

test("nothing found: one readable sentence", async () => {
  await assert.rejects(H.detect({ exec: missing, platform: "windows", appHome: "C:\\A", home: "C:\\U" }),
    { message: "ai-brain-helper needs Python 3.9 or newer: none found (tried py -3, python, python3, wsl.exe python3). Install Python from python.org, or python3 in the default WSL distribution: the panel looks again within a minute." });
  await assert.rejects(H.detect({ exec: missing, platform: "linux", appHome: "/a", home: "/u" }),
    { message: "ai-brain-helper needs Python 3.9 or newer: none found (tried python3). Install python3: the panel looks again within a minute." });
});

test("found once, shared by the calls that start together; later calls do not search", async () => {
  let probes = 0, runs = 0;
  const exec = async (c, a) => {
    if (a.includes(H.PROBE)) { probes++; await new Promise((r) => setTimeout(r, 20)); return { code: 0, stdout: "3 12 darwin", stderr: "" }; }
    runs++; return { code: 0, stdout: a.at(-1), stderr: "" };
  };
  const memview = H.createMemview({ exec, platform: "macos", appHome: "/a", home: "/u" });
  assert.deepEqual(await Promise.all([memview(["agents"]), memview(["pulse"])]), ["agents", "pulse"]);
  await memview(["version"]);
  assert.equal(probes, 1);
  assert.equal(runs, 3);
});

test("a failed search is tried again at most once a minute, and Python installed later is found", async () => {
  let clock = 1000, installed = false, probes = 0;
  const exec = async (c, a) => {
    if (a.includes(H.PROBE)) { probes++; if (!installed) throw new Error("program not found"); return { code: 0, stdout: "3 12 linux", stderr: "" }; }
    return { code: 0, stdout: "ran " + a.at(-1), stderr: "" };
  };
  const memview = H.createMemview({ exec, platform: "linux", appHome: "/a", home: "/u", now: () => clock });
  await assert.rejects(Promise.all([memview(["agents"]), memview(["pulse"])]), /none found/);
  assert.equal(probes, 1);
  clock += 2000; await assert.rejects(memview(["pulse"]), /none found/);       // pulse, 2 s later
  clock += H.RETRY - 2001; await assert.rejects(memview(["pulse"]), /none found/); // just under a minute
  assert.equal(probes, 1);
  installed = true;
  clock += 1; assert.equal(await memview(["pulse"]), "ran pulse");           // a minute: searched again
  assert.equal(probes, 2);
  clock += 10 * H.RETRY; assert.equal(await memview(["agents"]), "ran agents"); // found: no more searches
  assert.equal(probes, 2);
});

test("a helper error arrives as its last line", async () => {
  const exec = async (c, a) => a.includes(H.PROBE) ? { code: 0, stdout: "3 12 linux", stderr: "" }
    : { code: 1, stdout: "", stderr: "Traceback\n  ...\nValueError: bad agent\n" };
  await assert.rejects(H.createMemview({ exec, platform: "linux", appHome: "/a", home: "/u" })(["read"]), { message: "ValueError: bad agent" });
});

// ---- this machine, each branch: a copy of ai-brain-helper in a temp folder with spaces

describe("real", () => {
  let TMP, APP, HOME, hasNative = false, hasWsl = false;
  before(async () => {
    TMP = mkdtempSync(join(tmpdir(), "ai brain helper "));
    APP = join(TMP, "app home"); HOME = join(TMP, "fake home");
    mkdirSync(join(APP, "mods", H.MOD), { recursive: true });
    mkdirSync(HOME);
    copyFileSync(fileURLToPath(new URL("../mods/ai-brain/ai-brain-helper", import.meta.url)), H.helperPath(APP, PLATFORM));
    const nativeOnly = (c, a, o) => c === "wsl.exe" ? missing() : realExec(c, a, o);
    hasNative = await H.detect({ exec: nativeOnly, platform: PLATFORM, appHome: APP, home: HOME }).then(() => true, () => false);
    hasWsl = PLATFORM === "windows" && (await realExec("wsl.exe", ["-e", "python3", "-c", H.PROBE]).then((r) => H.usable(H.parseProbe(r.stdout), "linux"), () => false));
  });
  after(() => { if (TMP) rmSync(TMP, { recursive: true, force: true }); });

  test("a native Python runs the helper (`version`)", async (t) => {
    if (!hasNative) return t.skip("no native Python 3.9+ here");
    const deps = { exec: realExec, platform: PLATFORM, appHome: APP, home: HOME };
    const r = await H.detect(deps);
    assert.equal(r.kind, "native");
    assert.equal(r.helper, H.helperPath(APP, PLATFORM));
    assert.match((await H.createMemview(deps)(["version"])).trim(), /^\d+\.\d+\.\d+$/);
  });

  test("without a native Python, the default WSL distribution runs it, spaces and all", async (t) => {
    if (!hasWsl) return t.skip("not Windows, or no python3 in the default WSL distribution");
    const wslOnly = (c, a, o) => c === "wsl.exe" ? realExec(c, a, o) : missing();
    const deps = { exec: wslOnly, platform: "windows", appHome: APP, home: HOME };
    const r = await H.detect(deps);
    assert.equal(r.kind, "wsl");
    assert.match(r.helper, /^\/.*\/app home\/mods\/ai-brain\/ai-brain-helper$/);
    assert.match(r.home, /^\/.*\/fake home$/);
    assert.match((await H.createMemview(deps)(["version"])).trim(), /^\d+\.\d+\.\d+$/);
    // HOME reaches the helper's Python as it is.
    const home = await realExec("wsl.exe", ["-e", "env", `HOME=${r.home}`, "python3", "-c", "import os; print(os.path.expanduser('~'))"]);
    assert.equal(home.stdout.trim(), r.home);
  });

  test("no program found, the sentence comes back", async () => {
    const exec = (c, a, o) => realExec(`${c}-not-installed-xyz`, a, o);
    await assert.rejects(H.detect({ exec, platform: PLATFORM, appHome: APP, home: HOME }), /none found/);
  });
});
