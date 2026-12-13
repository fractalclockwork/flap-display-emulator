"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { foxLines, nextSpaceCount, spacesOnBoard } = require("./fox");

test("a fox board is the pangram wrapped to the grid, shifted by the space count", () => {
  assert.deepEqual(foxLines(2, 10, 0), ["THE QUICK ", "BROWN FOX "]);
  assert.deepEqual(foxLines(2, 10, 2), ["  THE QUIC", "K BROWN FO"]);
});

test("the space count can be read back from a fox board", () => {
  assert.equal(spacesOnBoard(foxLines(8, 20, 3)), 3);
  assert.equal(spacesOnBoard(["HELLO", "WORLD"]), null);
});

test("the next space count is 0-3 and is not the last run", () => {
  for (const last of [null, 0, 1, 2, 3]) {
    const seen = new Set();
    for (let i = 0; i < 20; i += 1) {
      const next = nextSpaceCount(last, () => i / 20);
      assert.ok(next >= 0 && next <= 3);
      assert.notEqual(next, last);
      seen.add(next);
    }
    assert.equal(seen.size, last == null ? 4 : 3);
  }
});
