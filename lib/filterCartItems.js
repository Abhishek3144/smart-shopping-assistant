/**
 * Filters cart items by a keyword (matched against item name, case-insensitive)
 * and/or a maximum price threshold. Used by the Voice Search Bar and the
 * "SEARCH" voice intent (e.g. "apples under $5").
 *
 * @param {Array<{ name: string, price: number }>} items
 * @param {{ searchQuery?: string, maxPriceFilter?: number | null }} filters
 * @returns {Array}
 */
export function filterCartItems(items, { searchQuery = "", maxPriceFilter = null } = {}) {
  return items.filter((item) => {
    const matchesQuery = searchQuery
      ? item.name.toLowerCase().includes(searchQuery.toLowerCase())
      : true;
    const matchesPrice =
      maxPriceFilter !== null && maxPriceFilter !== undefined
        ? item.price <= maxPriceFilter
        : true;
    return matchesQuery && matchesPrice;
  });
}
