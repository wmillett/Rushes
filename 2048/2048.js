"use strict";

/* ---- constants (mirrors the enum e_const from the subject) ---- */
const E_CONST = { WIN_VALUE: 2048 };
const SIZE = 4;
const SPAWN_FOUR_CHANCE = 0.1;

const isPow2 = (n) => Number.isInteger(n) && n > 1 && (n & (n - 1)) === 0;
/* The configured value only counts if it is a power of 2 (per the subject). */
const winValue = (configured = E_CONST.WIN_VALUE) => (isPow2(configured) ? configured : 2048);

/* ---- pure grid logic ---- */
const newGrid = () => Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
const cloneGrid = (g) => g.map((row) => row.slice());

function emptyCells(g) {
  const out = [];
  for (let r = 0; r < SIZE; r++)
    for (let c = 0; c < SIZE; c++) if (!g[r][c]) out.push([r, c]);
  return out;
}

/* Places a 2 (90%) or a 4 (10%) in a random empty cell. `rng` is injectable for tests. */
function spawn(g, rng = Math.random) {
  const free = emptyCells(g);
  if (!free.length) return null;
  const [r, c] = free[Math.floor(rng() * free.length)];
  g[r][c] = rng() < SPAWN_FOUR_CHANCE ? 4 : 2;
  return [r, c];
}

function slideLine(line) {
  const tiles = line.filter(Boolean);
  const out = [];
  let gained = 0;
  for (let i = 0; i < tiles.length; i++) {
    if (tiles[i] === tiles[i + 1]) {
      out.push(tiles[i] * 2);
      gained += tiles[i] * 2;
      i++;
    } else out.push(tiles[i]);
  }
  while (out.length < SIZE) out.push(0);
  return { line: out, gained };
}

/* Mutates `g` in place. */
function move(g, dir) {
  let moved = false, gained = 0;
  for (let i = 0; i < SIZE; i++) {
    const coords = [];
    for (let j = 0; j < SIZE; j++) {
      if (dir === "left")  coords.push([i, j]);
      if (dir === "right") coords.push([i, SIZE - 1 - j]);
      if (dir === "up")    coords.push([j, i]);
      if (dir === "down")  coords.push([SIZE - 1 - j, i]);
    }
    const before = coords.map(([r, c]) => g[r][c]);
    const res = slideLine(before);
    coords.forEach(([r, c], k) => (g[r][c] = res.line[k]));
    if (res.line.some((v, k) => v !== before[k])) moved = true;
    gained += res.gained;
  }
  return { moved, gained };
}

function canMove(g) {
  if (emptyCells(g).length) return true;
  for (let r = 0; r < SIZE; r++)
    for (let c = 0; c < SIZE; c++) {
      if (c + 1 < SIZE && g[r][c] === g[r][c + 1]) return true;
      if (r + 1 < SIZE && g[r][c] === g[r + 1][c]) return true;
    }
  return false;
}

const maxTile = (g) => Math.max(...g.flat());

/* ---- pure game state ----
   state = { grid, score, status, won, lastSpawn }
   status: "playing" | "won" (victory overlay, waiting for the player) | "over" | "quit"
   `won` records that the victory has already been shown, so it triggers only once. */

function newGame(rng = Math.random) {
  const grid = newGrid();
  spawn(grid, rng);
  const lastSpawn = spawn(grid, rng);
  return { grid, score: 0, status: "playing", won: false, lastSpawn };
}

/* Returns a NEW state for a valid move, or the very same `state` object if nothing
   happens (game not in progress, or the move changes nothing: no spawn, no score). */
function step(state, dir, rng = Math.random) {
  if (state.status !== "playing") return state;
  const grid = cloneGrid(state.grid);
  const res = move(grid, dir);
  if (!res.moved) return state;

  const lastSpawn = spawn(grid, rng);
  let { won, status } = state;
  if (!won && maxTile(grid) >= winValue()) { won = true; status = "won"; }
  else if (!canMove(grid)) status = "over";
  return { grid, score: state.score + res.gained, status, won, lastSpawn };
}

/* "Keep going" after the victory overlay. If the winning move also locked the board,
   the game is over instead of leaving the player stuck with no legal move. */
function keepGoing(state) {
  if (state.status !== "won") return state;
  return { ...state, status: canMove(state.grid) ? "playing" : "over" };
}

const quit = (state) => ({ ...state, status: "quit" });

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    E_CONST, SIZE, newGrid, emptyCells, spawn, slideLine, move, canMove, maxTile, winValue,
    newGame, step, keepGoing, quit,
  };
}

/* ---- browser UI (not loaded under Node) ---- */
if (typeof document !== "undefined") {
  let game = newGame();
  let best = 0;
  try { best = Number(localStorage.getItem("best2048")) || 0; } catch (e) {}

  const boardEl = document.getElementById("board");
  const overlay = document.createElement("div");
  overlay.id = "overlay";

  function restart() { game = newGame(); render(); }

  function handleMove(dir) {
    const next = step(game, dir);
    if (next === game) return;
    game = next;
    if (game.score > best) {
      best = game.score;
      try { localStorage.setItem("best2048", String(best)); } catch (e) {}
    }
    render();
  }

  function render() {
    boardEl.textContent = "";
    for (let r = 0; r < SIZE; r++)
      for (let c = 0; c < SIZE; c++) {
        const v = game.grid[r][c];
        const cell = document.createElement("div");
        cell.className = "cell";
        cell.setAttribute("role", "gridcell");
        if (v) cell.textContent = v;
        if (v >= winValue()) cell.classList.add("win");
        if (game.lastSpawn && game.lastSpawn[0] === r && game.lastSpawn[1] === c) cell.classList.add("pop");
        boardEl.appendChild(cell);
      }
    document.getElementById("score").textContent = game.score;
    document.getElementById("best").textContent = best;
    renderOverlay();
  }

  function renderOverlay() {
    const status = game.status;
    overlay.className = status === "playing" ? "" : "show";
    overlay.textContent = "";
    if (status === "playing") { boardEl.appendChild(overlay); return; }
    const msg = document.createElement("p");
    const btns = document.createElement("div");
    btns.className = "btns";
    const mk = (label, fn) => {
      const b = document.createElement("button");
      b.textContent = label; b.onclick = fn; btns.appendChild(b);
    };
    if (status === "won") {
      msg.textContent = "You reached " + winValue() + "!";
      mk("Keep going", () => { game = keepGoing(game); render(); });
    } else if (status === "over") {
      msg.textContent = "No moves left. Score: " + game.score;
    } else {
      msg.textContent = "Game quit.";
    }
    mk("New game", restart);
    overlay.append(msg, btns);
    boardEl.appendChild(overlay);
  }

  /* ---- input ---- */
  const KEYS = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };
  window.addEventListener("keydown", (e) => {
    if (KEYS[e.key]) { e.preventDefault(); handleMove(KEYS[e.key]); }
    else if (e.key === "Escape") { game = quit(game); render(); }
    else if (e.key === "n" || e.key === "N") restart();
  });

  let tx = 0, ty = 0;
  boardEl.addEventListener("touchstart", (e) => { tx = e.touches[0].clientX; ty = e.touches[0].clientY; }, { passive: true });
  boardEl.addEventListener("touchend", (e) => {
    const dx = e.changedTouches[0].clientX - tx, dy = e.changedTouches[0].clientY - ty;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    handleMove(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up"));
  }, { passive: true });

  function checkSize() {
    const tooSmall = window.innerWidth < 240 || window.innerHeight < 320;
    document.getElementById("game").style.display = tooSmall ? "none" : "";
    document.getElementById("small").style.display = tooSmall ? "block" : "none";
  }
  window.addEventListener("resize", checkSize);

  checkSize();
  render();
}
