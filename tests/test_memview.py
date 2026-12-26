"""Tests for ai-brain-helper, the panel's helper. Standard library only:

    python -B -m unittest discover -s tests       (from the mod's folder; Windows, Linux, WSL, macOS)

Every transcript here is fake, written by the tests: never copy lines of real transcripts.
"""
import importlib.machinery
import importlib.util
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import unittest
from unittest import mock
from datetime import datetime, timezone

HELPER = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "mods", "ai-brain", "ai-brain-helper")


def load_helper():
    sys.dont_write_bytecode = True  # no __pycache__ next to the helper, in the mod's folder
    loader = importlib.machinery.SourceFileLoader("ai_brain_helper", HELPER)
    spec = importlib.util.spec_from_loader("ai_brain_helper", loader)
    mod = importlib.util.module_from_spec(spec)
    loader.exec_module(mod)
    return mod


mv = load_helper()

# --- fake transcript lines -----------------------------------------------------------------
FOLDER = "C--Users-someone-Work-demo-app"
MARKER = "/projects/" + FOLDER + "/memory/"
WIN_MEM = "C:\\Users\\someone\\.claude\\projects\\" + FOLDER + "\\memory\\"
POSIX_MEM = "/home/someone/.claude/projects/" + FOLDER + "/memory/"


def iso(t):
    # Milliseconds, as Claude Code writes them: a line stamped at "now" may read as just before it.
    return datetime.fromtimestamp(t, timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def line(obj):
    return json.dumps(obj)


def base(kind, t, **extra):
    obj = {"parentUuid": None, "isSidechain": False, "type": kind, "uuid": "u-%f" % t,
           "timestamp": iso(t), "cwd": "C:\\Users\\someone\\Work\\demo-app", "sessionId": "s1", "version": "2.0.0"}
    obj.update(extra)
    return obj


def tool_call(t, name, inp):
    return line(base("assistant", t, message={"role": "assistant", "content": [
        {"type": "thinking", "thinking": "..."},
        {"type": "tool_use", "id": "toolu_1", "name": name, "input": inp}]}))


def prompt(t, text="please look at the notes", **flags):
    return line(base("user", t, message={"role": "user", "content": text}, **flags))


def tool_output(t, text):
    return line(base("user", t, message={"role": "user", "content": [
        {"type": "tool_result", "tool_use_id": "toolu_1", "content": text}]}, toolUseResult={"stdout": text}))


def attachment(t, att):
    return line(base("attachment", t, attachment=att))


def service(kind, **fields):
    return line(dict({"type": kind, "sessionId": "s1"}, **fields))


class TranscriptLineTest(unittest.TestCase):
    """Every kind of line, through the one function that reads the format."""

    def hits(self, raw):
        return mv.transcript_line(raw, MARKER)["hits"]

    def test_read_tool_windows_and_posix_paths(self):
        self.assertEqual(self.hits(tool_call(1, "Read", {"file_path": WIN_MEM + "notes.md"})), [("notes.md", "read")])
        self.assertEqual(self.hits(tool_call(1, "Read", {"file_path": POSIX_MEM + "notes.md"})), [("notes.md", "read")])
        mixed = "C:\\Users\\someone/.claude/projects/" + FOLDER + "/memory/notes.md"
        self.assertEqual(self.hits(tool_call(1, "Read", {"file_path": mixed})), [("notes.md", "read")])

    def test_write_tools(self):
        for name in ("Edit", "Write", "MultiEdit"):
            self.assertEqual(self.hits(tool_call(1, name, {"file_path": WIN_MEM + "a.md"})), [("a.md", "write")], name)

    def test_other_tool_input_is_a_read(self):
        raw = tool_call(1, "Bash", {"command": "cat '" + POSIX_MEM + "b_note.md' && cat " + POSIX_MEM + "c-note.md"})
        self.assertEqual(sorted(self.hits(raw)), [("b_note.md", "read"), ("c-note.md", "read")])

    def test_same_path_twice_counts_once(self):
        raw = tool_call(1, "Grep", {"pattern": "x", "path": POSIX_MEM + "a.md", "glob": POSIX_MEM + "a.md"})
        self.assertEqual(self.hits(raw), [("a.md", "read")])

    def test_other_project_and_non_md_do_not_count(self):
        other = "/home/someone/.claude/projects/C--Users-someone-Work-other/memory/a.md"
        self.assertEqual(self.hits(tool_call(1, "Read", {"file_path": other})), [])
        self.assertEqual(self.hits(tool_call(1, "Read", {"file_path": POSIX_MEM + "data.json"})), [])

    def test_assistant_text_does_not_count(self):
        raw = line(base("assistant", 1, message={"role": "assistant", "content": [{"type": "text", "text": POSIX_MEM + "a.md"}]}))
        self.assertEqual(self.hits(raw), [])

    def test_attachment_is_a_read_except_edited_text_file(self):
        self.assertEqual(self.hits(attachment(1, {"type": "nested_memory", "path": WIN_MEM + "a.md", "content": "x"})),
                         [("a.md", "read")])
        self.assertEqual(self.hits(attachment(1, {"type": "edited_text_file", "filename": WIN_MEM + "a.md", "snippet": "x"})), [])

    def test_service_lines_do_not_count(self):
        self.assertEqual(self.hits(tool_output(1, "read " + POSIX_MEM + "a.md")), [])
        self.assertEqual(self.hits(service("file-history-snapshot", snapshot={"trackedFileBackups": {WIN_MEM + "a.md": {}}})), [])
        self.assertEqual(self.hits(prompt(1, "what is in " + POSIX_MEM + "a.md?")), [])

    def test_typed_prompt(self):
        self.assertTrue(mv.transcript_line(prompt(1), MARKER)["prompt"])
        blocks = line(base("user", 1, message={"role": "user", "content": [{"type": "text", "text": "hello"}]}))
        self.assertTrue(mv.transcript_line(blocks, MARKER)["prompt"])

    def test_not_typed_prompts(self):
        for raw in (prompt(1, isMeta=True), prompt(1, isSidechain=True), prompt(1, isCompactSummary=True),
                    prompt(1, "<command-name>/clear</command-name>"), prompt(1, "   "), tool_output(1, "ok")):
            self.assertFalse(mv.transcript_line(raw, MARKER)["prompt"], raw)

    def test_title_time_cwd(self):
        info = mv.transcript_line(service("ai-title", aiTitle="Fix the login page"), MARKER)
        self.assertEqual((info["title"], info["ts"], info["type"]), ("Fix the login page", None, "ai-title"))
        info = mv.transcript_line(prompt(1700000000.25), MARKER)
        self.assertAlmostEqual(info["ts"], 1700000000.25, places=3)
        self.assertEqual(info["cwd"], "C:\\Users\\someone\\Work\\demo-app")

    def test_not_json(self):
        for raw in ("not json", "[1, 2]", '{"type": "user", "timest', b"\xff\xfe{"):
            info = mv.transcript_line(raw, MARKER)
            self.assertFalse(info["json"])
            self.assertEqual(info["hits"], [])


class PulseTest(unittest.TestCase):
    """LIVE: incremental reading, its state on disk, and the events it returns."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.proj = os.path.join(self.tmp, "projects", FOLDER)
        self.mem = os.path.join(self.proj, "memory")
        os.makedirs(self.mem)
        with open(os.path.join(self.mem, "MEMORY.md"), "w") as f:
            f.write("- [A](a.md)\n")
        old_mtime = time.time() - 3600
        os.utime(os.path.join(self.mem, "MEMORY.md"), (old_mtime, old_mtime))
        self.agent = {"id": "claude-" + FOLDER, "dir": self.mem}
        self.log = os.path.join(self.proj, "abcdef12-0000-0000-0000-000000000000.jsonl")
        for name, value in (("CACHE", os.path.join(self.tmp, "cache")), ("PULSE_TAIL", mv.PULSE_TAIL),
                            ("PULSE_CATCH_UP", mv.PULSE_CATCH_UP)):
            self.addCleanup(setattr, mv, name, getattr(mv, name))
        mv.CACHE = os.path.join(self.tmp, "cache")

    def append(self, *lines, end="\n"):
        with open(self.log, "a", encoding="utf-8", newline="") as f:
            f.write("".join(l + "\n" for l in lines[:-1]) + lines[-1] + end)

    def state(self):
        with open(os.path.join(mv.CACHE, "pulse-" + FOLDER + ".json"), encoding="utf-8") as f:
            return json.load(f)

    def ops(self, r):
        return [(e["path"], e["op"]) for e in r["events"]]

    def test_events_and_titles(self):
        t = time.time()
        self.append(service("ai-title", aiTitle="Demo session"), prompt(t - 5),
                    tool_call(t - 4, "Read", {"file_path": WIN_MEM + "a.md"}), tool_call(t - 3, "Edit", {"file_path": WIN_MEM + "b.md"}),
                    attachment(t - 2, {"type": "nested_memory", "path": WIN_MEM + "c.md"}))
        r = mv.pulse(self.agent, t - 15)
        self.assertEqual(self.ops(r), [("MEMORY.md", "context"), ("a.md", "read"), ("b.md", "write"), ("c.md", "read")])
        self.assertEqual(r["titles"], {"abcdef12": "Demo session"})
        self.assertEqual({e["agent"] for e in r["events"]}, {"abcdef12"})
        self.assertEqual(r["live"], {"ok": True})
        self.assertEqual(set(r), {"now", "events", "titles", "live"})

    def test_context_only_with_an_index(self):
        os.remove(os.path.join(self.mem, "MEMORY.md"))
        t = time.time()
        self.append(prompt(t - 2))
        self.assertEqual(mv.pulse(self.agent, t - 15)["events"], [])

    def test_write_from_file_time(self):
        t = time.time()
        with open(os.path.join(self.mem, "new.md"), "w") as f:
            f.write("x")
        self.assertIn(("new.md", "write"), self.ops(mv.pulse(self.agent, t - 15)))

    def test_a_session_write_and_its_file_time_are_one_write(self):
        t = time.time()
        self.append(tool_call(t - 3, "Edit", {"file_path": WIN_MEM + "b.md"}))
        with open(os.path.join(self.mem, "b.md"), "w") as f:
            f.write("x")
        r = mv.pulse(self.agent, t - 15)
        writes = [e for e in r["events"] if e["path"] == "b.md"]
        self.assertEqual(len(writes), 2)
        self.assertEqual([e.get("echo", False) for e in writes].count(True), 1)
        self.assertEqual({e["agent"] for e in writes}, {"abcdef12"})
        # The file time arriving in a later call is still that session's write.
        r2 = mv.pulse(self.agent, r["now"])
        self.assertEqual(r2["events"], [])
        later = time.time() + 1
        os.utime(os.path.join(self.mem, "b.md"), (later, later))
        r3 = mv.pulse(self.agent, r2["now"])
        self.assertEqual([(e["path"], e["agent"], e.get("echo")) for e in r3["events"]], [("b.md", "abcdef12", True)])

    def test_mark_echoes(self):
        session = [{"path": "a.md", "t": 100.0, "op": "write", "agent": "s1"},
                   {"path": "a.md", "t": 200.0, "op": "write", "agent": "s2"},
                   {"path": "r.md", "t": 100.0, "op": "read", "agent": "s1"}]
        out = mv.mark_echoes([{"path": "a.md", "t": 101.0, "op": "write"}, {"path": "a.md", "t": 250.0, "op": "write"},
                              {"path": "a.md", "t": 90.0, "op": "write"}, {"path": "a.md", "t": 501.0, "op": "write"},
                              {"path": "r.md", "t": 101.0, "op": "write"}], session)
        # The latest session write before it (5 s of slack) and within 5 minutes; reads explain nothing.
        self.assertEqual([(e.get("agent"), e.get("echo", False)) for e in out],
                         [("s1", True), ("s2", True), (None, False), (None, False), (None, False)])

    def test_since_filters_and_nothing_twice(self):
        t = time.time()
        self.append(tool_call(t - 100, "Read", {"file_path": WIN_MEM + "old.md"}),
                    tool_call(t - 3, "Read", {"file_path": WIN_MEM + "new.md"}))
        r1 = mv.pulse(self.agent, t - 15)
        self.assertEqual(self.ops(r1), [("new.md", "read")])
        r2 = mv.pulse(self.agent, r1["now"])
        self.assertEqual(r2["events"], [])
        self.append(tool_call(time.time(), "Read", {"file_path": WIN_MEM + "later.md"}))
        r3 = mv.pulse(self.agent, r2["now"])
        self.assertEqual(self.ops(r3), [("later.md", "read")])

    def test_first_look_reads_only_the_tail(self):
        mv.PULSE_TAIL = 3000
        t = time.time()
        # Old activity far before the tail, then recent activity inside it.
        self.append(*[tool_call(t - 10, "Read", {"file_path": WIN_MEM + "early.md"})] * 30)
        self.append(tool_call(t - 5, "Read", {"file_path": WIN_MEM + "late.md"}))
        self.assertGreater(os.path.getsize(self.log), 3 * mv.PULSE_TAIL)
        r = mv.pulse(self.agent, t - 15)
        self.assertLess(len(r["events"]), 30)
        self.assertEqual(r["events"][-1]["path"], "late.md")
        self.assertEqual(self.state()["files"][os.path.basename(self.log)]["off"], os.path.getsize(self.log))

    def test_first_look_with_an_old_since(self):
        t = time.time()
        self.append(tool_call(t - 1800, "Read", {"file_path": WIN_MEM + "older.md"}), prompt(t - 3))
        self.assertGreater(1800, mv.PULSE_KEEP)  # older than what the state keeps
        self.assertEqual(self.ops(mv.pulse(self.agent, t - 2400)), [("older.md", "read"), ("MEMORY.md", "context")])

    def test_offsets_saved_atomically(self):
        t = time.time()
        self.append(prompt(t - 2))
        mv.pulse(self.agent, t - 15)
        fs = self.state()["files"][os.path.basename(self.log)]
        self.assertEqual(fs["off"], os.path.getsize(self.log))
        self.assertEqual([n for n in os.listdir(mv.CACHE) if n.endswith(".tmp")], [])

    def test_incomplete_last_line_waits(self):
        t = time.time()
        full = tool_call(t - 2, "Read", {"file_path": WIN_MEM + "a.md"})
        self.append(prompt(t - 3), full[:40], end="")
        r1 = mv.pulse(self.agent, t - 15)
        self.assertEqual(self.ops(r1), [("MEMORY.md", "context")])
        self.assertEqual(self.state()["files"][os.path.basename(self.log)]["off"], os.path.getsize(self.log) - 40)
        self.append(full[40:])
        r2 = mv.pulse(self.agent, r1["now"])
        self.assertEqual(self.ops(r2), [("a.md", "read")])
        self.assertEqual(r2["live"], {"ok": True})  # the half line was never parsed

    def test_line_written_late_is_not_lost(self):
        t = time.time()
        self.append(prompt(t - 3))
        r1 = mv.pulse(self.agent, t - 15)
        # Written after that call, but stamped before it (a long tool call is stamped when it began).
        self.append(tool_call(r1["now"] - 1, "Write", {"file_path": WIN_MEM + "slow.md"}))
        r2 = mv.pulse(self.agent, r1["now"])
        self.assertEqual(self.ops(r2), [("slow.md", "write")])
        self.assertEqual(mv.pulse(self.agent, r2["now"])["events"], [])

    def test_unread_lines_are_read_whatever_the_file_time(self):
        t = time.time()
        self.append(prompt(t - 3))
        r1 = mv.pulse(self.agent, t - 15)
        self.append(tool_call(r1["now"] + 1, "Read", {"file_path": WIN_MEM + "a.md"}))
        lagging = r1["now"] - 30  # the file time lags the clock (coarse on Windows; WSL on /mnt/c)
        os.utime(self.log, (lagging, lagging))
        self.assertEqual(self.ops(mv.pulse(self.agent, r1["now"])), [("a.md", "read")])

    def test_lines_written_while_nobody_looked_are_not_replayed(self):
        t = time.time()
        self.append(prompt(t - 7200))
        mv.pulse(self.agent, t - 7215)  # yesterday's panel: the state stops here
        self.append(tool_call(t - 3600, "Read", {"file_path": WIN_MEM + "night.md"}), prompt(t - 2))
        self.assertEqual(self.ops(mv.pulse(self.agent, t - 15)), [("MEMORY.md", "context")])

    def test_two_callers_both_see_the_events(self):
        t = time.time()
        self.append(prompt(t - 3))
        r1 = mv.pulse(self.agent, t - 15)
        self.append(tool_call(time.time(), "Read", {"file_path": WIN_MEM + "a.md"}))
        other = mv.pulse(self.agent, t - 15)  # another caller, with its own older `since`
        self.assertIn(("a.md", "read"), self.ops(other))
        mine = mv.pulse(self.agent, r1["now"])  # the first caller still gets what the other read
        self.assertEqual(self.ops(mine), [("a.md", "read")])

    def test_shortened_file(self):
        t = time.time()
        self.append(*[tool_call(t - 4, "Read", {"file_path": WIN_MEM + "a.md"})] * 5)
        r1 = mv.pulse(self.agent, t - 15)
        with open(self.log, "w", encoding="utf-8") as f:
            f.write(tool_call(time.time() + 1, "Edit", {"file_path": WIN_MEM + "b.md"}) + "\n")
        r2 = mv.pulse(self.agent, r1["now"])
        self.assertEqual(self.ops(r2), [("b.md", "write")])
        self.assertEqual(self.state()["files"][os.path.basename(self.log)]["off"], os.path.getsize(self.log))

    def test_replaced_file_same_size_or_longer(self):
        t = time.time()
        self.append(tool_call(t - 4, "Read", {"file_path": WIN_MEM + "a.md"}))
        r1 = mv.pulse(self.agent, t - 15)
        with open(self.log, "w", encoding="utf-8") as f:  # another file under the same name
            f.write(service("ai-title", aiTitle="Other") + "\n")
            f.write(tool_call(time.time() + 1, "Write", {"file_path": WIN_MEM + "z.md"}) + "\n")
        r2 = mv.pulse(self.agent, r1["now"])
        self.assertEqual(self.ops(r2), [("z.md", "write")])
        self.assertEqual(r2["titles"], {"abcdef12": "Other"})

    def test_far_behind_looks_at_the_tail_again(self):
        mv.PULSE_TAIL, mv.PULSE_CATCH_UP = 3000, 6000
        t = time.time()
        self.append(prompt(t - 3))
        r1 = mv.pulse(self.agent, t - 15)
        self.append(*[tool_call(r1["now"] - 30, "Read", {"file_path": WIN_MEM + "skipped.md"})] * 40)
        self.append(tool_call(time.time() + 1, "Read", {"file_path": WIN_MEM + "recent.md"}))
        r2 = mv.pulse(self.agent, r1["now"])
        self.assertEqual(self.ops(r2), [("recent.md", "read")])

    def test_deleted_transcript_leaves_the_state(self):
        t = time.time()
        self.append(prompt(t - 3))
        mv.pulse(self.agent, t - 15)
        os.remove(self.log)
        mv.pulse(self.agent, t - 15)
        self.assertEqual(self.state()["files"], {})

    def test_corrupt_state_is_ignored(self):
        os.makedirs(mv.CACHE)
        with open(os.path.join(mv.CACHE, "pulse-" + FOLDER + ".json"), "w") as f:
            f.write('{"files": [], "events": [{"path": 1}]')
        t = time.time()
        self.append(prompt(t - 3))
        self.assertEqual(self.ops(mv.pulse(self.agent, t - 15)), [("MEMORY.md", "context")])

    def test_format_not_json(self):
        t = time.time()
        self.append(prompt(t - 3), *["<<not a json line>>"] * mv.FORMAT_NOT_JSON)
        live = mv.pulse(self.agent, t - 15)["live"]
        self.assertFalse(live["ok"])
        self.assertIn("not JSON", live["reason"])

    def test_format_no_timestamp(self):
        t = time.time()
        changed = [json.dumps({"type": "user", "time": t, "message": {"content": "hi"}})] * mv.FORMAT_NO_TIME
        self.append(prompt(t - 3), *changed)
        live = mv.pulse(self.agent, t - 15)["live"]
        self.assertFalse(live["ok"])
        self.assertIn("timestamp", live["reason"])

    def test_format_no_valid_line(self):
        t = time.time()
        self.append(prompt(t - 3), *[json.dumps({"kind": "message", "when": t})] * mv.FORMAT_NO_VALID)
        live = mv.pulse(self.agent, t - 15)["live"]
        self.assertFalse(live["ok"])
        self.assertIn("type and timestamp", live["reason"])

    def test_service_lines_without_time_are_fine(self):
        t = time.time()
        # Bursts of service lines without a timestamp happen in real sessions: not a format change.
        self.append(prompt(t - 3), *[service("api-request-blob", hash="h", message={"content": "x"})] * 900)
        self.assertEqual(mv.pulse(self.agent, t - 15)["live"], {"ok": True})

    def test_format_recovers(self):
        t = time.time()
        self.append(*["garbage"] * mv.FORMAT_NOT_JSON)
        r1 = mv.pulse(self.agent, t - 15)
        self.assertFalse(r1["live"]["ok"])
        self.append(prompt(time.time()))
        self.assertEqual(mv.pulse(self.agent, r1["now"])["live"], {"ok": True})

    def test_not_a_claude_folder(self):
        r = mv.pulse({"id": "other-notes", "dir": self.mem}, time.time() - 15)
        self.assertEqual((r["events"], r["titles"], r["live"]), ([], {}, {"ok": True}))


class ProjectNameTest(unittest.TestCase):
    """Readable project names, from the working folder in the transcripts or from the folder name."""

    def setUp(self):
        self.tmp = os.path.realpath(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.tmp, True)

    def test_folder_rule(self):
        self.assertEqual(mv.project_folder("C:\\Users\\me\\Progetti - NEW\\my.app"), "C--Users-me-Progetti---NEW-my-app")
        self.assertEqual(mv.project_folder("/home/me/src/app"), "-home-me-src-app")

    def test_label_of_path(self):
        cases = {"C:\\Users\\someone\\Work\\demo-app": "demo-app", "C:\\Users\\someone\\Work\\demo-app\\": "demo-app",
                 "/mnt/c/Users/someone/Work/x": "x", "/Users/someone/dev/tool": "tool", "/home/someone/proj": "proj",
                 "C:\\Users\\someone": "home", "/home/someone": "home", "/Users/someone/": "home",
                 "/mnt/c/Users/someone": "home", "/root": "home", mv.HOME: "home"}
        for path, want in cases.items():
            self.assertEqual(mv.label_of_path(path), want, path)

    def make_project(self, cwd, lines=None):
        proj = os.path.join(self.tmp, "projects", mv.project_folder(cwd))
        os.makedirs(os.path.join(proj, "memory"))
        with open(os.path.join(proj, "s1.jsonl"), "w", encoding="utf-8") as f:
            for l in lines if lines is not None else [service("mode", mode="normal"), prompt(1)]:
                f.write(l.replace("C:\\\\Users\\\\someone\\\\Work\\\\demo-app", json.dumps(cwd)[1:-1]) + "\n")
        return proj

    def test_name_from_cwd(self):
        for cwd, want in (("C:\\Users\\someone\\Work\\demo-app", "demo-app"), ("C:\\Users\\someone", "home"),
                          ("/home/someone", "home"), ("/Users/someone/dev/Rust-Tool", "Rust-Tool")):
            labels = {}
            self.assertEqual(mv.project_label(self.make_project(cwd), labels), want, cwd)
            self.assertEqual(list(labels.values()), [want])  # kept in the cache
        shutil.rmtree(os.path.join(self.tmp, "projects"))

    def test_cwd_matching_the_folder_wins(self):
        cwd = "C:\\Users\\someone\\Work\\demo-app"
        moved = prompt(1).replace("demo-app", "demo-app\\\\sub")  # the session moved into a subfolder
        proj = self.make_project(cwd, [moved, prompt(2)])
        self.assertEqual(mv.project_label(proj, {}), "demo-app")

    def test_cached_name_is_used(self):
        proj = self.make_project("C:\\Users\\someone\\Work\\demo-app")
        self.assertEqual(mv.project_label(proj, {os.path.basename(proj): "cached"}), "cached")

    def test_name_from_existing_folders(self):
        work = os.path.join(self.tmp, "Progetti - NEW", "my-app")
        os.makedirs(work)
        self.assertEqual(mv.label_of_folder(mv.project_folder(work)), "my-app")
        # Without transcripts project_label falls back to the folder name.
        proj = os.path.join(self.tmp, "projects", mv.project_folder(work))
        os.makedirs(proj)
        self.assertEqual(mv.project_label(proj, {}), "my-app")

    def test_name_of_a_deleted_folder(self):
        os.makedirs(os.path.join(self.tmp, "Progetti - NEW"))
        gone = os.path.join(self.tmp, "Progetti - NEW", "old-tool")
        self.assertEqual(mv.label_of_folder(mv.project_folder(gone)), "old-tool")

    def test_name_on_another_machine(self):
        self.assertEqual(mv.label_of_folder("Q--Users-nobody-Clients-acme"), "Clients-acme")
        self.assertEqual(mv.label_of_folder("Q--Users-nobody"), "home")
        self.assertEqual(mv.label_of_folder("plain"), "plain")


class HomeTest(unittest.TestCase):
    """The helper run as the panel runs it, on a fake home folder."""

    def setUp(self):
        self.home = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.home, True)
        self.cwd = os.path.join(self.home, "Work", "demo-app")
        os.makedirs(self.cwd)
        self.folder = mv.project_folder(self.cwd)
        self.mem = os.path.join(self.home, ".claude", "projects", self.folder, "memory")
        os.makedirs(os.path.join(self.mem, "topics"))
        with open(os.path.join(self.mem, "MEMORY.md"), "w", encoding="utf-8") as f:
            f.write("- [Città](topics/citta.md) — 日本\n")
        with open(os.path.join(self.mem, "topics", "citta.md"), "w", encoding="utf-8", newline="\n") as f:
            f.write("---\ndescription: Città e caffè\n---\nRiga uno\nRiga due — 日本\n")
        with open(os.path.join(self.mem, "..", "s1.jsonl"), "w", encoding="utf-8") as f:
            f.write(json.dumps({"type": "user", "timestamp": iso(1), "cwd": self.cwd, "message": {"content": "hi"}}) + "\n")

    def run_helper(self, *args):
        env = dict(os.environ, HOME=self.home, USERPROFILE=self.home)
        r = subprocess.run([sys.executable, HELPER, *args], capture_output=True, env=env, timeout=60)
        self.assertEqual(r.returncode, 0, r.stderr.decode("utf-8", "replace"))
        return r.stdout

    def test_agents_read_tree(self):
        agents = json.loads(self.run_helper("agents"))
        self.assertIn({"id": "claude-" + self.folder, "name": "demo-app", "kind": "local"}, agents)
        out = self.run_helper("read", "claude-" + self.folder, "topics/citta.md")
        with open(os.path.join(self.mem, "topics", "citta.md"), "rb") as f:
            self.assertEqual(out, f.read())  # UTF-8 and "\n", also through a Windows pipe
        tree = json.loads(self.run_helper("tree", "claude-" + self.folder))
        self.assertEqual(sorted(f["path"] for f in tree["files"]), ["MEMORY.md", "topics/citta.md"])
        self.assertEqual({f["path"]: f["description"] for f in tree["files"]}["topics/citta.md"], "Città e caffè")
        graph = json.loads(self.run_helper("graph", "claude-" + self.folder))
        self.assertEqual(graph["edges"], [["MEMORY.md", "topics/citta.md"]])
        pulse = json.loads(self.run_helper("pulse", "claude-" + self.folder, str(time.time() - 15)))
        self.assertEqual(pulse["live"], {"ok": True})

    def test_agents_are_claude_memory_folders_only(self):
        projects = os.path.join(self.home, ".claude", "projects")
        os.makedirs(os.path.join(projects, "C--Users-someone-no-memory"))
        os.makedirs(os.path.join(projects, "C--Users-someone-no-notes", "memory"))
        with open(os.path.join(projects, "C--Users-someone-no-notes", "memory", "data.json"), "w") as f:
            f.write("{}")
        self.assertEqual(json.loads(self.run_helper("agents")),
                         [{"id": "claude-" + self.folder, "name": "demo-app", "kind": "local"}])

    def where(self, *parts):
        return json.loads(self.run_helper("where", os.path.join(self.home, *parts).replace(os.sep, "/")))

    def test_where(self):
        demo = {"id": "claude-" + self.folder, "name": "demo-app", "has": True}
        os.makedirs(os.path.join(self.cwd, "src", "deep"))
        os.makedirs(os.path.join(self.cwd, ".git"))
        self.assertEqual(self.where("Work", "demo-app"), demo)
        self.assertEqual(self.where("Work", "demo-app", "src", "deep"), demo)

    def test_where_worktree_and_submodule(self):
        os.makedirs(os.path.join(self.cwd, ".git", "worktrees", "wt"))
        for name, target in (("wt", self.cwd + "/.git/worktrees/wt"), ("sub", "../demo-app/.git/modules/sub")):
            os.makedirs(os.path.join(self.home, "Work", name))
            with open(os.path.join(self.home, "Work", name, ".git"), "w", encoding="utf-8") as f:
                f.write("gitdir: " + target + "\n")
        self.assertEqual(self.where("Work", "wt")["id"], "claude-" + self.folder)
        self.assertEqual(self.where("Work", "sub"), {
            "id": "claude-" + mv.project_folder(os.path.join(self.home, "Work", "sub")), "name": "sub", "has": False})

    def test_where_outside_a_repository(self):
        # The temporary folder may itself be inside a repository, so "outside" is set by hand.
        new = os.path.join(self.home, "Work", "new-app")
        with mock.patch.object(mv, "git_root", return_value=None), mock.patch.object(mv, "list_agents", return_value=[
                {"id": "claude-" + self.folder, "name": "demo-app", "kind": "local", "dir": self.mem}]):
            self.assertEqual(mv.where(self.cwd), {"id": "claude-" + self.folder, "name": "demo-app", "has": True})
            self.assertEqual(mv.where(new), {"id": "claude-" + mv.project_folder(new), "name": "new-app", "has": False})

    def test_overview(self):
        out = json.loads(self.run_helper("overview", "claude-" + self.folder))
        self.assertEqual(set(out), {"id", "tree", "graph"})
        self.assertEqual({f["path"]: f["core"] for f in out["tree"]["files"]}, {"MEMORY.md": True, "topics/citta.md": False})
        newest = max(os.path.getmtime(os.path.join(self.mem, p)) for p in ("MEMORY.md", "topics/citta.md"))
        self.assertEqual(out["tree"]["updated"], int(newest))
        self.assertEqual({n["path"]: n["kind"] for n in out["graph"]["nodes"]}, {"MEMORY.md": "core", "topics/citta.md": "external"})
        self.assertEqual(out["graph"]["edges"], [["MEMORY.md", "topics/citta.md"]])

    def test_health(self):
        with open(os.path.join(self.mem, "broken.md"), "w", encoding="utf-8") as f:
            f.write("---\ndescription: A note that links to a note that is gone\n---\nSee [x](manca.md).\n")
        with open(os.path.join(self.mem, "bare.md"), "w", encoding="utf-8") as f:
            f.write("No frontmatter here.\n")
        out = json.loads(self.run_helper("health", "claude-" + self.folder))
        self.assertEqual(set(out), {"id", "issues"})
        found = {(i["kind"], i["path"]) for i in out["issues"]}
        # topics/citta.md has a very short description: a low format note. MEMORY.md lists only citta.md.
        self.assertEqual(found, {("broken-ref", "broken.md"), ("format", "bare.md"), ("format", "topics/citta.md"),
                                 ("unindexed", "broken.md"), ("unindexed", "bare.md")})

    def test_cache_folder(self):
        self.run_helper("agents")
        self.run_helper("pulse", "claude-" + self.folder, str(time.time() - 15))
        cache = os.path.join(self.home, ".cache")
        self.assertEqual(os.listdir(cache), ["ai-brain"])
        self.assertIn("pulse-" + self.folder + ".json", os.listdir(os.path.join(cache, "ai-brain")))
        self.assertIn("projects.json", os.listdir(os.path.join(cache, "ai-brain")))


NOTE = "---\ndescription: A fake note for the tests\n---\nText.\n"


class IndexTest(unittest.TestCase):
    """The MEMORY.md checks in health: index-size (its load limit) and unindexed (notes it doesn't list)."""

    def setUp(self):
        self.mem = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.mem, True)

    def write(self, path, text):
        full = os.path.join(self.mem, *path.split("/"))
        os.makedirs(os.path.dirname(full), exist_ok=True)
        with open(full, "w", encoding="utf-8", newline="\n") as f:
            f.write(text)

    def issues(self, kind):
        h = mv.health({"id": "claude-x", "name": "x", "kind": "local", "dir": self.mem})
        return [(i["severity"], i["path"], i["detail"]) for i in h["issues"] if i["kind"] == kind]

    def index(self, n, extra=""):
        self.write("MEMORY.md", extra + "".join(f"- line {k}\n" for k in range(n)))

    def test_lines(self):
        for n, want in ((139, None), (140, None), (141, "low"), (200, "low"), (201, "high")):
            self.index(n)
            got = self.issues("index-size")
            self.assertEqual([i[0] for i in got], [want] if want else [], n)
        self.assertEqual(got, [("high", "MEMORY.md", "201 lines / 2.1 KB: everything past line 200 (or 25 KB) is not loaded")])
        self.index(141)
        self.assertEqual(self.issues("index-size"), [("low", "MEMORY.md", "near the 200-line / 25 KB load limit")])

    def test_bytes(self):
        self.write("MEMORY.md", ("x" * 999 + "\n") * 26)  # 26 lines, 26 KB
        self.assertEqual(self.issues("index-size"), [("high", "MEMORY.md", "26 lines / 26 KB: everything past line 200 (or 25 KB) is not loaded")])
        self.write("MEMORY.md", ("x" * 999 + "\n") * 21)  # 21 KB: near
        self.assertEqual([i[0] for i in self.issues("index-size")], ["low"])
        self.write("MEMORY.md", "è" * 10_500)  # 21 KB in UTF-8, 10.5 K characters
        self.assertEqual([i[0] for i in self.issues("index-size")], ["low"])

    def test_frontmatter_and_comments_not_counted(self):
        front = "---\nname: index\ndescription: x\n---\n"
        comments = "<!-- one line -->\n<!--\n" + "a maintainer's note\n" * 30 + "-->\n"
        self.index(139, front + comments)
        with open(os.path.join(self.mem, "MEMORY.md"), encoding="utf-8") as f:
            self.assertEqual(len(mv.index_loaded(f.read()).splitlines()), 139)
        self.assertEqual(self.issues("index-size"), [])
        # Comments inside a code fence load, and so count; so does a comment with text after it.
        self.index(137, "```\n<!-- kept -->\n```\n<!-- a --> text\n")
        self.assertEqual([i[0] for i in self.issues("index-size")], ["low"])

    def test_unindexed(self):
        self.write("MEMORY.md", "# Index\n- [Linked](linked.md) — a markdown link\n- bare.md, by name\n"
                                "- [Sub](topics/sub.md)\n- see [[wiki]]\n- old-note.md is another note\n"
                                "<!-- hidden.md -->\n")
        for p in ("linked.md", "bare.md", "topics/sub.md", "topics/other.md", "wiki.md", "note.md", "hidden.md"):
            self.write(p, NOTE)
        self.assertEqual(self.issues("unindexed"), [
            ("medium", p, "not listed in MEMORY.md: Claude doesn't see it unless it opens it by chance")
            for p in ("hidden.md", "note.md", "topics/other.md")])

    def test_subfolder_by_name(self):
        self.write("MEMORY.md", "- [Sub](./topics/sub.md)\n- other.md\n")
        for p in ("topics/sub.md", "topics/other.md", "topics/deep/x.md"):
            self.write(p, NOTE)
        self.assertEqual([i[1] for i in self.issues("unindexed")], ["topics/deep/x.md"])

    def test_no_index(self):
        self.write("note.md", NOTE)
        self.write("topics/sub.md", NOTE)
        self.assertEqual(self.issues("unindexed"), [])
        self.assertEqual(self.issues("index-size"), [])


class CoreRuleTest(unittest.TestCase):
    """Core notes are the .md files at the root of the memory folder, with or without MEMORY.md."""

    def test_rule(self):
        for path, want in (("MEMORY.md", True), ("note.md", True), ("sub/x.md", False), ("system/x.md", False),
                           ("skills/a/SKILL.md", False), ("data.json", False)):
            self.assertEqual(mv.is_core(path), want, path)

    def test_graph_without_an_index(self):
        mem = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, mem, True)
        os.makedirs(os.path.join(mem, "sub"))
        for p in ("note.md", os.path.join("sub", "x.md")):
            with open(os.path.join(mem, p), "w", encoding="utf-8") as f:
                f.write("---\ndescription: A fake note for the tests\n---\n")
        g = mv.graph({"id": "claude-x", "name": "x", "kind": "local", "dir": mem})
        self.assertEqual({n["path"]: n["kind"] for n in g["nodes"]}, {"note.md": "core", "sub/x.md": "external"})
        self.assertEqual({f["path"]: f["core"] for f in g["tree"]["files"]}, {"note.md": True, "sub/x.md": False})


if __name__ == "__main__":
    unittest.main()
