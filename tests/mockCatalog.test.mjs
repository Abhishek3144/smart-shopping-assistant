import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { findByName, validateCatalogItems } from "../lib/catalog.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const catalog = JSON.parse(
  readFileSync(join(__dirname, "..", "data", "mockCatalog.json"), "utf-8")
);

const VALID_CATEGORIES = [
  "Produce",
  "Dairy",
  "Bakery",
  "Meat & Seafood",
  "Pantry",
  "Frozen",
  "Beverages",
  "Snacks",
  "Household",
  "Personal Care",
  "Other",
];

test("catalog is a non-empty array", () => {
  assert.ok(Array.isArray(catalog));
  assert.ok(catalog.length > 0);
});

test("every catalog entry has the required shape", () => {
  for (const entry of catalog) {
    assert.equal(typeof entry.name, "string");
    assert.equal(typeof entry.category, "string");
    assert.equal(typeof entry.price, "number");
    assert.equal(typeof entry.isSeasonal, "boolean");
    assert.ok(Array.isArray(entry.substitutes));
    assert.ok(Array.isArray(entry.pairsWith));
    assert.ok(
      VALID_CATEGORIES.includes(entry.category),
      `unexpected category "${entry.category}" for "${entry.name}"`
    );
  }
});

test("catalog item names are unique", () => {
  const names = catalog.map((c) => c.name.toLowerCase());
  assert.equal(new Set(names).size, names.length);
});

test("seasonal items declare a season", () => {
  for (const entry of catalog) {
    if (entry.isSeasonal) {
      assert.ok(entry.season, `"${entry.name}" is seasonal but has no season`);
    }
  }
});

test('catalog contains "apples" priced under $5, for the "apples under $5" example', () => {
  const apples = catalog.find((c) => c.name === "apples");
  assert.ok(apples);
  assert.ok(apples.price < 5);
});


test("findByName matches catalog items case-insensitively", () => {
  assert.equal(findByName("APPLES")?.name, "apples");
});

test("findByName ignores surrounding whitespace", () => {
  assert.equal(findByName("  apples  ")?.name, "apples");
});

test("findByName does not accept an item outside the store inventory", () => {
  assert.equal(findByName("chocolate"), undefined);
});

test("validateCatalogItems marks available items and enriches them from the catalog", () => {
  const [item] = validateCatalogItems([{
    name: "apples",
    quantity: 2,
    category: "Other",
  }]);

  assert.equal(item.available, true);
  assert.equal(item.name, "apples");
  assert.equal(item.category, "Produce");
  assert.equal(item.price, 1.2);
});

test("validateCatalogItems rejects unavailable items without inventing a price", () => {
  const [item] = validateCatalogItems([{
    name: "chocolate",
    quantity: 1,
    category: "Other",
  }]);

  assert.equal(item.available, false);
  assert.equal(item.price, null);
});

test("catalog contains representative daily-store inventory", () => {
  const requiredDailyItems = [
    "potatoes",
    "carrots",
    "whole wheat bread",
    "cooking oil",
    "flour",
    "sugar",
    "salt",
    "cereal",
    "tea",
    "toilet paper",
    "laundry detergent",
    "hand soap",
  ];

  for (const name of requiredDailyItems) {
    assert.ok(findByName(name), `missing daily-store item: ${name}`);
  }
});
