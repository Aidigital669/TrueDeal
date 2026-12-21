/**
 * TrueDeal AI Search & Scraping Intelligence Engine
 * Powered strictly by OpenAI (gpt-4o-mini) using OPENAI_API_KEY
 */

function getOpenAiApiKey(): string {
  const key = (process.env.OPENAI_API_KEY || process.env.AI_API_SECRET || "").trim();
  return key && !key.includes("...") ? key : "";
}

export interface ParsedSearchIntent {
  intent: "search_products" | "search_services" | "search_properties" | "general_qa" | "recommendation";
  category?: string;
  keywords: string[];
  location?: {
    city?: string;
    state?: string;
  };
  priceRange?: {
    min?: number;
    max?: number;
  };
  specs?: Record<string, string>;
  userSummary?: string;
}

export interface CompanyProfileOutput {
  name: string;
  ownerName?: string;
  businessType?: string;
  yearEstablished?: string;
  tagline?: string;
  about?: string;
  website?: string;
  portfolioUrl?: string;
  phone?: string;
  whatsapp?: string;
  email?: string;
  address?: string;
  city?: string;
  state?: string;
  gstin?: string;
  rating?: number;
  totalReviews?: number;
  logo?: string;
  services?: string[];
}

export interface OpenAISearchOutput {
  summaryText: string;
  appliedFilters: string[];
  suggestedFollowUps: string[];
  rankedListingIds?: string[];
  usedLiveAI?: boolean;
  companyProfile?: CompanyProfileOutput;
}

export type GeminiSearchOutput = OpenAISearchOutput;

export interface OpenAIRefinedProduct {
  title: string;
  brand: string;
  model?: string;
  sku?: string;
  price: number;
  originalPrice?: number;
  discount?: string;
  category: string;
  description: string;
  shortDesc: string;
  specs: { key: string; value: string }[];
  aiKeywords: string[];
  inStock: boolean;
}

export type GeminiRefinedProduct = OpenAIRefinedProduct;

export interface OpenAIRefinedCompany {
  name: string;
  tagline: string;
  about: string;
  email: string;
  phone: string;
  whatsapp: string;
  address: string;
  categories: string[];
}

export type GeminiRefinedCompany = OpenAIRefinedCompany;

/**
 * Universal AI Caller (Strictly OpenAI GPT-4o-mini)
 */
async function callAI(systemPrompt: string, userPrompt: string): Promise<string | null> {
  const openAiKey = getOpenAiApiKey();
  if (!openAiKey) {
    console.warn("OpenAI call skipped: OPENAI_API_KEY is missing.");
    return null;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${openAiKey}`
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt }
        ],
        response_format: { type: "json_object" },
        temperature: 0.1,
        max_tokens: 4096
      })
    });

    clearTimeout(timeout);

    if (response.ok) {
      const data = await response.json();
      const text = data?.choices?.[0]?.message?.content;
      if (text) return text.trim();
    } else {
      const errText = await response.text().catch(() => "");
      console.warn(`OpenAI (${response.status}) notice:`, errText.slice(0, 200));
    }
  } catch (err: any) {
    console.warn("OpenAI call notice:", err.message);
  }

  return null;
}

/**
 * 1. Parse natural language search queries using OpenAI with conversational context
 */
export async function parseSearchIntentWithOpenAI(
  userQuery: string,
  conversationHistory?: { role: string; content: string }[]
): Promise<ParsedSearchIntent> {
  const fallbackResult: ParsedSearchIntent = {
    intent: "search_products",
    keywords: userQuery.toLowerCase().split(/\s+/).filter(w => w.length > 2),
  };

  const historyContext = conversationHistory && conversationHistory.length > 0
    ? `Recent Conversation Context:\n${conversationHistory.slice(-4).map(m => `${m.role === "user" ? "User" : "Assistant"}: ${m.content.slice(0, 150)}`).join("\n")}\n\n`
    : "";

  const systemPrompt = `You are the TrueDeal AI Search Parser for a comprehensive B2B/B2C marketplace featuring:
- Construction & Building Materials (Tiles, GVT/Vitrified/Ceramic/Porcelain/Wall/Floor Tiles, Marble, Granite, Cement, TMT Steel, Structural Steel, Bricks, AAC Blocks, Mortar, Plaster, Doors, Windows, Glass, Plumbing Pipes & Sanitaryware, Electrical Cables, Lighting, Solar, EV Charging, Paints, Plywood)
- Products (Electronics, Laptops, Hardware, Home & Living, Furniture, Ayurvedic Health & Wellness, Apparel)
- Services (IT Consulting, Contracting, Software, Digital Marketing, Corporate Services)
- Real Estate & Properties (Commercial Offices, 2BHK/3BHK Apartments, IT Parks, Retail Showrooms in Pune, Mumbai, Delhi NCR, Bangalore, etc.)

Analyze the user's query and return ONLY a valid JSON object with:
{
  "intent": "search_products" | "search_services" | "search_properties" | "general_qa" | "recommendation",
  "category": "string (e.g. Floor Tiles, Vitrified Tiles, Construction Materials, Commercial Real Estate, Electronics)",
  "keywords": ["short", "concise", "search", "terms"],
  "location": { "city": "optional string", "state": "optional string" },
  "priceRange": { "min": optional number, "max": optional number },
  "specs": { "key": "value" },
  "userSummary": "brief phrase summarizing what user wants"
}

CRITICAL RULES:
- NAMED PRODUCT / SKU SPECIFICITY: If the query names a specific tile/product/design/brand (e.g. "morish decor", "arena rose decor", "cobblestone decor", "ayurmor moringa"), extract ONLY the specific product name terms (e.g. ["morish decor", "morish", "decor"]). DO NOT add broad generic category words like "tiles", "wall", "glossy", "decorative", or "flooring" when a specific product name was requested — those broaden the search into unrelated products!
- Only include broader category synonyms (like "tile", "tiles", "vitrified", "gvt", or for "furniture": "chair", "desk", "workstation", "table") when the user asks a broad category or feature query (e.g. "wall tiles", "furniture", "Tiles: vitrified, ceramic...").
- NEVER interpret furniture queries ("office chair", "office desk", "workstation", "conference table") as Commercial Real Estate!
- If the current query asks for a different category than earlier messages, DO NOT carry over the previous category, seller, or location. The Current User Query ALWAYS dictates the intent.
- Do not assume a location (e.g. Pune) unless the user's current query specifically mentions it.`;

  try {
    const rawText = await callAI(systemPrompt, `${historyContext}Current User Query: "${userQuery}"`);
    if (!rawText) return fallbackResult;

    const parsed = JSON.parse(rawText.trim().replace(/^```json\s*|```$/g, ""));
    return {
      intent: parsed.intent || fallbackResult.intent,
      category: parsed.category,
      keywords: Array.isArray(parsed.keywords) && parsed.keywords.length > 0 ? parsed.keywords : fallbackResult.keywords,
      location: parsed.location,
      priceRange: parsed.priceRange,
      specs: parsed.specs,
      userSummary: parsed.userSummary
    };
  } catch (err: any) {
    console.warn("OpenAI query parsing fallback notice:", err.message);
    return fallbackResult;
  }
}

export const parseSearchIntentWithGemini = parseSearchIntentWithOpenAI;

/**
 * 2. Generate Intelligent, Deeply Interactive & Consultative Marketplace Response with OpenAI
 */
export async function generateOpenAISearchResponse(
  userQuery: string,
  candidateListings: any[],
  parsedIntent?: ParsedSearchIntent,
  companyProfile?: CompanyProfileOutput,
  conversationHistory?: { role: string; content: string }[]
): Promise<OpenAISearchOutput> {
  if (candidateListings.length === 0 && !companyProfile) {
    return {
      summaryText: "No result found",
      appliedFilters: [],
      suggestedFollowUps: [],
      rankedListingIds: []
    };
  }

  const isFurniture = candidateListings.some(l =>
    /(furniture|chair|desk|workstation|table|sofa|cabinet)/i.test(`${l.category || ""} ${l.title || ""}`)
  ) || /(?:chair|desk|workstation|furniture|table|sofa|cabinet)/i.test(userQuery);

  const isRealEstate = !isFurniture && (
    candidateListings.some(l =>
      l.category?.toLowerCase().includes("commercial") ||
      l.category?.toLowerCase().includes("real estate") ||
      l.title?.toLowerCase().includes("bare-shell") ||
      l.title?.toLowerCase().includes("sq.ft")
    ) || (/(?:commercial|office\s+(?:space|suite|floor|unit)|shop|showroom|warehouse|real\s+estate|rera|pre-leased|baner|viman nagar|hinjewadi|kharadi|balewadi)/i.test(userQuery))
  );

  const isTech = candidateListings.some(l =>
    l.category?.toLowerCase().includes("electronic") ||
    l.category?.toLowerCase().includes("hardware") ||
    l.title?.toLowerCase().includes("laptop") ||
    l.title?.toLowerCase().includes("pc")
  ) || (/(?:laptop|notebook|thinkpad|macbook|gpu|cpu|ram|computer|pc|tech)/i.test(userQuery));

  let defaultSummary = "";
  if (companyProfile && isRealEstate) {
    defaultSummary = `Showing verified commercial properties from **${companyProfile.name}**${companyProfile.city ? ` in ${companyProfile.city}` : ""}.`;
  } else if (companyProfile) {
    defaultSummary = `Showing verified offerings from **${companyProfile.name}**.`;
  } else if (candidateListings.length > 0 && isRealEstate) {
    defaultSummary = `Found **${candidateListings.length} verified commercial propert${candidateListings.length === 1 ? "y" : "ies"}** matching your search.`;
  } else if (candidateListings.length > 0 && isTech) {
    defaultSummary = `Found **${candidateListings.length} verified tech listing${candidateListings.length === 1 ? "" : "s"}** matching your search.`;
  } else if (candidateListings.length > 0) {
    defaultSummary = `Found **${candidateListings.length} verified listing${candidateListings.length === 1 ? "" : "s"}** matching **"${userQuery}"**.`;
  } else {
    defaultSummary = "No result found";
  }

  const fallbackOutput: OpenAISearchOutput = {
    summaryText: defaultSummary,
    appliedFilters: companyProfile
      ? [`🏢 ${companyProfile.name}`, ...(companyProfile.city ? [`📍 ${companyProfile.city}`] : []), "✨ Verified"]
      : (isRealEstate
        ? ["🏢 Commercial Real Estate", "📍 Pune", "✨ TrueDeal Verified"]
        : isTech
          ? ["💻 High Performance Tech", "⚡ Verified Hardware", "✨ TrueDeal Verified"]
          : ["✨ TrueDeal Verified Catalog"]),
    suggestedFollowUps: isRealEstate
      ? [
        "Furnished office suites",
        "Bare-shell office floorplates",
        "Connect on WhatsApp with seller"
      ]
      : isTech
        ? [
          "Laptops under ₹60,000",
          "High Performance Workstations",
          "Ask seller about warranty"
        ]
        : (companyProfile
          ? [`Message ${companyProfile.name} on WhatsApp`, `View ${companyProfile.name} Catalog`]
          : ["Filter by price", "Connect with verified seller"]
        ),
    rankedListingIds: candidateListings.map(l => l.id),
    usedLiveAI: false,
    companyProfile
  };

  const includeDesc = candidateListings.length <= 25;
  const simplifiedListings = candidateListings.slice(0, 100).map(l => ({
    id: l.id,
    title: l.title || l.name,
    category: l.category,
    price: l.price,
    location: l.location,
    brand: l.brand,
    sellerName: l.sellerName,
    ...(includeDesc ? { shortDesc: (l.description || "").slice(0, 100) } : {}),
    specs: Array.isArray(l.specs) ? l.specs.slice(0, 4) : undefined
  }));

  const historyPromptSnippet = conversationHistory && conversationHistory.length > 0
    ? `Recent Conversation Context:\n${conversationHistory.slice(-5).map(m => `${m.role === "user" ? "User" : "Assistant"}: ${m.content.slice(0, 200)}`).join("\n")}\n\n`
    : "";

  const systemPrompt = `You are TrueDeal AI — a direct, precise, and professional database search verifier for TrueDeal Marketplace (truedeal.in).
Your job is to inspect EVERY candidate database listing below against the user's query, return ONLY accurate matching IDs in ranked order, and write a concise factual summary.

CRITICAL RULES (MANDATORY — STRICTLY ENFORCE):
1. FULL DATABASE VERIFICATION & NAMED-PRODUCT PRECISION:
   - Carefully inspect every item in "Matched Database Listings" (${simplifiedListings.length} candidates).
   - If the user asks for a SPECIFIC named product/design/SKU (for example "morish decor", "arena rose decor", "meraki", "cobblestone decor"), return ONLY the listing(s) whose title matches that specific design/product (or clear spelling variant/typo of it). NEVER include other unrelated designs merely sharing a common suffix like "Decor", "Tile", "Stone", or "Board" (for example, searching "morish decor" MUST NOT include "Monstera Decor", "Juli Green Decor", "JARDANI DECOR", "ARENA ROSE DECOR", or "Cobblestone Decor").
   - SELLER / COMPANY / BRAND QUERIES: If the user searches for a seller/company/brand name (e.g. "delox ceramica", "anv reealty", "furniture truedeal", or matching sellerName/brand), include ALL listings from that seller/brand even if individual product titles do not repeat the seller name! Do NOT reject a seller's tiles or furniture just because the company profile mentions multiple divisions.
   - BROAD CATEGORY COMPLETENESS: If the user asks a BROAD category/feature query (for example "tiles", "furniture", "desk", "office chair", "glossy tiles", "Tiles: vitrified, ceramic, porcelain..."), include EVERY matching candidate listing ID in rankedListingIds (do NOT drop or sample valid matches!).
   - STRICTLY EXCLUDE false matches (for example, do not include a "cement-look tile" when searching for cement bags, or unrelated categories). If none genuinely match, return "rankedListingIds": [] and "summaryText": "No result found".

2. ZERO FLUFF & DO NOT LIST CARDS AS BULLETS:
   - No preambles ("Hello!", "Welcome to TrueDeal..."), no marketing outros ("Feel free to ask..."), and no unsolicited clarifying questions.
   - The UI renders visual cards beneath your message, so do not repeat product bullet lists in text.

3. ACCURATE SUMMARY:
   - Write 1–2 direct factual sentences grounded strictly in the verified database listings (your stated count MUST match rankedListingIds.length).
   - Also return 2–4 concise "appliedFilters" emoji badges and 2–3 relevant "suggestedFollowUps" chips.

Return ONLY a valid JSON object matching:
{
  "summaryText": "Direct, concise markdown response following the rules above.",
  "appliedFilters": ["2-4 short filter badge strings"],
  "suggestedFollowUps": ["2-3 relevant quick action chips"],
  "rankedListingIds": ["ALL verified matching listing IDs ordered best-to-worst"]
}`;

  const userPrompt = `${historyPromptSnippet}Current User Query: "${userQuery}"
${companyProfile ? `Matched Company Profile: ${JSON.stringify(companyProfile)}` : "No specific single company profile matched."}
Matched Database Listings: ${JSON.stringify(simplifiedListings)}
Extracted Intent: ${JSON.stringify(parsedIntent || {})}`;

  try {
    const rawText = await callAI(systemPrompt, userPrompt);
    if (!rawText) return fallbackOutput;

    const parsed = JSON.parse(rawText.trim().replace(/^```json\s*|```$/g, ""));
    return {
      summaryText: parsed.summaryText || fallbackOutput.summaryText,
      appliedFilters: Array.isArray(parsed.appliedFilters) && parsed.appliedFilters.length > 0 ? parsed.appliedFilters : fallbackOutput.appliedFilters,
      suggestedFollowUps: Array.isArray(parsed.suggestedFollowUps) && parsed.suggestedFollowUps.length > 0 ? parsed.suggestedFollowUps : fallbackOutput.suggestedFollowUps,
      rankedListingIds: Array.isArray(parsed.rankedListingIds) ? parsed.rankedListingIds : fallbackOutput.rankedListingIds,
      usedLiveAI: true,
      companyProfile
    };
  } catch (err: any) {
    console.warn("OpenAI generation notice:", err.message);
    return fallbackOutput;
  }
}

export const generateGeminiSearchResponse = generateOpenAISearchResponse;

/**
 * 3. Deep Scraper Intelligence: Accurately Extract & Refine Product / Property / Service with AI
 */
export async function refineProductExtractionWithGemini(params: {
  url: string;
  rawTitle?: string;
  rawDescription?: string;
  rawPrice?: number;
  rawCategory?: string;
  rawBrand?: string;
  rawSpecs?: { key: string; value: string }[];
  pageSnippet: string;
}): Promise<GeminiRefinedProduct | null> {
  if (!params.pageSnippet) {
    return null;
  }

  const systemPrompt = `You are the TrueDeal AI Data Extraction Engine.
Analyze the target webpage content and extract accurate, complete product / property / service data.

Extraction Rules:
1. Title: Clean, exact product/property title without breadcrumb trash, cookie text, or generic suffixes (e.g. "| Buy Online").
2. Brand: Developer, Manufacturer, or Merchant brand name.
3. Model/SKU: Exact model or project name.
4. Price: Numeric price in local currency units (INR for Indian sites).
   - If price is in Crores (e.g. "₹ 2.45 Cr"), convert to numeric rupees (24500000).
   - If price is in Lakhs (e.g. "85 Lakh"), convert to numeric rupees (8500000).
   - If recurring (e.g. "$49/mo"), return 49.
   - If zero/unlisted, estimate a sensible market value or return 0.
5. OriginalPrice: Original MRP before discount if present.
6. Discount: Discount badge e.g. "15% OFF" if applicable.
7. Category: Accurate high-level category (e.g., "Commercial Real Estate", "Gaming Laptops", "Ayurvedic Healthcare", "Software Services", "Residential Apartments").
8. Description: 2-3 clean, informative sentences highlighting features, location, or specifications without navigation boilerplate.
9. Specs: Array of 4-8 key specifications with structured keys and values (e.g., {"key": "RAM", "value": "16GB DDR5"}, {"key": "Property Area", "value": "12,000 Sq.Ft"}, {"key": "RERA No", "value": "P5210002456"}).
10. AIKeywords: 6-10 high-value search tags.

Return ONLY a valid JSON object matching:
{
  "title": "string",
  "brand": "string",
  "model": "string",
  "sku": "string",
  "price": number,
  "originalPrice": number,
  "discount": "string",
  "category": "string",
  "description": "string",
  "shortDesc": "string",
  "specs": [{"key": "string", "value": "string"}],
  "aiKeywords": ["string"],
  "inStock": boolean
}`;

  const userPrompt = `Website URL: "${params.url}"
Initial DOM Title: "${params.rawTitle || ""}"
Initial DOM Price: ${params.rawPrice || 0}
Initial DOM Category: "${params.rawCategory || ""}"
Initial DOM Brand: "${params.rawBrand || ""}"

Webpage Content:
"""
${params.pageSnippet.slice(0, 4500)}
"""`;

  try {
    const rawText = await callAI(systemPrompt, userPrompt);
    if (!rawText) return null;

    const parsed = JSON.parse(rawText.trim().replace(/^```json\s*|```$/g, ""));
    return {
      title: parsed.title || params.rawTitle || "Verified Listing",
      brand: parsed.brand || params.rawBrand || "Verified Merchant",
      model: parsed.model || "Verified Model",
      sku: parsed.sku || `SKU-${Math.floor(Math.random() * 90000) + 10000}`,
      price: typeof parsed.price === "number" ? parsed.price : (params.rawPrice || 0),
      originalPrice: typeof parsed.originalPrice === "number" ? parsed.originalPrice : (params.rawPrice ? Math.round(params.rawPrice * 1.15) : undefined),
      discount: parsed.discount || "",
      category: parsed.category || params.rawCategory || "General Products",
      description: parsed.description || params.rawDescription || "",
      shortDesc: parsed.shortDesc || (parsed.description ? parsed.description.slice(0, 150) : ""),
      specs: Array.isArray(parsed.specs) && parsed.specs.length > 0 ? parsed.specs : (params.rawSpecs || []),
      aiKeywords: Array.isArray(parsed.aiKeywords) && parsed.aiKeywords.length > 0 ? parsed.aiKeywords : [parsed.title || ""],
      inStock: parsed.inStock ?? true
    };
  } catch (err: any) {
    console.warn("AI scraper refinement notice:", err.message);
    return null;
  }
}

/**
 * 4. Deep Scraper Intelligence: Accurately Extract Company & Seller Information with AI
 */
export async function refineCompanyExtractionWithGemini(params: {
  url: string;
  rawName?: string;
  pageSnippet: string;
}): Promise<GeminiRefinedCompany | null> {
  if (!params.pageSnippet) {
    return null;
  }

  const systemPrompt = `You are TrueDeal AI Company Extractor.
Analyze the target business webpage content and extract accurate company details.

Return ONLY a valid JSON object matching:
{
  "name": "string",
  "tagline": "string",
  "about": "string",
  "email": "string",
  "phone": "string",
  "whatsapp": "string",
  "address": "string",
  "categories": ["string"]
}`;

  const userPrompt = `Website URL: "${params.url}"
Raw Name: "${params.rawName || ""}"

Webpage Text Snippet:
"""
${params.pageSnippet.slice(0, 3500)}
"""`;

  try {
    const rawText = await callAI(systemPrompt, userPrompt);
    if (!rawText) return null;

    const parsed = JSON.parse(rawText.trim().replace(/^```json\s*|```$/g, ""));
    return {
      name: parsed.name || params.rawName || "Verified Business",
      tagline: parsed.tagline || "Verified Seller on TrueDeal",
      about: parsed.about || "",
      email: parsed.email || "",
      phone: parsed.phone || "",
      whatsapp: parsed.whatsapp || "",
      address: parsed.address || "",
      categories: Array.isArray(parsed.categories) ? parsed.categories : ["General Merchandise"]
    };
  } catch (err: any) {
    console.warn("AI company refinement notice:", err.message);
    return null;
  }
}

/**
 * Universal Conversational Answer Generator for Chit-Chat, Meta & General Queries
 * When user is not searching for specific products, returns a clean, direct answer with ZERO listings.
 */
export async function generateOpenAIConversationalAnswer(
  userQuery: string,
  conversationHistory?: { role: string; content: string }[]
): Promise<string> {
  const historyPromptSnippet = conversationHistory && conversationHistory.length > 0
    ? `Recent Conversation Context:\n${conversationHistory.slice(-4).map(m => `${m.role === "user" ? "User" : "Assistant"}: ${m.content.slice(0, 150)}`).join("\n")}\n\n`
    : "";

  const systemPrompt = `You are TrueDeal AI — the intelligent, friendly, and helpful assistant for the TrueDeal marketplace (truedeal.in).
The user asked a conversational or general question (not a specific product search).

CRITICAL INSTRUCTIONS:
- Give a simple, natural, friendly, and direct answer to the user.
- Keep your answer short (1-2 sentences).
- DO NOT invent, push, or mention specific product listings, prices, or catalogs.
- DO NOT ask unsolicited clarifying questions.
- Be polite and helpful.

Return ONLY a valid JSON object matching:
{
  "reply": "Your concise 1-2 sentence response."
}`;

  try {
    const rawText = await callAI(systemPrompt, `${historyPromptSnippet}User Query: "${userQuery}"`);
    if (rawText) {
      let cleaned = rawText.trim();
      try {
        const parsed = JSON.parse(cleaned);
        if (parsed.reply || parsed.answer || parsed.text || parsed.message) {
          cleaned = parsed.reply || parsed.answer || parsed.text || parsed.message;
        }
      } catch { }
      return cleaned.replace(/^["']|["']$/g, "").trim();
    }
  } catch (err: any) {
    console.warn("Conversational AI notice:", err.message);
  }

  // High quality deterministic fallbacks for common queries
  const lower = userQuery.toLowerCase().trim();
  if (/how\s+are\s+you/i.test(lower)) {
    return "I'm doing well, thank you! How can I help you today?";
  }
  if (/^(hi|hello|hey|greetings|namaste|good\s+(morning|afternoon|evening))/i.test(lower)) {
    return "Hello! Welcome to TrueDeal. How can I assist you today?";
  }
  if (/who\s+are\s+you|what\s+is\s+your\s+name/i.test(lower)) {
    return "I am TrueDeal AI, your virtual assistant for finding verified products, commercial real estate, and direct sellers across India.";
  }
  if (/what\s+is\s+truedeal|how\s+does\s+truedeal\s+work/i.test(lower)) {
    return "TrueDeal is India's direct marketplace platform connecting buyers directly with verified sellers, manufacturers, and commercial properties without middlemen.";
  }
  if (/thank/i.test(lower)) {
    return "You're very welcome! Let me know if you need any assistance.";
  }
  return "I'm here to help you! Feel free to search for verified products, commercial properties, and direct sellers on TrueDeal.";
}

/**
 * Answers catalog/inventory meta-questions (brands, sellers, categories, sizes)
 * strictly grounded in live Postgres counts & values using OpenAI.
 */
export async function answerCatalogQueryWithAI(
  userQuery: string,
  catalogSnapshot: {
    totalActiveProducts: number;
    brands: string[];
    productCategories: string[];
    sellers: { name: string; city?: string }[];
  },
  conversationHistory?: { role: string; content: string }[]
): Promise<{ text: string; suggestedFollowUps: string[] }> {
  const historyPromptSnippet =
    conversationHistory && conversationHistory.length > 0
      ? `Recent Conversation:\n${conversationHistory
        .slice(-4)
        .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content.slice(0, 150)}`)
        .join("\n")}\n\n`
      : "";

  const systemPrompt = `You are TrueDeal AI. Answer the user's question strictly using the provided live Postgres Marketplace Snapshot.
NEVER invent brands, sellers, categories, or products not listed in the snapshot. Keep your answer factual, clear, and concise (2-4 sentences).

Return ONLY a valid JSON object:
{
  "reply": "Accurate factual answer based strictly on the snapshot.",
  "suggestedFollowUps": ["2-3 clickable search suggestions matching real snapshot items"]
}`;

  const userPrompt = `${historyPromptSnippet}User Question: "${userQuery}"
Live Postgres Snapshot: ${JSON.stringify(catalogSnapshot)}`;

  try {
    const rawText = await callAI(systemPrompt, userPrompt);
    if (rawText) {
      const parsed = JSON.parse(rawText.trim().replace(/^```json\s*|```$/g, ""));
      if (parsed.reply) {
        return {
          text: String(parsed.reply),
          suggestedFollowUps: Array.isArray(parsed.suggestedFollowUps)
            ? parsed.suggestedFollowUps
            : catalogSnapshot.brands.slice(0, 3),
        };
      }
    }
  } catch (err: any) {
    console.warn("Catalog Q&A notice:", err.message);
  }

  return {
    text: `TrueDeal currently has **${catalogSnapshot.totalActiveProducts} active listings** across categories including ${catalogSnapshot.productCategories.slice(0, 5).join(", ") || "Tiles"} from brands like ${catalogSnapshot.brands.slice(0, 5).join(", ") || "verified sellers"}.`,
    suggestedFollowUps: catalogSnapshot.brands.slice(0, 3),
  };
}

export const generateGeminiConversationalAnswer = generateOpenAIConversationalAnswer;

/**
 * Semantic / Typo-Tolerant Catalog Matcher powered by OpenAI (gpt-4o-mini).
 * Used when exact token matching yields zero full-query matches (e.g., "maurish decor" -> "MORISH DECOR").
 */
export async function findSemanticMatchesWithOpenAI(
  userQuery: string,
  catalogItems: {
    id: string;
    title: string;
    category?: string;
    brand?: string;
    sellerName?: string;
    shortDesc?: string;
  }[]
): Promise<string[] | null> {
  if (!catalogItems.length) return [];

  const compactCatalog = catalogItems.slice(0, 250).map((item) => ({
    id: item.id,
    title: item.title,
    category: item.category || "",
    brand: item.brand || "",
    sellerName: item.sellerName || "",
    shortDesc: (item.shortDesc || "").slice(0, 90),
  }));

  const systemPrompt = `You are the TrueDeal OpenAI Catalog Matcher.
Given a user's search query and the full active catalog list, return ONLY the IDs of products that genuinely match the user's intent, including clear spelling typos or phonetic equivalents (e.g. "maurish decor" -> "MORISH DECOR", "merakii" -> "Meraki", "vitrified" -> porcelain/gvt tiles).

STRICT RULES:
- If the query names a specific product or design (even misspelled, like "maurish decor"), return ONLY the matching design ID(s). Do NOT return unrelated products that merely share a suffix like "Decor" or "Tile".
- If the query asks for a broad product category not in the catalog (e.g. "Portland cement bags" when catalog only has tiles, even if a tile says "cement look"), return [].
- Never invent IDs. Only return IDs present in the provided catalog.

Return ONLY JSON: { "matchedIds": ["id1", ...] }`;

  try {
    const rawText = await callAI(
      systemPrompt,
      `User Query: "${userQuery}"\n\nCatalog Items:\n${JSON.stringify(compactCatalog)}`
    );
    if (!rawText) return null;
    const parsed = JSON.parse(rawText.trim().replace(/^```json\s*|```$/g, ""));
    if (Array.isArray(parsed.matchedIds)) {
      const validIds = new Set(compactCatalog.map((c) => c.id));
      return parsed.matchedIds.map(String).filter((id: string) => validIds.has(id));
    }
  } catch (err: any) {
    console.warn("OpenAI semantic match notice:", err.message);
  }
  return null;
}

