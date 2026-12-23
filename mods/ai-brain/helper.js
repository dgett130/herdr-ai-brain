// How the panel starts ai-brain-helper, on any machine. The helper is the copy installed with the
// mod: appHome()/mods/<the mod's folder, ai-brain unless renamed>/ai-brain-helper (appHome() is
// ~/.config/herdr-app, or $HERDR_APP_HOME). import.meta carries no URL in Herdr, so the mod cannot ask where it was loaded
// from; `herdr-app check` on another folder still runs the installed helper.
//
// Which Python runs it is found at the first call and kept for the session:
//   Windows: a native Python 3.9+ (`py -3`, then `python`, then `python3`), else python3 in the
//            default WSL distribution (`wsl.exe -e`, no fixed -d), with the helper's path and HOME
//            (the Windows user folder, home(), i.e. USERPROFILE) converted by wslpath.
//   macOS, Linux: python3 (3.9+).
// Nothing found: calls reject with one readable sentence (the panel shows it), and the search runs
// again at most once a minute (RETRY), not at every call: Python installed later is picked up
// without restarting Herdr. The search is shared by the calls that start before it ends, and once
// found, later calls only run the program found.
//
// No import from "herdr" here: main.js passes exec, appHome, home and the platform in, so the
// pure parts below can be tried outside Herdr.

export const MOD = "ai-brain"; // the mod's usual folder; main.js passes the real one (deps.mod)
export const MIN_PYTHON = [3, 9];
// Prints "<major> <minor> <sys.platform>"; Python 2 understands it too, so it can be told apart.
export const PROBE = "import sys; print('%d %d %s' % (sys.version_info[0], sys.version_info[1], sys.platform))";
const PROBE_TIMEOUT = 15000;
const WSL_TIMEOUT = 60000; // a stopped distribution can take a while to start
const RUN_TIMEOUT = 60000;
export const RETRY = 60000; // after a failed search, the next one waits this long

export const isWindows = (platform) => platform === "windows" || platform === "win32";

// Where the installed helper is, with the platform's own separator. mod: the mod's folder under mods/.
export function helperPath(appHome, platform, mod = MOD) {
  const sep = isWindows(platform) ? "\\" : "/";
  return [appHome.replace(/[\\/]+$/, ""), "mods", mod || MOD, "ai-brain-helper"].join(sep);
}

// The native Pythons to try, in order: [program, arguments before the script].
export function nativeCandidates(platform) {
  return isWindows(platform) ? [["py", ["-3"]], ["python", []], ["python3", []]] : [["python3", []]];
}

// PROBE's output → { major, minor, platform }, or null when it is something else (a Store stub's
// message, an error).
export function parseProbe(stdout) {
  const m = /^(\d+) (\d+) (\S+)\s*$/.exec(String(stdout ?? "").trim());
  return m ? { major: Number(m[1]), minor: Number(m[2]), platform: m[3] } : null;
}

// A Python that can run the helper: 3.9 or newer and, on Windows, a Windows build (a Linux python3
// reached some other way could not open the Windows path).
export function usable(probe, platform) {
  if (!probe || probe.major !== MIN_PYTHON[0] || probe.minor < MIN_PYTHON[1]) return false;
  return !isWindows(platform) || probe.platform === "win32";
}

// The WSL detection's output: the helper's and HOME's Linux paths, then PROBE's line.
export function parseWsl(stdout) {
  const [helper, home, probe] = String(stdout ?? "").replace(/\r/g, "").trim().split("\n");
  return helper && home ? { helper, home, probe: parseProbe(probe) } : null;
}

// The command for one call: { command, args }.
export function invocation(runner, args) {
  if (runner.kind === "wsl") {
    return { command: "wsl.exe", args: ["-e", "env", `HOME=${runner.home}`, "python3", runner.helper, ...args] };
  }
  return { command: runner.command, args: [...runner.pre, runner.helper, ...args] };
}

export function notFound(platform, tried) {
  const want = `Python ${MIN_PYTHON.join(".")} or newer`;
  return isWindows(platform)
    ? `ai-brain-helper needs ${want}: none found (tried ${tried.join(", ")}). Install Python from python.org, or python3 in the default WSL distribution: the panel looks again within a minute.`
    : `ai-brain-helper needs ${want}: none found (tried ${tried.join(", ")}). Install python3: the panel looks again within a minute.`;
}

// Finds the Python, as a runner for invocation(). Rejects with notFound()'s sentence.
export async function detect({ exec, platform, appHome, home, mod }) {
  const helper = helperPath(appHome, platform, mod), tried = [];
  for (const [command, pre] of nativeCandidates(platform)) {
    tried.push([command, ...pre].join(" "));
    try {
      const r = await exec(command, [...pre, "-c", PROBE], { timeout: PROBE_TIMEOUT });
      if (r.code === 0 && usable(parseProbe(r.stdout), platform)) return { kind: "native", command, pre, helper };
    } catch {} // not installed: try the next one
  }
  if (isWindows(platform)) {
    tried.push("wsl.exe python3");
    try {
      // One start of WSL for all three answers; the paths go in as arguments, spaces and all.
      const script = 'wslpath -u "$1" && wslpath -u "$2" && python3 -c "$3"';
      const r = await exec("wsl.exe", ["-e", "sh", "-c", script, "sh", helper, home, PROBE], { timeout: WSL_TIMEOUT });
      const w = r.code === 0 ? parseWsl(r.stdout) : null;
      if (w && usable(w.probe, "linux")) return { kind: "wsl", helper: w.helper, home: w.home };
    } catch {}
  }
  throw new Error(notFound(platform, tried));
}

// memview(args) → the helper's stdout. Rejects with the helper's last line of error, or with the
// failed search's sentence (kept for RETRY ms, then the search runs again). deps.now: the clock.
export function createMemview(deps) {
  const now = deps.now ?? Date.now;
  let runner = null, failedAt = 0;
  return async function memview(args) {
    if (!runner || (failedAt && now() - failedAt >= RETRY)) {
      failedAt = 0;
      const search = (runner = detect(deps));
      search.catch(() => { if (runner === search) failedAt = now(); });
    }
    const { command, args: argv } = invocation(await runner, args);
    const r = await deps.exec(command, argv, { timeout: RUN_TIMEOUT });
    if (r.code !== 0) throw new Error((r.stderr || r.stdout || "ai-brain-helper failed").trim().split("\n").pop());
    return r.stdout;
  };
}
