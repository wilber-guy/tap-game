import assert from "node:assert/strict";
import { test } from "node:test";
import { CATEGORY_FAMILIES, categoryKey, cooldownClashes, pickFamilies } from "./categories.ts";

test("categoryKey folds plurals, case and punctuation", () => {
  assert.equal(categoryKey("Fruits"), categoryKey("fruit"));
  assert.equal(categoryKey("Kitchen Tools!"), categoryKey("kitchen tool"));
  assert.equal(categoryKey("Berries"), categoryKey("Berry"));
  assert.equal(categoryKey("Things that are cold"), categoryKey("that are cold"));
  assert.notEqual(categoryKey("Tropical fruit"), categoryKey("Fruit"));
  assert.equal(categoryKey("Glass"), "glass");
});

test("pickFamilies returns distinct families", () => {
  const f = pickFamilies(5);
  assert.equal(f.length, 5);
  assert.equal(new Set(f).size, 5);
  assert.equal(pickFamilies(99).length, CATEGORY_FAMILIES.length);
});

test("cooldownClashes matches loosely and skips the puzzle itself", () => {
  const uses = [
    { label: "Fruits", day: "2026-12-01", puzzleId: 1, status: "accepted" },
    { label: "Color", day: "2026-12-02", puzzleId: 2, status: "draft" },
  ];
  assert.deepEqual(cooldownClashes(["Fruit", "Bird"], uses).map((c) => c.label), ["Fruit"]);
  assert.deepEqual(cooldownClashes(["Colors"], uses, 2), []);
});
