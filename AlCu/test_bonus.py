#!/usr/bin/env python3
"""Run from the project root:  make bonus && python3 tests/test_bonus.py
Drives ./alcu_bonus inside a pseudo-terminal."""
import fcntl, os, pty, re, select, signal, struct, subprocess, sys, tempfile, termios, time

BIN = os.path.abspath("./alcu_bonus")
RESTORE = b"\x1b[?25h\x1b[?1049l"
fails = 0

def check(name, cond, info=""):
    global fails
    print(("ok   " if cond else "FAIL ") + name + ("" if cond else "  " + str(info)[:300]))
    fails += not cond

class Term:
    def __init__(self, args, rows=24, cols=80):
        self.out = b""
        self.pid, self.fd = pty.fork()
        if self.pid == 0:
            os.execv(BIN, [BIN, *args])
        self.resize(rows, cols, signal_child=False)
    def resize(self, rows, cols, signal_child=True):
        fcntl.ioctl(self.fd, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))
        if signal_child: os.kill(self.pid, signal.SIGWINCH)
    def pump(self, t=0.05):
        r, _, _ = select.select([self.fd], [], [], t)
        if r:
            try:
                d = os.read(self.fd, 65536)
            except OSError:
                return False
            if not d: return False
            self.out += d
        return True
    def wait_for(self, text, timeout=5):
        if isinstance(text, str): text = text.encode()
        end = time.time() + timeout
        start = len(self.out)
        while time.time() < end:
            if text in self.out[start:]: return True
            if not self.pump(): break
        return text in self.out[start:]
    def send(self, b):
        os.write(self.fd, b if isinstance(b, bytes) else b.encode())
    def finish(self, timeout=5):
        end = time.time() + timeout
        while time.time() < end:
            if not self.pump(0.05): break
        try:
            _, st = os.waitpid(self.pid, 0)
        except ChildProcessError:
            return None
        return os.waitstatus_to_exitcode(st)

def plain(b):
    s = re.sub(rb"\x1b\[[0-9;?]*[A-Za-z]", b"", b)
    return s.decode("utf8", "replace")

def board(txt):
    f = tempfile.NamedTemporaryFile("w", suffix=".map", delete=False); f.write(txt); f.close(); return f.name

# 1. human wins: single item, AI is forced to take it
t = Term(["--fast", board("1\n")])
ok = t.wait_for("You are the winner")
t.send("x"); code = t.finish()
check("1 item: human wins, banner shown", ok and code == 0, (ok, code))
check("terminal restored on exit", RESTORE in t.out)

# 2. AI wins: 4 items, AI takes 3, human forced to take the last one
t = Term(["--fast", board("4\n")])
check("AI takes 3 and player gets a prompt", t.wait_for("Your turn"))
t.send("\r")
ok = t.wait_for("The AI is the winner"); t.send("x"); code = t.finish()
check("AI wins when the human takes the last item", ok and code == 0, (ok, code))

# 3. quit with q
t = Term(["--fast", board("8\n5\n3\n2\n1\n")])
t.wait_for("Your turn"); t.send("q"); code = t.finish()
check("q quits cleanly", code == 0 and b"Game quit." in t.out and RESTORE in t.out, (code,))

# 4. lone ESC quits, arrows + number keys change the selection
t = Term(["--fast", board("10\n")])
t.wait_for("Your turn")
t.send(b"\x1b[C"); t.send(b"\x1b[C"); ok3 = t.wait_for("[ 3 ]")
t.send(b"\x1b[D"); ok2 = t.wait_for("[ 2 ]")
t.send("1"); ok1 = t.wait_for("[ 1 ]")
t.send(b"\x1b"); code = t.finish()
check("arrow keys and 1-3 move the selection", ok3 and ok2 and ok1, (ok3, ok2, ok1))
check("lone ESC quits", code == 0 and b"Game quit." in t.out, code)

# 5. cannot select more than the heap holds (AI leaves exactly 1 item on "3")
t = Term(["--fast", board("3\n")])
t.wait_for("Your turn"); mark = len(t.out)
t.send("3"); t.send("2"); t.send(b"\x1b[C"); time.sleep(0.3); t.pump(0.3)
after = t.out[mark:]
check("selection cannot exceed the items left", b"[ 3 ]" not in after and b"[ 2 ]" not in after, after[-80:])
t.send("\r")
ok = t.wait_for("The AI is the winner"); t.send("x"); code = t.finish()
check("a full game ends with a banner and exit 0", ok and code == 0, (ok, code))

# 6. huge heaps in a tiny window do not crash
t = Term(["--fast", board("10000\n10000\n7\n")], rows=10, cols=40)
ok = t.wait_for("Your turn"); t.send("q"); code = t.finish()
check("10000-item heaps in a 40x10 window", ok and code == 0, (ok, code))
t = Term(["--fast", board("\n".join(["9"] * 200) + "\n")], rows=8, cols=30)
ok = t.wait_for("more heaps"); t.send("q"); code = t.finish()
check("200 heaps in an 8-row window show a 'more heaps' marker", ok and code == 0, (ok, code))

# 7. resize while playing
t = Term(["--fast", board("20\n9\n")])
t.wait_for("Your turn"); t.resize(12, 50); time.sleep(0.2); t.resize(40, 120)
t.send("1"); ok = t.wait_for("[ 1 ]"); t.send("q"); code = t.finish()
check("terminal resize is handled", ok and code == 0, (ok, code))

# 8. Ctrl-C (SIGINT) restores the terminal
t = Term(["--fast", board("8\n5\n")])
t.wait_for("Your turn"); os.kill(t.pid, signal.SIGINT); code = t.finish()
check("SIGINT restores the terminal", RESTORE in t.out, t.out[-60:])
check("SIGINT exit status", code == 130, code)

# 9. input errors and missing terminal (no pty here)
def run(args, stdin=""):
    return subprocess.run([BIN, *args], input=stdin, capture_output=True, text=True, start_new_session=True)
for name, args, stdin in [("bad file content", [board("abc\n")], ""), ("missing file", ["/nonexistent"], ""),
                          ("bad stdin", [], "0\n\n"), ("two files", ["a", "b"], "")]:
    p = run(args, stdin)
    check(f"ERROR: {name}", p.stderr == "ERROR\n" and p.returncode == 1, (p.stderr, p.returncode))
p = run([board("3\n")])
check("no terminal: clean message, exit 1", p.returncode == 1 and "terminal" in p.stderr, (p.returncode, p.stderr))

print("\nFAILED" if fails else "\nall bonus tests passed")
sys.exit(1 if fails else 0)
