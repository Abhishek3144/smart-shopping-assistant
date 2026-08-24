"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

/**
 * @typedef {Object} CartItem
 * @property {string} id
 * @property {string} name
 * @property {number} quantity
 * @property {string} category
 * @property {number} price
 * @property {boolean} isSeasonal
 */

const initialState = {
  items: [],
  searchQuery: "",
  maxPriceFilter: null,
};

function makeId() {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export const useCartStore = create(
  persist(
    (set) => ({
      ...initialState,

      /**
       * Adds a new item, or increments quantity if an item with the same
       * name (case-insensitive) already exists in the cart.
       * @param {Omit<CartItem, "id"> & { id?: string }} item
       */
      addItem: (item) =>
        set((state) => {
          const name = item.name?.trim();
          if (!name) return state;

          const quantity = item.quantity && item.quantity > 0 ? item.quantity : 1;
          const existing = state.items.find(
            (i) => i.name.toLowerCase() === name.toLowerCase()
          );

          if (existing) {
            return {
              items: state.items.map((i) =>
                i.id === existing.id
                  ? { ...i, quantity: i.quantity + quantity }
                  : i
              ),
            };
          }

          const newItem = {
            id: item.id ?? makeId(),
            name,
            quantity,
            category: item.category ?? "Uncategorized",
            price: item.price ?? 0,
            isSeasonal: item.isSeasonal ?? false,
          };

          return { items: [...state.items, newItem] };
        }),

      /**
       * Removes an item by id.
       * @param {string} id
       */
      removeItem: (id) =>
        set((state) => ({
          items: state.items.filter((i) => i.id !== id),
        })),

      /**
       * Sets an item's quantity directly. Removes the item if quantity <= 0.
       * @param {string} id
       * @param {number} quantity
       */
      updateQuantity: (id, quantity) =>
        set((state) => {
          if (quantity <= 0) {
            return { items: state.items.filter((i) => i.id !== id) };
          }
          return {
            items: state.items.map((i) =>
              i.id === id ? { ...i, quantity } : i
            ),
          };
        }),

      /**
       * Updates search query and/or max price filter.
       * @param {{ query?: string, maxPrice?: number | null }} params
       */
      setSearch: ({ query, maxPrice } = {}) =>
        set((state) => ({
          searchQuery: query !== undefined ? query : state.searchQuery,
          maxPriceFilter: maxPrice !== undefined ? maxPrice : state.maxPriceFilter,
        })),

      /** Clears the cart and resets search/filter state. */
      resetCart: () => set({ ...initialState }),
    }),
    {
      name: "smart-shopping-cart", // localStorage key
      // Prevent zustand from synchronously reading localStorage during store
      // creation, which would make the client's first render differ from
      // the server-rendered (localStorage-less) HTML and trigger a React
      // hydration mismatch. Call useCartStore.persist.rehydrate() from a
      // useEffect after mount instead (see app/page.js).
      skipHydration: true,
      partialize: (state) => ({
        items: state.items,
        searchQuery: state.searchQuery,
        maxPriceFilter: state.maxPriceFilter,
      }),
    }
  )
);
