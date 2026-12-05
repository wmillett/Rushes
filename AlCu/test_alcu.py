#!/usr/bin/env python3
"""Run from the project root:  make && python3 tests/test_alcu.py"""
import os, random, re, subprocess, sys, tempfile
from functools import lru_cache

BIN = os.path.abspath("./alcu")
PROMPT = "Please choose between 1 and 3 items\n"
fails = 0

def check(name, cond, info=""):
    global fails
    print(("ok   " if cond else "FAIL ") + name + ("" if cond else "  " + str(info)))
    fails += not cond

def run(args=(), stdin="", timeout=10):
    p = subprocess.run([BIN, *args], input=stdin, capture_output=True, text=True, timeout=timeout)
    return p

# ---------------------------------------------------------------- board validation
BAD = {
    "empty input": "",
    "only blank line": "\n",
    "letters": "abc\n\n",
    "negative": "-3\n\n",
    "zero": "0\n\n",
    "10001": "10001\n\n",
    "space inside": "1 2\n\n",
    "trailing space": "3 \n\n",
    "plus sign": "+3\n\n",
    "second line bad": "3\nx\n\n",
    "very long number": "9" * 500 + "\n\n",
    "huge digits zero padded": "0" * 200 + "1\n\n",
    "CRLF": "3\r\n\n",
}
for name, data in BAD.items():
    p = run(stdin=data)
    check(f"ERROR on stdin: {name}", p.stderr == "ERROR\n" and p.stdout == "" and p.returncode != 0, (p.stderr, p.stdout))

for name in ["no file", "directory"]:
    p = run(["/nonexistent"] if name == "no file" else ["/tmp"])
    check(f"ERROR for {name}", p.stderr == "ERROR\n" and p.returncode != 0, p.stderr)
check("ERROR with 2 arguments", run(["a", "b"]).stderr == "ERROR\n")

with tempfile.TemporaryDirectory() as d:
    def mk(content):
        f = os.path.join(d, "m"); open(f, "w").write(content); return f
    check("file: bad line", run([mk("3\nfoo\n")]).stderr == "ERROR\n")
    check("file: empty file", run([mk("")]).stderr == "ERROR\n")
    check("file: data after blank line", run([mk("3\n\n4\n")]).stderr == "ERROR\n")
    p = run([mk("1\n\n")], stdin="")
    check("file: trailing blank line OK", p.stderr == "" , p.stderr)
    p = run([mk("5")], stdin="1\n1\n1\n1\n1\n1\n")
    check("file: no final newline OK, moves from stdin", p.stderr == "" and "winner" in p.stdout, (p.stderr, p.stdout[-80:]))
    p = run([mk("10000\n10000\n")], stdin="1\n" * 30000, timeout=60)
    check("max sized board plays to the end", p.returncode == 0 and "winner" in p.stdout, p.returncode)

# ---------------------------------------------------------------- subject example output
p = run(stdin="8\n5\n3\n2\n1\n\n3\n2\n" + "1\n" * 20)
exp = ("| | | | | | | |\n   | | | | |\n     | | |\n      | |\n       |\nAI took 1\n"
       "| | | | | | | |\n   | | | | |\n     | | |\n      | |\n" + PROMPT + "3 - Invalid choice\n" + PROMPT)
check("subject example prefix", p.stdout.startswith(exp), p.stdout[:400])

# ---------------------------------------------------------------- input handling
p = run(stdin="3\n\n" + "x\n\n0\n4\n-1\n 1\n1 \n99999999999999999999\n" + "1\n" * 5)
inv = re.findall(r"^(.*) - Invalid choice$", p.stdout, re.M)
check("invalid answers are rejected and echoed", inv == ["x", "", "0", "4", "-1", " 1", "1 ", "99999999999999999999"], inv)
check("game still finishes after invalid answers", "winner" in p.stdout)
p = run(stdin="2\n\n3\n")   # heap of 2: AI must take 1 ... then "3" invalid
check("cannot take more than the heap holds", "3 - Invalid choice" in p.stdout)
p = run(stdin="4\n\n")      # input ends while a move is expected
check("EOF mid-game: no crash", p.returncode in (0, 1) and p.stderr == "", (p.returncode, p.stderr))
p = run(stdin="1\n\n")      # single item: AI is forced to take it and loses
check("1 item: AI forced to take it, human wins", "AI took 1" in p.stdout and "You are the winner" in p.stdout, p.stdout)

# ---------------------------------------------------------------- AI vs brute force
def make_solver(heaps):
    @lru_cache(None)
    def win(idx, k):                       # mover wins, current heap idx has k>=1 left
        for t in range(1, min(3, k) + 1):
            nk = k - t
            if nk > 0:
                if not win(idx, nk): return True
            elif idx > 0 and not win(idx - 1, heaps[idx - 1]):
                return True
        return False
    return win

def play(heaps, human, rng):
    """Interactive game. Returns (ai_moves_ok, winner_by_tracking, announced_text, ai_started_in_win)."""
    p = subprocess.Popen([BIN], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, bufsize=0)
    p.stdin.write(("".join(f"{h}\n" for h in heaps) + "\n").encode())
    solver = make_solver(tuple(heaps))
    state = list(heaps)
    ai_was_winning = solver(len(heaps) - 1, heaps[-1])
    ok = True; last_taker = None
    transcript = ""; chunk = ""
    def consume():
        nonlocal chunk, transcript
        chunk = ""
        while not chunk.endswith(PROMPT):
            c = os.read(p.stdout.fileno(), 65536)
            if not c: break
            chunk += c.decode()
        transcript += chunk
        return chunk.endswith(PROMPT)
    while True:
        alive = consume()
        for m in re.finditer(r"AI took (\d+)\n", chunk):
            t = int(m.group(1)); k = state[-1]
            winning_before = solver(len(state) - 1, k)
            if not (1 <= t <= min(3, k)): ok = False
            state[-1] -= t; last_taker = "ai"
            if state[-1] == 0: state.pop()
            if state:
                if winning_before and solver(len(state) - 1, state[-1]): ok = False  # threw a win away
            elif winning_before:
                ok = False
        if not alive: break
        t = human(state, solver, rng)
        p.stdin.write(f"{t}\n".encode())
        state[-1] -= t; last_taker = "human"
        if state[-1] == 0: state.pop()
        if not state:
            consume(); break
    p.stdin.close(); p.wait(timeout=5)
    return ok, last_taker, transcript, ai_was_winning

def human_random(state, solver, rng): return rng.randint(1, min(3, state[-1]))
def human_optimal(state, solver, rng):
    idx, k = len(state) - 1, state[-1]
    for t in range(1, min(3, k) + 1):
        nk = k - t
        if nk > 0 and not solver(idx, nk): return t
        if nk == 0 and idx > 0 and not solver(idx - 1, state[idx - 1]): return t
    return rng.randint(1, min(3, k))

rng = random.Random(2048)
bad_moves = bad_result = ai_win_lost = games = 0
for human in (human_random, human_optimal):
    for _ in range(250):
        heaps = [rng.randint(1, 13) for _ in range(rng.randint(1, 6))]
        ok, last, out, ai_was_winning = play(heaps, human, rng)
        games += 1
        loser = last                                   # whoever took the last item loses
        announced_human_win = "You are the winner" in out
        if not ok: bad_moves += 1; print("  bad AI move on", heaps)
        if announced_human_win != (loser == "ai") or ("AI is the winner" in out) == announced_human_win:
            bad_result += 1; print("  wrong announcement on", heaps)
        if ai_was_winning and loser == "ai": ai_win_lost += 1; print("  AI lost a won game", heaps, human.__name__)
check(f"AI moves legal and never throw away a win ({games} games)", bad_moves == 0)
check("winner announcement matches who took the last item", bad_result == 0)
check("AI always wins when the start position is winning", ai_win_lost == 0)

# ---------------------------------------------------------------- stress / robustness
p = run(stdin="".join("1\n" for _ in range(20000)) + "\n" + "1\n" * 30000, timeout=120)
check("20000 heaps of 1 does not crash", p.returncode == 0 and p.stderr == "", (p.returncode, p.stderr[:80]))

print("\nFAILED" if fails else "\nall tests passed")
sys.exit(1 if fails else 0)
