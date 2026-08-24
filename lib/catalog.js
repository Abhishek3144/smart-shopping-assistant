import catalog from "../data/mockCatalog.json" with { type: "json" };

/**
 * Finds a catalog entry by exact (case-insensitive) name match.
 * @param {string} name
 * @returns {object | undefined}
 */
export function findByName(name) {
  if (!name) return undefined;
  const needle = name.trim().toLowerCase();
  return catalog.find((entry) => entry.name.toLowerCase() === needle);
}

/**
 * Finds catalog entries whose name contains the given substring
 * (case-insensitive). Useful for fuzzy voice-transcript matches.
 * @param {string} query
 * @returns {object[]}
 */
export function searchByName(query) {
  if (!query) return [];
  const needle = query.trim().toLowerCase();
  return catalog.filter((entry) => entry.name.toLowerCase().includes(needle));
}

/**
 * Validates and enriches extracted shopping items against the real store catalog.
 * Exact matching is intentional for ADD/REMOVE so the cart can never receive
 * an item that is not actually sold by this store.
 * @param {Array<{name: string, quantity?: number, category?: string, maxPrice?: number|null}>} items
 * @returns {Array<object>}
 */
export function validateCatalogItems(items) {
  if (!Array.isArray(items)) return [];

  return items.map((item) => {
    const match = findByName(item?.name);

    return {
      ...item,
      name: match?.name ?? item?.name ?? "",
      category: match?.category ?? item?.category ?? "Other",
      price: match?.price ?? null,
      isSeasonal: match?.isSeasonal ?? false,
      available: Boolean(match),
    };
  });
}

/**
 * Returns all catalog entries currently marked seasonal.
 * @returns {object[]}
 */
export function getSeasonalItems() {
  return catalog.filter((entry) => entry.isSeasonal);
}

export { catalog };
