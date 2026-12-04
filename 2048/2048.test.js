"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { canMove, move, newGrid, slideLine } = require("./2048.js");

test("equal tiles merge once and contribute to score", () => {
  assert.deepEqual(slideLine([2, 2, 2, 2]), { line: [4, 4, 0, 0], gained: 8 });
  assert.deepEqual(slideLine([2, 2, 4, 0]), { line: [4, 4, 0, 0], gained: 4 });
});

test("moves left and right merge toward the selected wall", () => {
  const leftGrid = newGrid();
  leftGrid[0] = [2, 0, 2, 4];
  assert.deepEqual(move(leftGrid, "left"), { moved: true, gained: 4 });
  assert.deepEqual(leftGrid[0], [4, 4, 0, 0]);

  const rightGrid = newGrid();
  rightGrid[0] = [2, 0, 2, 4];
  assert.deepEqual(move(rightGrid, "right"), { moved: true, gained: 4 });
  assert.deepEqual(rightGrid[0], [0, 0, 4, 4]);
});

test("moves up and down merge toward the selected wall", () => {
  const upGrid = newGrid();
  upGrid[0][0] = 2;
  upGrid[2][0] = 2;
  upGrid[3][0] = 4;
  assert.deepEqual(move(upGrid, "up"), { moved: true, gained: 4 });
  assert.deepEqual(upGrid.map((row) => row[0]), [4, 4, 0, 0]);

  const downGrid = newGrid();
  downGrid[0][0] = 2;
  downGrid[2][0] = 2;
  downGrid[3][0] = 4;
  assert.deepEqual(move(downGrid, "down"), { moved: true, gained: 4 });
  assert.deepEqual(downGrid.map((row) => row[0]), [0, 0, 4, 4]);
});

test("unchanged moves do not report movement or score", () => {
  const grid = newGrid();
  grid[0] = [2, 4, 8, 16];
  assert.deepEqual(move(grid, "left"), { moved: false, gained: 0 });
});

test("game-over detection accounts for empty cells and adjacent pairs", () => {
  const grid = [
    [2, 4, 2, 4],
    [4, 2, 4, 2],
    [2, 4, 2, 4],
    [4, 2, 4, 2]
  ];
  assert.equal(canMove(grid), false);
  grid[0][0] = 4;
  assert.equal(canMove(grid), true);
  grid[0][0] = 0;
  assert.equal(canMove(grid), true);
});