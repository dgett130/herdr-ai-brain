# AI Brain

A pane beside your terminals that shows what your Claude Code agents remember. It reads the memory notes
Claude Code keeps on this computer (`~/.claude/projects/<project>/memory/*.md`) and draws them as dots inside
a slowly turning orange hologram of a brain, linked as the notes link to each other. A **LIVE** box lights up
the notes your Claude Code sessions read or write right now, and **Health**, opened from a header button, flags
problems in the notes. An optional
**AI Brain** button in the tab bar opens and closes the pane. The panel is read-only and never touches the
network.

![AI Brain](preview.png)

## What you see

- **Pane**, background `canvas`. Content sits in cards (radius 10, 1px `border`, `background`) with 8px
  margins and gaps.
  - **Header, row 1** (30px), left to right:
    - the brain mark at 16px;
    - a project picker pill (28px, radius 7, 1px border, the name in medium weight, a 13px chevron);
    - a "this machine" pill (20px, radius 10, `selected`), gone below 640px;
    - a "Search memory" box (28px, radius 7, 72–260px wide);
    - the Health button (26px, radius 6, 1px border): a 13px warning triangle and the number of issues that
      are not low; triangle and border `#facc15` (border at 60%) when there are some, `muted` and `border`
      at 0; `selected` while Health is open;
    - 26px icon buttons: settings (gear), refresh, close.

    When the pane is narrow the search shrinks first, then the name, which keeps about 7 characters.
  - **Header, row 2** (30px), over a 1px border: the title "<project>'s memory", semibold. No tabs or
    switches.
  - **Body**: one card with the brain. A chosen note, or Health, adds a second card (only one at a time):
    beside the brain at equal width when the pane is 760px wide or more, else under it (brain 40%, card 60%).
- **Brain**:
  - The dots sit on a turning ellipsoid in perspective. Their radius grows with file length from 3.5 to 11
    units, never under 2.5px.
  - Behind them is a hologram: eight groups of circuit lines and ribbons in three depth bands (`#ff7a2a`,
    `#ff9a5c`, `#ffc79e` at 30/62/95%), with a soft pulsing orange light at the centre.
  - Dots are coloured by the note's age: under 12 h `#fff3c4`, 7 d `#ffb21e`, 30 d `#b8862f`, 90 d
    `#7c8696`, 180 d `#5b7a99`. They shrink and fade with age and with distance.
  - Links are curves, `#4fd8ff` at 17%, 1.1px.
- **Names**:
  - Which notes are named: the ones active in LIVE, `MEMORY`, and the 8 best-connected, only while they face
    you.
  - A name sits right, left, above or below its dot. If it would touch a name, a dot, the LIVE box or the
    edge, it is dropped, never cut.
- **LIVE box**, top left (10px in, at most 250px, `canvas` at 82%, 1px border, tiny text):
  - an 8px light, green (`#34d399`, light theme `#048c60`) while the transcripts are being read, else
    `muted`;
  - "LIVE";
  - "waiting for activity", or up to 3 rows. A row shows a dot, a name, "· now / 12 s / 3 min" and the
    note's path. The name is the session's title (else the first 4 characters of its id), or "read",
    "wrote", "new note" or "new link" when there is no session.
- **Legend** under the canvas:
  - Wide: two rows. Agents (one colour each, in order of arrival), Note age, File length; then Live events
    (read, written, new note, context · each prompt). Buttons ×, +, −, Fit (26px) sit on the right.
  - Below 480px, scaled with the font: tabs Age | Events, 50px high; Age also shows the agents' colours.
  - Folded: only "Legend + − Fit", bottom right.
- **Note card**:
  - A 44px header: a 10px kind dot (core `#f97316`, skills `#f5b84a`, external `#e6ddd1`), the path,
    "kind · 1.2 KB · N references" on one line, and ×.
  - Then the note's issues in a yellow box (`#facc15`, border 40%, fill 6%), its description on `chrome`,
    and up to 30 REFERENCES in `#f97316`.
  - Then the selectable markdown body, without frontmatter.
- **Health card**:
  - A 44px header: "Health" and ×.
  - Then "N high", "N medium", "N low" with 7px dots (`ansi1`, `#facc15`, `muted`), and a 26px
    "Copy cleanup request" button.
  - Then groups, in order: Possible secrets, MEMORY.md over its load limit, Broken links, Paths that no
    longer exist, Notes not listed in MEMORY.md, Missing or weak descriptions. Each row shows the path in
    monospace and the detail in muted text.
  - In the brain, notes with a high issue get a 1px `ansi1` ring, and medium ones a `#facc15` ring.
- **Project dropdown**: 320px wide, at most 460px tall, scrolls, 32px rows. It has "PINNED" and "OTHER
  PROJECTS" sections when some projects are pinned, else "PROJECTS".
- **Settings menu**: 292px, under the gear.
  - DISPLAY: Reduce motion (switch), Quality (Light | Full), Colours (Auto | Dark | Light).
  - PRIVACY: Hide session titles.
  - "Reset to defaults" appears once a setting differs from its default; the gear then shows a 6px orange
    dot. Switches are 28×16, orange when on.
- **Tab-bar button**, if the layout has one: a 26px pill, radius 6, the brain mark at 15px and "AI Brain"
  at 12px. It is `selected` while an AI Brain pane is open, `chrome` with `muted` text otherwise.

## How it behaves

- **Button**: when the layout places the panel (a node with id `ai-brain-panel`, or a block of this mod that
  isn't the button), it shows or hides that node. Otherwise it closes the open AI Brain pane, or splits the
  focused tab's first terminal to the right with a new one. A new unnamed pane is renamed "AI Brain". The
  header's × closes the pane, or hides the layout node.
- **Loading**:
  - When it appears, the panel lists the projects: pinned first, then by name.
  - It opens the project picked last (or the first) with one helper call.
  - It reads the pinned projects in the background, or the first three when none are pinned, so switching
    to them is instant.
  - While shown, it re-reads the project every 60 s. Refresh re-reads everything.
- **Brain**:
  - The dots' places come from a force simulation per group (repulsion, links pulling, a pull to the
    middle, no overlaps), folded onto the ellipsoid; they drift slowly.
  - It turns by itself at about 0.2 rad/s.
  - Dragging turns it, with the tilt limited. Right-drag pans. Scrolling zooms toward the pointer
    (0.4×–4×).
  - When a note fires, the brain turns toward it for 6 s, unless you dragged in the last 8 s.
  - Hovering a dot shows its path in a tag, draws its links in orange at 1.4px, and dims unrelated dots to
    30%.
  - Clicking a dot opens its note card (closing Health); clicking empty space closes it.
  - +, − and Fit zoom by 1.25× or 0.8×, or fit again.
- **LIVE**: while the panel is on screen, every 2 s the panel asks for what happened since its last call. The first
  call looks back 15 s.
  - A read or write lights the note in the session's colour. It rises in 0.3 s and fades over 7 s.
  - Linked notes glow orange at 60%. During the first 0.9 s, a 6px dot runs along each link.
  - A ring in the session's colour stays on the note for 5 minutes.
  - Events with no session come from file times. They use `#fbbf24` for read and `#34d399` for write.
  - A typed prompt gives `MEMORY.md` a soft halo for 1.5 s.
  - A write re-reads the project. A new note bursts over 4 s and a new link glows for 12 s; each adds a row.
  - The same note from the same session within 4 s gives one row. Rows fade over 10 minutes.
  - Sessions take colours in order of arrival: `#4fd8ff`, `#ff6bd6`, `#7dff9a`, `#c4a1ff`, `#ff9a5c`.
  - Switching project starts LIVE again: the old project's rows, lights and rings go.
- **Search**:
  - A note matches when its path and description contain every word typed.
  - Other dots drop to 30%, and Health keeps only the matches.
  - The box turns orange and shows "N files", in `ansi1` when there are none. Its × clears it.
- **Health**:
  - The button (or `health`) opens and closes it; it runs in the background after the project loads, and
    "Checking memory…" pulses meanwhile.
  - Clicking an issue opens its note in the card's place.
  - "Copy cleanup request" copies a ready-made request for an agent to fix its own memory. The button
    reads "Copied" for 2.5 s.
- **Settings**, kept for this computer:
  - Reduce motion stops the turning, drifting, travelling dots and growing rings; rings keep a fixed size
    and fade.
  - Light quality draws a lighter hologram at half the frame rate.
  - Full quality slows down by itself while the computer is busy: the same drawing at half the frame rate,
    turning as fast. It starts after 5 renders over 20 ms within 2 s, or one interrupted by Herdr, and ends
    after 10 s without either. The only sign is Quality's second line in the menu, in the foreground colour:
    "Slowed down: the computer is busy".
  - Colours: Auto follows Herdr's theme. Dark or Light change only the canvas. If that is the opposite of
    Herdr's theme, the canvas paints its own background (`#111720` or `#fcfcfd`).
  - Hide session titles shows "Session 1, 2…" and "titles hidden".
- **States**, over a faint orange brain silhouette:
  - "No memory yet" (no project has notes).
  - "Reading memory…" with three pulsing orange dots, still under Reduce motion.
  - "Python not found" with the platform's install hint, a check command (`py -3 --version` or
    `python3 --version`) and Retry.
  - "Couldn't read memory" with the last 5 lines of the error (plus a count of earlier lines), Retry and
    Copy details.
  - LIVE unavailable: a grey light and "live unavailable · <reason>".
- **Pausing**: it animates only while the pane is in the tab on screen, not behind a zoomed pane. Off screen
  it asks the helper
  nothing (no LIVE, no 60 s refresh); back on screen, LIVE looks back 15 s.

## Built from

- **Placing it**: run `herdr-app do pane.split --direction right --mod ai-brain` or `tab.new --mod
  ai-brain`, or add a layout block `"mod": "ai-brain"`. The tab-bar button is a block with
  `props: {role: "toggle"}`; `props.side: "left"` pads it left (10px), otherwise it is padded right (6px).
  `props.pinned` lists project names to show first.
- **One panel per space**: the button opens the panel in the tab on screen, beside its first terminal, passing
  `props: {space, tab}`, and gives the keyboard back to the pane that had it. It closes that tab's panel only; a
  panel in another tab of the same space moves here. It is lit when the tab on screen has the panel.
  - The project: the one picked by hand for that space, else the helper's `where` for the folder of the first
    terminal in the panel's tab (then in the space, then the space's folder). It is looked up again when that
    folder has changed for 2 s. A project without notes shows the empty state, never another project.
  - The picker starts with THIS SPACE, which removes the choice made by hand.
  - Not followed: Claude Code's `autoMemoryDirectory` and `CLAUDE_CODE_PROJECT_DIR_NAME`, which keep the memory
    elsewhere.
  - A panel placed by the layout is one for every space and shows the project picked last.
- **Mod** `mods/ai-brain/`, `mod.json` `{"place":"none","title":"AI Brain","focusable":true,"version":"1.1.0"}`:
  - `main.js`: the view and both roles;
  - `force.js`: groups packed on a flattened spiral, biggest in the middle, and the simulation that places
    the dots before they are folded onto the brain;
  - `labels.js`: names;
  - `palette.js`: DARK/LIGHT palettes, with Auto from the luminance of `theme().canvas`;
  - `legend.js`, `settings.js`, `states.js`: drawing only;
  - `settings-store.js`: shared keys `aiBrain.reduceMotion.v1`, `.quality.v1`, `.colours.v1`,
    `.hideTitles.v1`;
  - `main.js` also keeps `aiBrain.spaces.v1` (`{space id: project id}`, picked by hand), `.agent.v1` (picked last, in a
    panel placed by the layout) and `.legend.v1`;
  - `panel-logic.js`: pure decisions;
  - `helper.js`: finds Python;
  - icons `icons/*.svg` (16×16 viewBox, `currentColor`).
- **Commands** `ai-brain.<command>` (for `keys.json` or `herdr-app do`): `fit`, `zoom-in`, `zoom-out`,
  `legend`, `health` (opens or closes Health), `clear` (or `back`), `picker`, `next-agent`,
  `prev-agent`, `agent:<name>`, `search:<text>`, `search-clear`, `refresh`, `settings`,
  `quality[:light|full]`, `reduce-motion`, `hide-titles`, `colours:auto|dark|light`, `settings-reset`.
- **Herdr**:
  - App calls: `exec`, `run("pane.split"|"pane.close"|"pane.focus"|"pane.rename"|"layout.toggle"|"layout.hide")`, `panes()`,
    `spaces()`, `focused()`, `layout()`, `window()`, `props()`, `shared`/`setShared`, `theme()`, `settings()`
    (`ui_font_size`, `font_family`, `zoom`), `nextCommand()`, `appHome()`, `home()`, `readTextFile`.
  - From gpui: `PathBuilder` + `window.paint_path` for lines, `TextView.markdown`, and `InputState`/`Input`.
  - Events: `on_scroll_wheel`, `on_mouse_down/move/up` (left and right), `on_hover`, `on_mouse_down_out`,
    `on_size_change`, `cx.write_to_clipboard`.
  - Timers: 33 ms (animation), 500 ms (shown?), 2 s (LIVE), 60 s (refresh).
- **Python**: `helper.js` finds it once per session.
  - Windows: it tries `py -3`, `python`, then `python3`. Each must be 3.9+ and a `win32` build.
  - Windows fallback: `wsl.exe -e sh -c 'wslpath -u "$1" && wslpath -u "$2" && python3 -c "$3"'` on the
    default distribution. Calls then go through `wsl.exe -e env HOME=<WSL home> python3 <helper> …`.
  - macOS and Linux: `python3`.
  - Timeouts: 15 s per probe; 60 s for WSL and for each call.
  - A failed search is retried after 60 s at the earliest.
- **Helper** `ai-brain-helper` (Python 3.9+ stdlib, at `appHome()/mods/<folder>/`): it prints JSON. An
  error exits non-zero, and the panel shows the last line.
  - `agents`: `[{id: "claude-<folder>", name, kind}]` for project folders whose `memory/` has a `.md`. The
    name is the last part of the sessions' working folder, taken from a transcript's `cwd` and cached; it is
    "home" for the user folder, or else rebuilt from the folder name.
  - `where <folder>`: `{id, name, has}`, the project whose memory a session in that folder uses: the root of its git
    repository (a worktree counts as its repository), else the folder itself. `has`: it has notes.
  - `overview <id>`: `{tree: {files: [{path, size, description, mtime, core}]}, graph: {nodes: [{path,
    kind, group, size, label}], edges: [[a, b]]}}`. Edges come from `[[wiki links]]` and markdown links to
    `.md` files, resolved against the file or the root.
  - `health <id>`: `{issues: [{kind, severity, path, detail}]}`. Kinds: `secret`, `index-size`,
    `broken-ref`, `missing-path`, `unindexed`, `format`.
  - `read <id> <path>`: raw text, refused outside the memory folder.
  - `pulse <id> <since>`: `{now, events: [{path, t, op: read|write|context, agent, echo?}], titles, live:
    {ok, reason?}}`.
- **How `pulse` finds events**:
  - Writes come from `.md` file times.
  - The project's transcripts `~/.claude/projects/<project>/*.jsonl` give the rest. In assistant tool calls
    naming `/projects/<project>/memory/<note>.md`, `Read` is a read, `Edit`/`Write`/`MultiEdit` are
    writes, and any other tool is a read. Attachment lines are reads, except `edited_text_file`.
  - A typed prompt is a `context` event on `MEMORY.md`.
  - The session is the file name's first 8 characters; titles come from `ai-title` lines.
  - Reading is incremental, with offsets in `~/.cache/ai-brain/pulse-<project>.json`. A first look reads
    the last 400 KB only.

## Watch out

- **Programs and files**:
  - It runs Python, or `wsl.exe`.
  - It reads `~/.claude/projects` (notes and session transcripts) and writes only `~/.cache/ai-brain/`.
  - No network.
  - Under WSL, `HOME` is the Windows user folder through `wslpath`, so the same `~/.claude` is read.
- **Any folder name**: Herdr renames a mod whose name is taken. The panel reads its folder from the module's
  own path (an `Error().stack` matched against `mods/<folder>/main.js`, `ai-brain` if none) and uses it for
  the icon paths, the helper's path, its panes and its commands (`<folder>.<command>`).
- **Widths are measured**: a pane opened by `pane.split` has no layout size, so the side-by-side choice,
  the narrow header and the legend use the panel's measured width (`on_size_change`, divided by Herdr's
  zoom); the layout node's width only stands in before the first measure.
- **Render time**: Herdr interrupts a render after about 50 ms, and no catch sees it. So the hologram's
  paths are built in the 33 ms timer from a fixed seed, half the groups per tick; render only paints them.
- **Herdr's zoom**: `settings.zoom` scales drawing but not `on_size_change` sizes or pointer positions.
  Divide those by it.
- **Colours**: write alpha as two hex digits after `#rrggbb`, clamped to 0–1. A NaN gives a colour Herdr
  cannot draw.
- **Transcripts are undocumented**: every assumption about them is in the helper's `transcript_line`.
  LIVE turns off, with a reason, after 20 non-JSON lines in a row or 5 user, assistant or attachment lines
  without a timestamp.
- **One write, one row**: a session's write arrives twice, from the transcript (stamped before the file
  changes) and from the file time. The helper marks the file time `echo` with that session (`mark_echoes`:
  from 5 s before to 5 min after the session's write); the panel re-reads the project for it but adds no row.
  A file time that comes first, with no session yet, has its row taken over by the session's write within
  10 s.
- **Health limits**: `MEMORY.md` over 200 lines or 25 KB is high; over 140 lines or 20 KB is low.
  Frontmatter and block HTML comments don't count.
- **Development mode**: a `.dev` file in the mod folder enables measuring and test commands (`debug`,
  `test-state:<state>`, `perf-dump`, `select-node`…). Without it they are ignored.
- **Old key**: the panel copies one old Loci key (the project picked) once. A fresh build can skip that.
- **`herdr-app check` writes files**: it adds `gpui-kit.d.ts` and `jsconfig.json` to the folder it checks.
  Keep them out of a shared copy.

## Done when

- `herdr-app check mods/ai-brain` passes. `python3 mods/ai-brain/ai-brain-helper agents` (`py -3` on
  Windows) prints the projects with memory notes as JSON.
- The `pane.split --mod ai-brain` command opens a pane named "AI Brain" with the picker, search, Health
  button, gear, refresh and close, and the turning hologram with age-coloured dots. A toggle block opens and
  closes it, and shows `selected` while it is open.
- Dragging turns the brain, Reduce motion stops it. Hovering dims unrelated dots and shows the path.
  Clicking a dot opens its note card; clicking empty space closes it.
- With a Claude Code session in that project, a note it reads lights up within about 2 s and gets a LIVE
  row with the session's title. Hide session titles changes the title to "Session 1".
- Search dims non-matching dots and shortens Health. The Health button shows the count, opens Health in
  the second card, flagged dots carry rings, and "Copy cleanup request" fills the clipboard.
- With no Python, the panel shows "Python not found". Retry finds Python installed later, within a minute.
- `node --test tests/` and `python3 -m unittest discover -s tests` pass.
