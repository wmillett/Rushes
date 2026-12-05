"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { E_CONST, SIZE, spawn, winValue, newGame, step, keepGoing, quit, canMove } = require("./2048.js");

const seq = (...v) => { let i = 0; return () => v[i++ % v.length]; };
const count = (g) => g.flat().filter(Boolean).length;
const st = (grid, extra = {}) => ({ grid, score: 0, status: "playing", won: false, lastSpawn: null, ...extra });

test("newGame: exactly two tiles, each 2 or 4, score 0, playing", () => {
  for (let i = 0; i < 200; i++) {
    const g = newGame();
    assert.equal(count(g.grid), 2);
    assert.ok(g.grid.flat().every((v) => [0, 2, 4].includes(v)));
    assert.equal(g.score, 0); assert.equal(g.status, "playing"); assert.equal(g.won, false);
    assert.ok(g.grid[g.lastSpawn[0]][g.lastSpawn[1]]);
  }
});

test("step: valid move changes grid, adds score, spawns exactly one tile, does not mutate old state", () => {
  const s = st([[2, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  const snap = JSON.stringify(s);
  const n = step(s, "left", seq(0, 0.5)); // spawn first free cell, value 2
  assert.equal(JSON.stringify(s), snap);
  assert.notEqual(n, s);
  assert.equal(n.score, 4);
  assert.equal(n.grid[0][0], 4);
  assert.equal(count(n.grid), 2); // merged tile + 1 spawn
  assert.deepEqual(n.lastSpawn, [0, 1]);
});

test("step: a move that changes nothing returns the same state (no spawn, no score)", () => {
  const s = st([[2, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  assert.equal(step(s, "left"), s);
  assert.equal(step(s, "up"), s);
});

test("step: ignored unless status is playing", () => {
  const g = [[0, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
  for (const status of ["won", "over", "quit"]) {
    const s = st(g, { status });
    assert.equal(step(s, "left"), s);
  }
});

test("step: reaching WIN_VALUE sets status won, once", () => {
  const s = st([[1024, 1024, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  const w = step(s, "left", seq(0.9, 0.5));
  assert.equal(w.status, "won"); assert.equal(w.won, true); assert.equal(w.grid[0][0], 2048); assert.equal(w.score, 2048);
  assert.equal(step(w, "left"), w); // frozen until the player chooses
  const k = keepGoing(w);
  assert.equal(k.status, "playing");
  // later moves with 2048 on board must not re-trigger the victory
  const k2 = step({ ...k, grid: [[2048, 2, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]] }, "down", seq(0.5, 0.5));
  assert.equal(k2.status, "playing");
});

test("step: reaching a tile above WIN_VALUE for the first time also wins", () => {
  const s = st([[2048, 2048, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  assert.equal(step(s, "left", seq(0.9, 0.5)).status, "won");
});

test("step: game over when the spawn fills the board and no merges remain", () => {
  const grid = [[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [2, 4, 0, 8]];
  const n = step(st(grid), "right", seq(0.9, 0.05)); // row3 -> [0,2,4,8], spawn a 4 at [3][0]
  assert.deepEqual(n.grid[3], [4, 2, 4, 8]);
  assert.equal(canMove(n.grid), false);
  assert.equal(n.status, "over");
  assert.equal(step(n, "left"), n); // nothing happens once over
});

test("step: a move that merges can leave moves available (not over)", () => {
  const s = st([[2, 2, 8, 16], [4, 8, 16, 32], [8, 16, 32, 64], [16, 32, 64, 128]]);
  const n = step(s, "left", seq(0.9, 0.5));
  assert.equal(n.status, "playing");
});

test("keepGoing: winning move that also locks the board ends the game instead of soft-locking", () => {
  const grid = [[1024, 1024, 4, 8], [8, 16, 32, 64], [16, 32, 64, 128], [32, 64, 128, 256]];
  // after left: row0 = [2048,4,8,0]; spawn fills [0][3] with 2 -> check board locked
  const w = step(st(grid), "left", seq(0.9, 0.5));
  assert.equal(w.status, "won");
  assert.equal(canMove(w.grid), false);
  assert.equal(keepGoing(w).status, "over");
});

test("keepGoing only acts on a won state", () => {
  const s = st([[2, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
  assert.equal(keepGoing(s), s);
  const o = st(s.grid, { status: "over" });
  assert.equal(keepGoing(o), o);
});

test("quit sets status quit and freezes moves; new game resets", () => {
  const s = quit(newGame());
  assert.equal(s.status, "quit");
  assert.equal(step(s, "left"), s);
  assert.equal(newGame().status, "playing");
});

test("winValue: only powers of two are honoured, else 2048", () => {
  assert.equal(E_CONST.WIN_VALUE, 2048);
  assert.equal(winValue(), 2048);
  assert.equal(winValue(1024), 1024);
  assert.equal(winValue(64), 64);
  assert.equal(winValue(1000), 2048);
  assert.equal(winValue(0), 2048);
  assert.equal(winValue(1), 2048);
  assert.equal(winValue(-8), 2048);
  assert.equal(winValue(3.5), 2048);
  assert.equal(winValue(NaN), 2048);
});

test("a custom WIN_VALUE is used by step", () => {
  const old = E_CONST.WIN_VALUE; E_CONST.WIN_VALUE = 16;
  try {
    const n = step(st([[8, 8, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]), "left", seq(0.9, 0.5));
    assert.equal(n.status, "won");
  } finally { E_CONST.WIN_VALUE = old; }
});

test("spawn uses the injected rng", () => {
  const g = Array.from({ length: SIZE }, () => Array(SIZE).fill(0));
  assert.deepEqual(spawn(g, seq(0.999, 0.05)), [3, 3]); assert.equal(g[3][3], 4);
  assert.deepEqual(spawn(g, seq(0, 0.5)), [0, 0]); assert.equal(g[0][0], 2);
});
