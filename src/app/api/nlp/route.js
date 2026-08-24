import { GoogleGenAI } from "@google/genai";
import catalog from "@/data/mockCatalog.json";
import { validateCatalogItems } from "@/lib/catalog";

const MODEL = "gemini-3.6-flash";

const CATEGORIES = [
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

const RESPONSE_SCHEMA = {
  type: "object",

  properties: {
    intent: {
      type: "string",
      enum: ["ADD", "REMOVE", "SEARCH", "CLEAR"],
    },

    items: {
      type: "array",

      items: {
        type: "object",

        properties: {
          name: {
            type: "string",
          },

          quantity: {
            type: "integer",
            minimum: 1,
          },

          category: {
            type: "string",
            enum: CATEGORIES,
          },

          maxPrice: {
            type: ["number", "null"],
          },
        },

        required: [
          "name",
          "quantity",
          "category",
          "maxPrice",
        ],

        additionalProperties: false,
      },
    },

    substitute: {
      type: ["string", "null"],
    },

    seasonalSuggestion: {
      type: ["string", "null"],
    },

    feedbackMessage: {
      type: "string",
    },
  },

  required: [
    "intent",
    "items",
    "substitute",
    "seasonalSuggestion",
    "feedbackMessage",
  ],

  additionalProperties: false,
};

const SYSTEM_PROMPT = `
You are the intent-parsing engine for a voice-controlled grocery shopping cart.

Your job is to understand the user's shopping command and return structured data.

SUPPORTED INTENTS:

ADD:
The user wants to add one or more products.

REMOVE:
The user wants to remove products or decrease their quantity.

SEARCH:
The user wants to search for products or filter products.

CLEAR:
The user wants to empty the entire cart.

RULES:

1. Extract every product explicitly mentioned by the user.

2. Extract the requested quantity.
If no quantity is specified, use 1.

3. Quantity must always be a positive whole number.

4. Translate product names to English.

5. Use lowercase product names.

6. Prefer the exact product name from the provided catalog when possible.

7. Do NOT invent products.

8. Do NOT decide whether a product is available.
The application will validate availability against the store catalog.

9. For SEARCH, a product may be outside the catalog.
The application will determine whether it is available.

10. maxPrice should contain the user's budget limit when specified.

Example:
"apples under 5 dollars"
=> maxPrice: 5

11. If no budget is specified:
maxPrice: null

12. For CLEAR:
items must be an empty array.

13. Never create an item that the user did not mention.

14. Keep feedbackMessage short and friendly.

15. Return ONLY the requested structured response.

The catalog is provided to help normalize product names.
The catalog itself is the application's source of truth for availability.

The current cart is provided only for context.
`;

function jsonError(message, status, details = null) {
  return Response.json(
    {
      error: message,
      ...(details ? { details } : {}),
    },
    { status }
  );
}

// Only send the fields Gemini actually needs.
const catalogContext = catalog.map((item) => ({
  name: item.name,
  category: item.category,
  price: item.price,
  isSeasonal: item.isSeasonal,
  season: item.season,
  substitutes: item.substitutes,
  pairsWith: item.pairsWith,
}));

export async function POST(request) {
  let body;

  // --------------------------------
  // Request validation
  // --------------------------------

  try {
    body = await request.json();
  } catch {
    return jsonError(
      "Request body must be valid JSON.",
      400
    );
  }

  const { transcript, currentCart } = body ?? {};

  if (
    typeof transcript !== "string" ||
    transcript.trim().length === 0
  ) {
    return jsonError(
      "`transcript` is required and must be a non-empty string.",
      400
    );
  }

  if (transcript.length > 1000) {
    return jsonError(
      "`transcript` exceeds the 1000 character limit.",
      400
    );
  }

  if (
    currentCart !== undefined &&
    !Array.isArray(currentCart)
  ) {
    return jsonError(
      "`currentCart` must be an array when provided.",
      400
    );
  }

  // --------------------------------
  // Gemini configuration
  // --------------------------------

  const apiKey = process.env.GEMINI_API_KEY;
  console.log("Gemini key loaded:", !!apiKey);
  console.log(
  "Gemini key preview:",
  apiKey
    ? `${apiKey.slice(0, 6)}...${apiKey.slice(-4)}`
    : "MISSING"
);
console.log("Gemini model:", MODEL);

  if (!apiKey) {
    console.error(
      "Missing GEMINI_API_KEY environment variable."
    );

    return jsonError(
      "NLP service is not configured.",
      500
    );
  }

  const client = new GoogleGenAI({
    apiKey,
  });

  // --------------------------------
  // Cart context
  // --------------------------------

  const cartContext = (currentCart ?? []).map((item) => ({
    name: item?.name,
    quantity: item?.quantity,
    category: item?.category,
  }));

  // --------------------------------
  // Gemini prompt
  // --------------------------------

  const prompt = `
USER TRANSCRIPT:
${transcript}

CURRENT CART:
${JSON.stringify(cartContext)}

STORE CATALOG:
${JSON.stringify(catalogContext)}
`;

  // --------------------------------
  // Gemini request
  // --------------------------------

  let response;

  try {
    response = await client.models.generateContent({
      model: MODEL,

      contents: `${SYSTEM_PROMPT}\n\n${prompt}`,

      config: {
        temperature: 0.2,

        responseMimeType: "application/json",

        responseSchema: RESPONSE_SCHEMA,
      },
    });
  } catch (err) {
    console.error("Gemini request failed:", err);

    const status = err?.status;

    if (status === 404) {
      return jsonError(
        `Gemini model "${MODEL}" was not found or is not available.`,
        502
      );
    }

    if (status === 401 || status === 403) {
      return jsonError(
        "Gemini API authentication failed.",
        500
      );
    }

    if (status === 429) {
      return jsonError(
        "Gemini API rate limit reached. Please try again shortly.",
        429
      );
    }

    return jsonError(
      "Gemini NLP service is temporarily unavailable.",
      503
    );
  }

  // --------------------------------
  // Extract Gemini response
  // --------------------------------

  const raw = response?.text;

  if (!raw) {
    console.error(
      "Gemini returned an empty response."
    );

    return jsonError(
      "Gemini NLP service returned an empty response.",
      502
    );
  }

  // --------------------------------
  // Parse Gemini JSON
  // --------------------------------

  let parsed;

  try {
    parsed = JSON.parse(raw);
  } catch {
    console.error(
      "Invalid Gemini JSON:",
      raw
    );

    return jsonError(
      "Gemini NLP service returned malformed output.",
      502
    );
  }

  // --------------------------------
  // Response validation
  // --------------------------------

  if (
    !["ADD", "REMOVE", "SEARCH", "CLEAR"].includes(
      parsed.intent
    )
  ) {
    return jsonError(
      "Gemini returned an invalid intent.",
      502
    );
  }

  if (!Array.isArray(parsed.items)) {
    return jsonError(
      "Gemini returned malformed items.",
      502
    );
  }

  // Validate quantities ourselves.
  // Never rely completely on the model.
  for (const item of parsed.items) {
    if (
      !Number.isInteger(item.quantity) ||
      item.quantity < 1
    ) {
      return jsonError(
        "Gemini returned an invalid quantity.",
        502
      );
    }
  }

  // --------------------------------
  // CATALOG VALIDATION
  // --------------------------------
  //
  // Gemini = language understanding
  //
  // Catalog = store inventory authority
  //

  const enrichedItems = validateCatalogItems(
    parsed.items
  );

  const unavailableItems = enrichedItems
    .filter((item) => !item.available)
    .map((item) => item.name)
    .filter(Boolean);

  const availableItems = enrichedItems
    .filter((item) => item.available)
    .map((item) => item.name)
    .filter(Boolean);

  let feedbackMessage =
    parsed.feedbackMessage || "";

  // --------------------------------
  // ADD
  // --------------------------------

  if (
    parsed.intent === "ADD" &&
    unavailableItems.length > 0
  ) {
    const unavailableText =
      unavailableItems.join(", ");

    if (availableItems.length > 0) {
      feedbackMessage =
        `Added ${availableItems.join(", ")}. ` +
        `Sorry, ${unavailableText} is not available in this store.`;
    } else {
      feedbackMessage =
        `Sorry, ${unavailableText} is not available in this store.`;
    }
  }

  // --------------------------------
  // REMOVE
  // --------------------------------

  else if (
    parsed.intent === "REMOVE" &&
    unavailableItems.length > 0
  ) {
    feedbackMessage =
      `Sorry, ${unavailableItems.join(", ")} is not available in this store.`;
  }

  // --------------------------------
  // SEARCH
  // --------------------------------

  else if (
    parsed.intent === "SEARCH" &&
    unavailableItems.length > 0
  ) {
    feedbackMessage =
      `Sorry, ${unavailableItems.join(", ")} is not available in this store.`;
  }

  // --------------------------------
  // CLEAR
  // --------------------------------

  else if (parsed.intent === "CLEAR") {
    feedbackMessage =
      parsed.feedbackMessage ||
      "Your cart has been cleared.";
  }

  // --------------------------------
  // Final response
  // --------------------------------

  return Response.json(
    {
      ...parsed,
      items: enrichedItems,
      feedbackMessage,
    },
    {
      status: 200,
    }
  );
}