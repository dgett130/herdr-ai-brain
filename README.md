<p align="center">
  <img src="assets/cover-1280x640.png" alt="AI Brain: see what your agents remember, live" width="100%">
</p>

# AI Brain

**See what your Claude Code agents remember: live, right beside your terminals.**

AI Brain is a panel for [Herdr](https://herdr.dev), the desktop app for terminals and agents. It reads
Claude Code's memory (the notes in `~/.claude/projects/<project>/memory/`) and draws it as a slowly turning
holographic brain. While your agents work, the notes they read and write light up, so you can watch your
memory being used.

<p align="center">
  <img src="assets/demo.gif" alt="A prompt, a read and a write light up the brain (demo data)" width="420">
</p>

## What it does

- **3D Brain.** Every memory note is a dot inside the hologram, linked to the notes it references. A dot's
  colour tells how long ago the note changed, from cream (today) to slate blue (months ago). Drag to turn the
  brain, scroll to zoom, and click a dot to read its note.
- **LIVE.** When a Claude Code session reads or writes a note, the note lights up in that session's colour,
  the glow runs along its links, and a short feed says what happened and which session did it. Each prompt
  gives `MEMORY.md`, which is always in the session's context, a soft halo.
- **Health.** A button in the header counts the problems in your notes and lists them:
  - broken links;
  - paths that no longer exist on this computer;
  - missing or weak descriptions;
  - anything that looks like a key or a token;
  - a `MEMORY.md` over (or near) its load limit, since Claude Code loads only its first 200 lines or 25 KB;
  - notes that `MEMORY.md` doesn't list, which Claude sees only if it opens them by chance.

  **Copy cleanup request** puts a ready-made message on the clipboard, for an agent to fix its own memory.
- **Read-only and local.** AI Brain never changes your memory and never touches the network.

![The AI Brain panel with its LIVE feed (demo data)](assets/panel.png)

## Requirements

- **[Herdr](https://herdr.dev)**, the desktop app.
- **[Claude Code](https://claude.com/claude-code)**, with at least one project that has memory notes.
- **Python 3.9 or newer**, used by a small helper (`ai-brain-helper`, standard library only) that reads the
  files.
  - Windows: a native Python (`py -3`, `python` or `python3`), or else `python3` in the default WSL
    distribution.
  - macOS and Linux: `python3`.

  The panel finds Python by itself and tells you if there is none.

Tested on Windows 11 (native Python and WSL) and on Linux (a Debian-based distribution under WSL). Not yet
tested on macOS: reports are welcome.

## Install

**With an agent.** In Herdr, ask an agent to add AI Brain from [herdr.dev/mods](https://herdr.dev/mods).
Herdr's guide tells it to read [RECIPE.md](RECIPE.md) and the files first, then copy `mods/ai-brain`.

**By hand.** Copy the folder `mods/ai-brain` into Herdr's mods folder, then check it.

macOS and Linux:

```sh
git clone https://github.com/dgett130/herdr-ai-brain
cp -r herdr-ai-brain/mods/ai-brain ~/.config/herdr-app/mods/
herdr-app check ~/.config/herdr-app/mods/ai-brain
```

Windows (PowerShell):

```powershell
git clone https://github.com/dgett130/herdr-ai-brain
Copy-Item -Recurse herdr-ai-brain\mods\ai-brain "$env:USERPROFILE\.config\herdr-app\mods\"
herdr-app check "$env:USERPROFILE\.config\herdr-app\mods\ai-brain"
```

With `HERDR_APP_HOME` set, the mods folder is `$HERDR_APP_HOME/mods`. If a mod called `ai-brain` is already
there, another folder name works too.

**Open it** beside a terminal, or in a tab of its own:

```sh
herdr-app do pane.split --direction right --mod ai-brain
herdr-app do tab.new --mod ai-brain
```

A layout can also place it as a block (`"mod": "ai-brain"`), or add an **AI Brain** button to the tab bar
that opens and closes the panel (`"mod": "ai-brain", "props": { "role": "toggle" }`). `props.pinned`, a list
of project names, shows those projects first in the picker.

The button works on the space you are looking at: each space opens and closes its own panel, so several can stay
open at once, and a panel you are not looking at rests.

## Using it

The header holds the project picker, the search, the Health button, the settings menu (⚙), refresh and close.

A panel shows the memory of the project its space works in: the one Claude Code uses for the folder of the first
terminal (the root of its git repository, if it is in one). Pick another in the picker and that space keeps it;
**This space**, at the top, goes back.

- **Click a dot** to read its note beside the brain (under it, in a narrow panel): its description, its
  references and the whole text. Click empty space to close it.
- **Drag** to turn the brain, **drag with the right button** to move it, **scroll** to zoom. **Fit** puts it
  back.
- **Search** lights the matching notes and filters Health.
- **Health** opens where a note does. Clicking an issue opens its note, and notes with an issue carry a red
  or yellow ring in the brain.
- **The legend** at the bottom explains the colours and the LIVE events, and folds away.

### Settings

In the ⚙ menu, kept for this computer:

- **Reduce motion**: no turning, pulsing or travelling dots.
- **Quality**: *Full*, or *Light* (fewer lines, half the frame rate) for slower machines. While the computer is
  busy, *Full* halves its frame rate by itself, then goes back to normal.
- **Colours**: *Auto* follows Herdr's theme; *Dark* and *Light* choose the brain's colours.
- **Hide session titles**: LIVE shows "Session 1, 2…" instead of the sessions' titles, for screen sharing.

### Commands

Each is `ai-brain.<command>` (with the folder's name instead, if you installed it under another one). Bind
it in Herdr's `keys.json`, or run `herdr-app do ai-brain.<command>`.

| Command | What it does |
|---|---|
| `fit`, `zoom-in`, `zoom-out` | Fit the brain, or zoom. |
| `legend` | Show or fold the legend. |
| `health` | Open or close Health. |
| `back`, `clear` | Close the open note. |
| `picker`, `next-agent`, `prev-agent`, `agent:<name>` | Choose the project. |
| `search:<text>`, `search-clear` | Search, or clear the search. |
| `refresh` | Read everything again. |
| `settings` | Open or close the settings menu. |
| `quality`, `quality:light`, `quality:full` | Switch the brain's quality. |
| `reduce-motion`, `hide-titles` | Switch these settings. |
| `colours:auto`, `colours:dark`, `colours:light` | Choose the colours. |
| `settings-reset` | Back to the default settings. |

## Privacy

- AI Brain reads **only files on this computer**: the memory notes, and Claude Code's session transcripts
  (`~/.claude/projects/<project>/*.jsonl`), to see which notes a session reads or writes.
- **Nothing leaves your computer**: no network, no telemetry.
- It writes only its own small cache, in `~/.cache/ai-brain/`.
- It shows the memory of the computer Herdr runs on; remote machines are not supported.

## Troubleshooting

- **"Python not found"**: install Python 3.9 or newer (or `python3` in your default WSL distribution, on
  Windows). The panel looks for it again within a minute, without restarting Herdr.
- **"live unavailable"** next to LIVE: the panel couldn't understand Claude Code's session transcripts. Their
  format isn't documented, so a Claude Code update can change it. The brain and Health keep working; the reason
  shown says what went wrong.
- **"No memory yet"**: no Claude Code project on this computer has memory notes so far.

## How it works

The panel (`mods/ai-brain/*.js`) is a Herdr mod. It runs `ai-brain-helper`, a Python script, to list the
projects, read the notes and their links, run the Health checks, and follow the session transcripts. The
helper reads the transcripts incrementally, from where it stopped, so LIVE stays cheap. [RECIPE.md](RECIPE.md)
describes everything in detail, as a brief to rebuild the mod from scratch.

## Development

- The mod is `mods/ai-brain/`; tests are in `tests/`, tools in `tools/`.
- Tests, from the repository's folder (fake data only):

  ```sh
  node --test tests/
  python3 -m unittest discover -s tests      # on Windows: py -3 -B -m unittest discover -s tests
  ```
- **Development mode**: an empty file named `.dev` in the installed mod's folder turns on the measuring and
  test commands (`debug`, `test-error`, `test-context`, `test-state:<state>`, `hit-top`, `grow:<px>`,
  `perf-dump`, `perf-reset`, `perf-clear`, `test-slow:<ms>`, `bench`, `gc-probe`, `force-shown`,
  `select-node`, `hover-node`, `width:<px>`, `health-open:<kind>`). Without it they are ignored. No reload
  needed; delete the file to turn it off.
- **Clean copy**: `tools/pack.ps1` copies only the files the panel needs from `mods/ai-brain/` into
  `dist/ai-brain/`. `herdr-app check` adds Herdr's editor files (`gpui-kit.d.ts`, `jsconfig.json`) to the
  folder it checks; they are not part of the mod.
- The version is in `mods/ai-brain/mod.json`.

## Credits and license

AI Brain is based on [Loci](https://github.com/homebodify/herdr-loci) (MIT), whose memory panel it started
from: see [NOTICE](NOTICE).

MIT: see [LICENSE](LICENSE).
