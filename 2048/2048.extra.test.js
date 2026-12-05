"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { SIZE, newGrid, emptyCells, spawn, slideLine, move, canMove, maxTile, winValue } = require("./2048.js");

const withRandom = (seq, fn) => { const o = Math.random; let i = 0; Math.random = () => seq[i++ % seq.length]; try { return fn(); } finally { Math.random = o; } };

test("slideLine: merge priority is toward the wall, no chain merges", () => {
  assert.deepEqual(slideLine([2, 2, 2, 0]), { line: [4, 2, 0, 0], gained: 4 });
  assert.deepEqual(slideLine([0, 2, 2, 2]), { line: [4, 2, 0, 0], gained: 4 }); // line is already oriented
  assert.deepEqual(slideLine([4, 4, 8, 0]), { line: [8, 8, 0, 0], gained: 8 });
  assert.deepEqual(slideLine([2, 4, 2, 4]), { line: [2, 4, 2, 4], gained: 0 });
  assert.deepEqual(slideLine([2, 0, 0, 2]), { line: [4, 0, 0, 0], gained: 4 });
  assert.deepEqual(slideLine([0, 0, 0, 0]), { line: [0, 0, 0, 0], gained: 0 });
  assert.deepEqual(slideLine([8, 8, 8, 8]), { line: [16, 16, 0, 0], gained: 32 });
});

test("slideLine does not mutate its input", () => {
  const l = [2, 2, 0, 4]; slideLine(l); assert.deepEqual(l, [2, 2, 0, 4]);
});

test("move: pure slide (no merge) counts as moved with 0 score", () => {
  for (const [dir, setup, expect] of [
    ["left",  (g) => (g[1][3] = 2), (g) => g[1][0]],
    ["right", (g) => (g[1][0] = 2), (g) => g[1][3]],
    ["up",    (g) => (g[3][2] = 2), (g) => g[0][2]],
    ["down",  (g) => (g[0][2] = 2), (g) => g[3][2]],
  ]) {
    const g = newGrid(); setup(g);
    assert.deepEqual(move(g, dir), { moved: true, gained: 0 }, dir);
    assert.equal(expect(g), 2, dir);
    assert.equal(g.flat().filter(Boolean).length, 1, dir);
  }
});

test("move: every direction on a full 4x4 merges every row/column independently", () => {
  const mk = () => [[2,2,4,4],[2,2,2,2],[8,0,8,0],[0,0,0,2]];
  const g = mk();
  assert.deepEqual(move(g, "left"), { moved: true, gained: 4+8+8+16 });
  assert.deepEqual(g, [[4,8,0,0],[4,4,0,0],[16,0,0,0],[2,0,0,0]]);
  const h = mk();
  assert.deepEqual(move(h, "right"), { moved: true, gained: 4+8+8+16 });
  assert.deepEqual(h, [[0,0,4,8],[0,0,4,4],[0,0,0,16],[0,0,0,2]]);
  const u = [[2,4,0,2],[2,4,0,0],[0,8,0,0],[0,8,0,0]];
  assert.deepEqual(move(u, "up"), { moved: true, gained: 4+8+16 });
  assert.deepEqual(u, [[4,8,0,2],[0,16,0,0],[0,0,0,0],[0,0,0,0]]);
  const d = [[2,4,0,2],[2,4,0,0],[0,8,0,0],[0,8,0,0]];
  assert.deepEqual(move(d, "down"), { moved: true, gained: 4+8+16 });
  assert.deepEqual(d, [[0,0,0,0],[0,0,0,0],[0,8,0,0],[4,16,0,2]]);
});

test("move: no-op in each direction leaves grid untouched", () => {
  const cases = { left: [[2,0,0,0]], right: [[0,0,0,2]] };
  const g = newGrid(); g[0][0] = 2; assert.deepEqual(move(g, "left"), { moved: false, gained: 0 });
  assert.deepEqual(move(g, "up"), { moved: false, gained: 0 });
  const h = newGrid(); h[3][3] = 2;
  assert.deepEqual(move(h, "right"), { moved: false, gained: 0 });
  assert.deepEqual(move(h, "down"), { moved: false, gained: 0 });
  assert.equal(h[3][3], 2);
});

test("move: a locked full board reports no movement in all four directions", () => {
  const g = [[2,4,2,4],[4,2,4,2],[2,4,2,4],[4,2,4,2]];
  for (const d of ["left","right","up","down"]) assert.deepEqual(move(g, d), { moved: false, gained: 0 });
});

test("canMove: horizontal-only and vertical-only pairs, including last row/col", () => {
  // 16 distinct values: no equal neighbours anywhere, so exactly one pair is introduced per case
  const base = () => Array.from({ length: 4 }, (_, r) => Array.from({ length: 4 }, (_, c) => 2 ** (r * 4 + c + 1)));
  assert.equal(canMove(base()), false);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) {
    const g = base(); g[r][c + 1] = g[r][c];
    assert.equal(canMove(g), true, `horizontal pair at ${r},${c}`);
  }
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
    const g = base(); g[r + 1][c] = g[r][c];
    assert.equal(canMove(g), true, `vertical pair at ${r},${c}`);
  }
});

test("canMove: a single empty cell is enough, board with all zeros movable", () => {
  const g = [[2,4,2,4],[4,2,4,2],[2,4,2,4],[4,2,4,0]];
  assert.equal(canMove(g), true);
  assert.equal(canMove(newGrid()), true);
});

test("emptyCells / maxTile", () => {
  const g = newGrid(); g[1][2] = 8; g[3][0] = 64;
  assert.equal(emptyCells(g).length, 14);
  assert.ok(!emptyCells(g).some(([r, c]) => (r === 1 && c === 2) || (r === 3 && c === 0)));
  assert.equal(maxTile(g), 64);
  assert.equal(maxTile(newGrid()), 0);
});

test("spawn: only fills an empty cell, returns its coords, never overwrites", () => {
  const g = [[2,4,2,4],[4,2,4,2],[2,4,2,4],[4,2,4,0]];
  const before = JSON.stringify(g);
  const pos = spawn(g);
  assert.deepEqual(pos, [3, 3]);
  assert.ok(g[3][3] === 2 || g[3][3] === 4);
  g[3][3] = 0; assert.equal(JSON.stringify(g), before);
});

test("spawn: full board returns null and changes nothing", () => {
  const g = [[2,4,2,4],[4,2,4,2],[2,4,2,4],[4,2,4,2]];
  assert.equal(spawn(g), null);
  assert.deepEqual(g, [[2,4,2,4],[4,2,4,2],[2,4,2,4],[4,2,4,2]]);
});

test("spawn: values are only 2 or 4, 2 is far more common, 4 does occur", () => {
  const counts = { 2: 0, 4: 0 };
  for (let i = 0; i < 20000; i++) { const g = newGrid(); const [r, c] = spawn(g); counts[g[r][c]]++; assert.ok(g[r][c] === 2 || g[r][c] === 4); }
  assert.ok(counts[2] > counts[4] * 4, JSON.stringify(counts));
  assert.ok(counts[4] > 0);
});

test("spawn: can reach every cell (random index covers the range)", () => {
  const seen = new Set();
  for (let i = 0; i < SIZE * SIZE; i++) {
    const g = newGrid(); const p = withRandom([i / 16 + 0.001, 0.5], () => spawn(g)); seen.add(p.join());
  }
  assert.equal(seen.size, 16);
});

test("winValue defaults to 2048", () => { assert.equal(winValue(), 2048); assert.ok(Number.isInteger(Math.log2(winValue()))); });
