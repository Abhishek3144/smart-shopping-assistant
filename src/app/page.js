"use client";

import { useEffect, useRef, useState } from "react";
import { useCartStore } from "@/store/useCartStore";
import { useVoiceRecognition } from "@/hooks/useVoiceRecognition";
import { filterCartItems } from "@/lib/filterCartItems";

const LANGUAGES = [
  { code: "en-US", label: "English (US)" },
  { code: "es-ES", label: "Español" },
  { code: "hi-IN", label: "हिन्दी" },
  { code: "fr-FR", label: "Français" },
  { code: "zh-CN", label: "中文" },
  { code: "ar-SA", label: "العربية" },
];

// Ordered so the cart reads like a walk down the aisles.
const CATEGORY_ORDER = [
  "Produce",
  "Bakery",
  "Dairy",
  "Meat & Seafood",
  "Frozen",
  "Pantry",
  "Beverages",
  "Snacks",
  "Household",
  "Personal Care",
  "Other",
];

const CATEGORY_DOT = {
  Produce: "#4C8B3B",
  Bakery: "#B3791F",
  Dairy: "#3B7A9E",
  "Meat & Seafood": "#C1452D",
  Frozen: "#5FA8C9",
  Pantry: "#8A6A4B",
  Beverages: "#7A4B8A",
  Snacks: "#D9A441",
  Household: "#5B6B6E",
  "Personal Care": "#C1668A",
  Other: "#8A8F87",
};

function formatPrice(value) {
  return `$${Number(value).toFixed(2)}`;
}

function MicIcon({ className }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Z"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <path
        d="M6 11v1a6 6 0 0 0 12 0v-1M12 19v3"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function TrashIcon({ className }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M5 7h14M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2m-9 0 1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CloseIcon({ className }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M6 6l12 12M18 6 6 18"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function TipIcon({ className }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 3c-3.5 0-6 2.6-6 5.8 0 2 1 3.2 1.9 4.2.6.7 1.1 1.2 1.1 2h6c0-.8.5-1.3 1.1-2 .9-1 1.9-2.2 1.9-4.2C18 5.6 15.5 3 12 3Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M10 19h4M10.5 21h3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export default function Home() {
  const items = useCartStore((s) => s.items);
  const searchQuery = useCartStore((s) => s.searchQuery);
  const maxPriceFilter = useCartStore((s) => s.maxPriceFilter);
  const removeItem = useCartStore((s) => s.removeItem);
  const updateQuantity = useCartStore((s) => s.updateQuantity);
  const setSearch = useCartStore((s) => s.setSearch);

  const [language, setLanguage] = useState("en-US");
  const voice = useVoiceRecognition({ language });

  const [isProcessing, setIsProcessing] = useState(false);
  const [nlpError, setNlpError] = useState(null);
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const [suggestion, setSuggestion] = useState(null); // { substitute, seasonal }

  const wasListeningRef = useRef(false);

  // The store skips automatic localStorage rehydration (see useCartStore.js)
  // to avoid a server/client mismatch on first paint. Rehydrate explicitly
  // once mounted, so this update happens after hydration rather than during it.
  useEffect(() => {
    useCartStore.persist.rehydrate();
  }, []);

  // When the mic transitions from listening -> stopped with something said,
  // send it to the NLP route and clear the local transcript buffer.
  useEffect(() => {
    if (wasListeningRef.current && !voice.isListening && voice.transcript.trim()) {
      const text = voice.transcript.trim();
      voice.resetTranscript();
      submitTranscript(text);
    }
    wasListeningRef.current = voice.isListening;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voice.isListening]);

  async function submitTranscript(text) {
    setIsProcessing(true);
    setNlpError(null);

    const {
      items: currentItems,
      addItem,
      removeItem: removeCartItem,
      updateQuantity: updateCartQuantity,
      setSearch: setCartSearch,
      resetCart,
    } = useCartStore.getState();

    try {
      const res = await fetch("/api/nlp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transcript: text,
          currentCart: currentItems.map((i) => ({
            name: i.name,
            quantity: i.quantity,
            category: i.category,
          })),
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setNlpError(data?.error || "Something went wrong understanding that.");
        return;
      }

      switch (data.intent) {
        case "ADD":
          data.items.forEach((item) => {
            // The API validates inventory against mockCatalog. Never add an
            // unavailable item, even if the language model extracted it.
            if (!item.available) return;

            addItem({
              name: item.name,
              quantity: item.quantity || 1,
              category: item.category || "Other",
              price: item.price,
              isSeasonal: item.isSeasonal ?? false,
            });
          });
          break;

        case "REMOVE":
          data.items.forEach((item) => {
            const match = currentItems.find(
              (i) => i.name.toLowerCase() === item.name.toLowerCase()
            );
            if (!match) return;
            const remaining = match.quantity - (item.quantity || match.quantity);
            if (remaining > 0) {
              updateCartQuantity(match.id, remaining);
            } else {
              removeCartItem(match.id);
            }
          });
          break;

        case "SEARCH": {
          const first = data.items[0];
          setCartSearch({
            query: first?.name ?? "",
            maxPrice: first?.maxPrice ?? null,
          });
          break;
        }

        case "CLEAR":
          resetCart();
          break;

        default:
          break;
      }

      setFeedbackMessage(data.feedbackMessage || "");
      setSuggestion(
        data.substitute || data.seasonalSuggestion
          ? { substitute: data.substitute, seasonal: data.seasonalSuggestion }
          : null
      );
    } catch {
      setNlpError("Couldn't reach the assistant. Check your connection and try again.");
    } finally {
      setIsProcessing(false);
    }
  }

  function handleMicClick() {
    if (!voice.isSupported || isProcessing) return;
    if (voice.isListening) {
      voice.stopListening();
    } else {
      setNlpError(null);
      voice.startListening();
    }
  }

  function clearFilters() {
    setSearch({ query: "", maxPrice: null });
  }

  const hasActiveFilters = Boolean(searchQuery) || maxPriceFilter !== null;

  const filteredItems = filterCartItems(items, { searchQuery, maxPriceFilter });
  const cartTotal = items.reduce((sum, item) => sum + Number(item.price || 0) * item.quantity, 0);
  const cartItemCount = items.reduce((sum, item) => sum + item.quantity, 0);

  const grouped = CATEGORY_ORDER.map((category) => ({
    category,
    entries: filteredItems.filter((item) =>
      CATEGORY_ORDER.includes(item.category)
        ? item.category === category
        : category === "Other"
    ),
  })).filter((group) => group.entries.length > 0);

  const activeError = voice.error?.message || nlpError;

  let micStatus = "Tap to speak";
  if (!voice.isSupported) micStatus = "Voice input unavailable";
  else if (isProcessing) micStatus = "Understanding you\u2026";
  else if (voice.isListening) micStatus = "Listening\u2026";
  else if (activeError) micStatus = "Tap to try again";

  return (
    <div className="flex min-h-full flex-col bg-paper text-ink">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-line bg-card/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-card/80">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <div>
            <h1 className="font-sans text-base font-extrabold uppercase tracking-[0.12em] text-ink sm:text-lg">
              Voice Cart
            </h1>
            <p className="text-xs text-ink-soft">Say it, and it&apos;s in the bag.</p>
          </div>
          <select
            aria-label="Voice input language"
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="min-h-11 max-w-[10rem] rounded-full border border-line bg-card px-3 py-2 text-xs font-semibold text-ink-soft shadow-sm outline-none"
          >
            {LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.label}
              </option>
            ))}
          </select>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-3 pb-24 pt-4 sm:px-5 sm:py-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-8 lg:pb-8">
        <div className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-24">
        {/* Voice Search / Filter indicator */}
        {hasActiveFilters && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-card px-3 py-2.5">
            <span className="text-xs font-semibold uppercase tracking-wide text-ink-soft">
              Filtering
            </span>
            {searchQuery && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-paper px-2.5 py-1 text-xs font-medium text-ink">
                &ldquo;{searchQuery}&rdquo;
                <button
                  type="button"
                  onClick={() => setSearch({ query: "" })}
                  aria-label="Clear keyword filter"
                  className="text-ink-soft hover:text-accent"
                >
                  <CloseIcon className="h-3 w-3" />
                </button>
              </span>
            )}
            {maxPriceFilter !== null && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-paper px-2.5 py-1 text-xs font-medium text-ink">
                Under <span className="font-mono">{formatPrice(maxPriceFilter)}</span>
                <button
                  type="button"
                  onClick={() => setSearch({ maxPrice: null })}
                  aria-label="Clear price filter"
                  className="text-ink-soft hover:text-accent"
                >
                  <CloseIcon className="h-3 w-3" />
                </button>
              </span>
            )}
            <button
              type="button"
              onClick={clearFilters}
              className="ml-auto text-xs font-semibold text-accent hover:underline"
            >
              Clear all
            </button>
          </div>
        )}

        {/* Suggestion Banner */}
        {suggestion && (suggestion.substitute || suggestion.seasonal) && (
          <div className="relative rounded-xl border-l-4 border-citrus bg-citrus-soft px-4 py-3 pr-9">
            <button
              type="button"
              onClick={() => setSuggestion(null)}
              aria-label="Dismiss suggestion"
              className="absolute right-2.5 top-2.5 text-ink-soft hover:text-ink"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
            <div className="flex gap-2.5">
              <TipIcon className="mt-0.5 h-4 w-4 shrink-0 text-citrus" />
              <div className="space-y-1 text-sm text-ink">
                {suggestion.substitute && (
                  <p>
                    <span className="font-semibold">Try instead: </span>
                    {suggestion.substitute}
                  </p>
                )}
                {suggestion.seasonal && (
                  <p>
                    <span className="font-semibold">Goes well with: </span>
                    {suggestion.seasonal}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Voice Controller */}
        <section className="flex flex-col items-center gap-4 rounded-2xl border border-line bg-card px-4 py-6 shadow-sm sm:px-6 sm:py-8">
          <div className="relative flex h-28 w-28 items-center justify-center">
            {voice.isListening && (
              <>
                <span className="animate-sonar absolute inset-0 rounded-full bg-accent/40" />
                <span
                  className="animate-sonar absolute inset-0 rounded-full bg-accent/40"
                  style={{ animationDelay: "0.6s" }}
                />
              </>
            )}
            <button
              type="button"
              onClick={handleMicClick}
              disabled={!voice.isSupported || isProcessing}
              aria-label={voice.isListening ? "Stop listening" : "Start voice command"}
              aria-pressed={voice.isListening}
              className={`relative flex h-24 w-24 items-center justify-center rounded-full border-2 border-dashed transition-all duration-200 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 ${
                voice.isListening
                  ? "border-accent bg-accent text-white"
                  : "border-accent/50 bg-card text-accent hover:bg-accent-soft"
              }`}
            >
              {isProcessing ? (
                <span className="h-6 w-6 animate-spin rounded-full border-2 border-white/40 border-t-white" />
              ) : (
                <MicIcon className="h-8 w-8" />
              )}
            </button>
          </div>

          <p className="text-sm font-bold text-ink">{micStatus}</p>

          <div className="flex min-h-12 w-full items-center justify-center rounded-xl bg-paper px-3 py-2 text-center text-sm sm:min-h-14">
            {voice.transcript || voice.interimTranscript ? (
              <p className="text-ink">
                {voice.transcript}
                {voice.interimTranscript && (
                  <span className="text-ink-soft italic"> {voice.interimTranscript}</span>
                )}
              </p>
            ) : (
              <p className="text-ink-soft">
                Try saying &ldquo;add two liters of milk&rdquo;
              </p>
            )}
          </div>

          {feedbackMessage && !activeError && (
            <p className="w-full rounded-lg border border-line bg-card px-3 py-2 text-center text-sm text-ink-soft">
              {feedbackMessage}
            </p>
          )}

          {activeError && (
            <p role="alert" className="w-full rounded-lg bg-accent-soft px-3 py-2 text-center text-sm text-accent">
              {activeError}
            </p>
          )}
        </section>

        </div>

        {/* Cart View */}
        <section className="flex min-w-0 flex-col gap-3">
          <div className="flex items-end justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold uppercase tracking-wide text-ink">
                Your Cart
              </h2>
              <p className="mt-0.5 text-xs text-ink-soft">
                {cartItemCount} item{cartItemCount === 1 ? "" : "s"} in your cart
              </p>
            </div>
            <div className="text-right">
              <p className="font-mono text-lg font-bold text-ink">{formatPrice(cartTotal)}</p>
              {hasActiveFilters && (
                <p className="text-[11px] text-ink-soft">{filteredItems.length} shown</p>
              )}
            </div>
          </div>

          {items.length === 0 && (
            <div className="rounded-xl border border-dashed border-line bg-card px-4 py-8 text-center text-sm text-ink-soft">
              Your cart is empty. Try saying &ldquo;add milk&rdquo; to get started.
            </div>
          )}

          {items.length > 0 && filteredItems.length === 0 && (
            <div className="rounded-xl border border-dashed border-line bg-card px-4 py-8 text-center text-sm text-ink-soft">
              No cart items match your current filters.
            </div>
          )}

          {grouped.map(({ category, entries }) => (
            <div key={category} className="overflow-hidden rounded-xl border border-line bg-card">
              <div className="flex min-h-11 items-center gap-2 border-b border-line bg-paper px-3 py-2">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: CATEGORY_DOT[category] }}
                  aria-hidden="true"
                />
                <span className="text-xs font-extrabold uppercase tracking-wide text-ink-soft">
                  {category}
                </span>
                <span className="ml-auto font-mono text-xs text-ink-soft">{entries.length}</span>
              </div>

              <ul>
                {entries.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center gap-3 border-b border-line px-3 py-3 last:border-b-0"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium capitalize text-ink">
                        {item.name}
                      </p>
                      <div className="mt-0.5 flex items-center gap-2">
                        {item.price > 0 && (
                          <span className="font-mono text-xs text-ink-soft">
                            {formatPrice(item.price)}
                          </span>
                        )}
                        {item.isSeasonal && (
                          <span className="rounded-full bg-citrus-soft px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-citrus">
                            Seasonal
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 rounded-full border border-line px-1.5 py-1">
                      <button
                        type="button"
                        onClick={() => updateQuantity(item.id, item.quantity - 1)}
                        aria-label={`Decrease quantity of ${item.name}`}
                        className="flex h-10 w-10 items-center justify-center rounded-full text-lg text-ink-soft transition-colors hover:bg-paper hover:text-ink active:scale-95"
                      >
                        &minus;
                      </button>
                      <span className="w-6 text-center font-mono text-sm font-semibold text-ink">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateQuantity(item.id, item.quantity + 1)}
                        aria-label={`Increase quantity of ${item.name}`}
                        className="flex h-10 w-10 items-center justify-center rounded-full text-lg text-ink-soft transition-colors hover:bg-paper hover:text-ink active:scale-95"
                      >
                        +
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => removeItem(item.id)}
                      aria-label={`Remove ${item.name} from cart`}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-ink-soft transition-colors hover:bg-accent-soft hover:text-accent active:scale-95"
                    >
                      <TrashIcon className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>

        {/* Mobile cart summary */}
        <div className="fixed inset-x-3 bottom-3 z-20 flex items-center justify-between gap-3 rounded-2xl border border-line bg-card/95 px-4 py-3 shadow-lg backdrop-blur lg:hidden">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">Cart total</p>
            <p className="font-mono text-lg font-bold text-ink">{formatPrice(cartTotal)}</p>
          </div>
          <div className="rounded-full bg-paper px-3 py-2 text-xs font-semibold text-ink">
            {cartItemCount} item{cartItemCount === 1 ? "" : "s"}
          </div>
        </div>
      </main>
    </div>
  );
}
