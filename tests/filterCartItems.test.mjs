import { test } from "node:test";
import assert from "node:assert/strict";
import { filterCartItems } from "../lib/filterCartItems.js";

const sampleCart = [
  { id: "1", name: "apples", price: 1.2 },
  { id: "2", name: "pineapple chunks", price: 3.49 },
  { id: "3", name: "salmon fillet", price: 11.49 },
  { id: "4", name: "toothpaste", price: 3.99 },
  { id: "5", name: "whole milk", price: 3.29 },
];

test("returns every item when no filters are active", () => {
  const result = filterCartItems(sampleCart, {});
  assert.equal(result.length, sampleCart.length);
});

test("filters by keyword, case-insensitively, matching substrings", () => {
  const result = filterCartItems(sampleCart, { searchQuery: "APPLE" });
  assert.deepEqual(
    result.map((i) => i.name),
    ["apples", "pineapple chunks"]
  );
});

test("filters by a max price threshold alone", () => {
  const result = filterCartItems(sampleCart, { maxPriceFilter: 5 });
  assert.deepEqual(
    result.map((i) => i.name),
    ["apples", "pineapple chunks", "toothpaste", "whole milk"]
  );
});

test('combines keyword + price for "apples under $5"', () => {
  const result = filterCartItems(sampleCart, { searchQuery: "apples", maxPriceFilter: 5 });
  assert.deepEqual(
    result.map((i) => i.name),
    ["apples"]
  );
});

test('excludes an item that matches the keyword but exceeds the price cap ("toothpaste under $3")', () => {
  const result = filterCartItems(sampleCart, { searchQuery: "toothpaste", maxPriceFilter: 3 });
  assert.equal(result.length, 0);
});

test("returns an empty array when the keyword matches nothing", () => {
  const result = filterCartItems(sampleCart, { searchQuery: "chocolate" });
  assert.equal(result.length, 0);
});

test("treats maxPriceFilter of 0 as a real, restrictive threshold", () => {
  const result = filterCartItems([{ id: "1", name: "free sample", price: 0 }], {
    maxPriceFilter: 0,
  });
  assert.equal(result.length, 1);
});

test("does not mutate the input array", () => {
  const copy = [...sampleCart];
  filterCartItems(sampleCart, { searchQuery: "apple" });
  assert.deepEqual(sampleCart, copy);
});
