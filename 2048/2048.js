"use strict";

/* ---- constants (mirrors the enum e_const from the subject) ---- */
const E_CONST = { WIN_VALUE: 2048 };
const SIZE = 4;
const SPAWN_FOUR_CHANCE = 0.1;

const isPow2 = (n) => Number.isInteger(n) && n > 1 && (n & (n - 1)) === 0;
const winValue = () => (isPow2(E_CONST.WIN_VALUE) ? E_CONST.WIN_VALUE : 2048);

/* ---- pure game logic ---- */
const newGrid = () => Array.from({ length: SIZE }, () => Array(SIZE).fill(0));

function emptyCells(g) {
  const out = [];
  for (let r = 0; r < SIZE; r++)
    for (let c = 0; c < SIZE; c++) if (!g[r][c]) out.push([r, c]);
  return out;
}

function spawn(g) {
  const free = emptyCells(g);
  if (!free.length) return null;
  const [r, c] = free[Math.floor(Math.random() * free.length)];
  g[r][c] = Math.random() < SPAWN_FOUR_CHANCE ? 4 : 2;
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

if (typeof module !== "undefined" && module.exports) {
  module.exports = { SIZE, newGrid, emptyCells, spawn, slideLine, move, canMove, maxTile, winValue };
}

if (typeof document !== "undefined") {
  /* ---- game state ---- */
  let grid, score, best = 0, state, lastSpawn;
  try { best = Number(localStorage.getItem("best2048")) || 0; } catch (e) {}

  function start() {
    grid = newGrid();
    score = 0;
    state = "playing";
    spawn(grid);
    lastSpawn = spawn(grid);
    render();
  }

  function handleMove(dir) {
    if (state !== "playing") return;
    const res = move(grid, dir);
    if (!res.moved) return;
    score += res.gained;
    if (score > best) {
      best = score;
      try { localStorage.setItem("best2048", String(best)); } catch (e) {}
    }
    lastSpawn = spawn(grid);
    if (maxTile(grid) >= winValue() && !handleMove.won) {
      handleMove.won = true;
      state = "won";
    } else if (!canMove(grid)) {
      state = "over";
    }
    render();
  }
  handleMove.won = false;

  /* ---- rendering ---- */
  const boardEl = document.getElementById("board");
  const overlay = document.createElement("div");
  overlay.id = "overlay";

  function render() {
    boardEl.textContent = "";
    for (let r = 0; r < SIZE; r++)
      for (let c = 0; c < SIZE; c++) {
        const v = grid[r][c];
        const cell = document.createElement("div");
        cell.className = "cell";
        cell.setAttribute("role", "gridcell");
        if (v) cell.textContent = v;
        if (v >= winValue()) cell.classList.add("win");
        if (lastSpawn && lastSpawn[0] === r && lastSpawn[1] === c) cell.classList.add("pop");
        boardEl.appendChild(cell);
      }
    document.getElementById("score").textContent = score;
    document.getElementById("best").textContent = best;
    renderOverlay();
  }

  function renderOverlay() {
    overlay.className = state === "playing" ? "" : "show";
    overlay.textContent = "";
    if (state === "playing") { boardEl.appendChild(overlay); return; }
    const msg = document.createElement("p");
    const btns = document.createElement("div");
    btns.className = "btns";
    const mk = (label, fn) => {
      const b = document.createElement("button");
      b.textContent = label; b.onclick = fn; btns.appendChild(b);
    };
    if (state === "won") {
      msg.textContent = "You reached " + winValue() + "!";
      mk("Keep going", () => { state = "playing"; render(); });
      mk("New game", () => { handleMove.won = false; start(); });
    } else if (state === "over") {
      msg.textContent = "No moves left. Score: " + score;
      mk("New game", () => { handleMove.won = false; start(); });
    } else {
      msg.textContent = "Game quit.";
      mk("New game", () => { handleMove.won = false; start(); });
    }
    overlay.append(msg, btns);
    boardEl.appendChild(overlay);
  }

  /* ---- input ---- */
  const KEYS = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };
  window.addEventListener("keydown", (e) => {
    if (KEYS[e.key]) { e.preventDefault(); handleMove(KEYS[e.key]); }
    else if (e.key === "Escape") { state = "quit"; render(); }
    else if (e.key === "n" || e.key === "N") { handleMove.won = false; start(); }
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
  start();
}