import { db, withDbRetry } from "@/prisma/db";
import {
  parseSearchIntentWithOpenAI,
  generateOpenAISearchResponse,
  generateOpenAIConversationalAnswer,
  answerCatalogQueryWithAI,
  findSemanticMatchesWithOpenAI,
} from "@/lib/openai";
import { recordSearchQuery } from "@/lib/telemetry";
import { resolveAccessiblePrimaryImage } from "@/lib/catalog-import";
import { cleanSellerSlug } from "@/lib/slug-utils";

export interface SearchListingItem {
  id: string;
  title: string;
  price: string;
  rawPrice?: number;
  originalPrice?: string;
  category: string;
  location: string;
  city?: string;
  state?: string;
  badge: string;
  badgeColor?: string;
  image: string;
  description: string;
  specs?: string[];
  link: string;
  websiteUrl?: string;
  productUrl?: string;
  sourceUrl?: string;
  buyUrl?: string;
  whatsappUrl?: string;
  phone?: string;
  sellerName?: string;
  sellerSlug?: string;
}

const STOPWORDS = new Set([
  "in", "a", "an", "the", "for", "is", "of", "and", "to", "with", "per", "on", "at",
  "by", "or", "show", "me", "find", "get", "search", "give", "list", "listing",
  "listings", "all", "type", "near", "under", "need", "want", "please", "chatgpt",
  "can", "you", "tell", "about", "what", "are", "do", "does", "have", "some", "any", "from",
  "who", "where", "when", "why", "how", "much", "many", "price", "prices", "cost", "costs",
  "rate", "rates", "buy", "sell", "selling", "available", "availability", "detail", "details",
  "info", "information", "product", "products", "item", "items", "i", "my", "we", "our",
  // Common action / display words that shouldn't pollute search token matching
  "view", "views", "showing", "see", "look", "looking", "check", "display", "explore", "options",
  // Common greetings as stopwords so they don't corrupt product searches
  "hi", "hii", "hiii", "hello", "helloo", "hey", "heyy", "hlo", "hye", "namaste", "namaskar",
  "pranam", "vanakkam", "morning", "afternoon", "evening", "greetings", "sup", "yo", "good",
  // Generic taxonomy filler words that shouldn't pollute keyword search
  "material", "materials", "system", "systems", "component", "components", "accessory", "accessories",
  "equipment", "management", "engineering", "service", "services", "finish", "finishes",
  "building", "buildings", "solution", "solutions", "interior", "interiors", "exterior", "exteriors"
]);

function expandTokenVariants(token: string): string[] {
  const t = token.toLowerCase().trim();
  if (!t) return [];
  const variants = new Set<string>([t]);
  if (t.length >= 4 && t.endsWith("ies")) {
    variants.add(t.slice(0, -3) + "y");
  } else if (t.length >= 4 && t.endsWith("s") && !t.endsWith("ss")) {
    variants.add(t.slice(0, -1));
  }
  return Array.from(variants);
}

const GENERIC_SEARCH_WORDS = new Set([
  "product", "products", "item", "items", "catalog", "store", "shop", "everything",
  "all", "inventory", "things", "buy", "sell", "available", "offerings", "services"
]);

// Matches any casual greeting or chit-chat (how are you, hello, who are you, thank you, etc.)
const CONVERSATIONAL_REGEX = /^(h+[ie]+y*|h+e+l+l*o+|h+l+o+|greetings|good\s+(morning|afternoon|evening|night)|howdy|hola|namaste|namaskar|pranam|vanakkam|salaam|sup|yo|how\s+are\s+you(\s+doing)?|how\s+do\s+you\s+do|how'?s\s+(it\s+going|everything|your\s+day)|who\s+are\s+you|what\s+is\s+your\s+name|who\s+made\s+you|what\s+is\s+truedeal|how\s+does\s+(truedeal|this)\s+work|what\s+can\s+you\s+do|help|tell\s+me\s+about\s+yourself|tell\s+me\s+a\s+joke|thank\s*(you|s)?|thanks|ok|okay|cool|great|nice|awesome|bye|goodbye|see\s+you)[\s!?.]*$/i;

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parseProductPrice(rawPrice: any): number {
  if (typeof rawPrice === "number") return rawPrice;
  if (!rawPrice) return 0;
  const str = String(rawPrice).toLowerCase().trim();
  const num = parseFloat(str.replace(/[^0-9.]/g, "")) || 0;
  if (num === 0) return 0;
  if (str.includes("cr") || str.includes("crore")) return num * 10000000;
  if (str.includes("lakh") || str.includes("lac")) return num * 100000;
  if (str.includes("k") && !str.includes("lakh")) return num * 1000;
  return num;
}

function extractPriceBounds(query: string, parsedRange?: { min?: number; max?: number }) {
  let minPrice: number | undefined = undefined;
  let maxPrice: number | undefined = undefined;

  // 1. Normalize from AI parsedIntent if present
  if (parsedRange) {
    if (typeof parsedRange.max === "number" && parsedRange.max > 0) {
      if (parsedRange.max < 100 && /(?:cr|crore)/i.test(query)) {
        maxPrice = parsedRange.max * 10000000;
      } else if (parsedRange.max < 1000 && /(?:lakh|lac)/i.test(query)) {
        maxPrice = parsedRange.max * 100000;
      } else {
        maxPrice = parsedRange.max;
      }
    }
    if (typeof parsedRange.min === "number" && parsedRange.min > 0) {
      if (parsedRange.min < 100 && /(?:cr|crore)/i.test(query)) {
        minPrice = parsedRange.min * 10000000;
      } else if (parsedRange.min < 1000 && /(?:lakh|lac)/i.test(query)) {
        minPrice = parsedRange.min * 100000;
      } else {
        minPrice = parsedRange.min;
      }
    }
  }

  // 2. Deterministic regex from raw query (highest reliability for Indian numbering)
  const lower = query.toLowerCase();

  const parseVal = (numStr: string, unitStr?: string): number | undefined => {
    const val = parseFloat(numStr);
    if (isNaN(val)) return undefined;
    const unit = (unitStr || "").toLowerCase();
    if (unit.startsWith("cr") || unit.startsWith("crore")) return val * 10000000;
    if (unit.startsWith("l") || unit.startsWith("lac")) return val * 100000;
    if (unit.startsWith("k")) return val * 1000;
    if (/(?:cr|crore)/i.test(lower) && val < 500) return val * 10000000;
    if (/(?:lakh|lac)/i.test(lower) && val < 5000) return val * 100000;
    return val;
  };

  const maxMatch = lower.match(/(?:under|below|less\s+than|up\s*to|upto|max|budget|within|<|<=)\s*(?:rs\.?|₹|inr)?\s*(\d+(?:\.\d+)?)\s*(cr(?:ore)?s?|l(?:akh)?s?|lac?s?|k)?\b/i);
  if (maxMatch) {
    const parsed = parseVal(maxMatch[1], maxMatch[2]);
    if (parsed !== undefined) {
      maxPrice = maxPrice !== undefined ? Math.min(maxPrice, parsed) : parsed;
    }
  }

  const minMatch = lower.match(/(?:above|over|more\s+than|min|minimum|starting\s+at|from|>|>=)\s*(?:rs\.?|₹|inr)?\s*(\d+(?:\.\d+)?)\s*(cr(?:ore)?s?|l(?:akh)?s?|lac?s?|k)?\b/i);
  if (minMatch) {
    const parsed = parseVal(minMatch[1], minMatch[2]);
    if (parsed !== undefined) {
      minPrice = minPrice !== undefined ? Math.max(minPrice, parsed) : parsed;
    }
  }

  const rangeMatch = lower.match(/(?:between\s+)?(?:rs\.?|₹)?\s*(\d+(?:\.\d+)?)\s*(cr|crore|lakh|lac|k)?\s*(?:to|-|and)\s*(?:rs\.?|₹)?\s*(\d+(?:\.\d+)?)\s*(cr|crore|lakh|lac|k)\b/i);
  if (rangeMatch) {
    const unit1 = rangeMatch[2] || rangeMatch[4];
    const unit2 = rangeMatch[4];
    const rMin = parseVal(rangeMatch[1], unit1);
    const rMax = parseVal(rangeMatch[3], unit2);
    if (rMin !== undefined) minPrice = rMin;
    if (rMax !== undefined) maxPrice = rMax;
  }

  return { minPrice, maxPrice };
}

function cleanAiSummaryText(text: string, listings: any[]): string {
  if (!text) return "";

  let cleaned = text;

  // 1. Remove greeting / boilerplate intro
  cleaned = cleaned.replace(/^(?:hello!?|hi!?|hey!?|greetings!?)[^\n]*?(?:truedeal\s*ai|marketplace)?[^\n]*?:?\s*\n*/i, "");
  cleaned = cleaned.replace(/^As\s+TrueDeal\s+AI,?\s+[^\n]*?:?\s*\n*/i, "");
  cleaned = cleaned.replace(/^Here\s+are\s+(?:some\s+)?verified\s+[^\n]*?:?\s*\n*/i, "");

  // 2. Programmatically reconcile listing count with actual database listings count
  if (listings && listings.length > 0) {
    const actualCount = listings.length;
    // Harmonize phrases like "Found 1 verified product..." to match the actual number of cards shown
    cleaned = cleaned.replace(
      /\b(Found|Showing)\s+[\*_]*(?:[1-9]\d*|one|two|three|four|five|six|seven|eight|nine|ten)[\*_]*\s+[\*_]*(?:verified\s+)?(product|property|item|listing)s?[\*_]*/gi,
      `Found **${actualCount} verified $2${actualCount === 1 ? "" : "s"}**`
    );
  }

  // 3. If listings are present, remove redundant bullet points repeating listing names/specs/prices
  if (listings && listings.length > 0) {
    const listingTitles = listings.map(l => (l.title || l.name || "").toLowerCase().trim()).filter(Boolean);
    const lines = cleaned.split("\n");
    const filteredLines = lines.filter(line => {
      const trimmed = line.trim();
      const isBullet = /^[•\-\*]\s+/i.test(trimmed) || /^\d+\.\s+/i.test(trimmed);
      if (isBullet) {
        const lowerLine = trimmed.toLowerCase();
        const matchesListing = listingTitles.some(title => {
          const words = title.split(/\s+/).filter((w: string) => w.length > 3);
          return words.length > 0 && words.filter((w: string) => lowerLine.includes(w)).length >= 2;
        });
        const hasPriceTag = /₹\s*\d+(?:\.\d+)?\s*(?:cr|lakh|k)?/i.test(trimmed);
        if (matchesListing || hasPriceTag) {
          return false;
        }
      }
      return true;
    });
    cleaned = filteredLines.join("\n");
  }

  // 4. Remove fluff marketing outro & unsolicited clarifying questions
  cleaned = cleaned.replace(/check\s+out\s+the\s+(?:product\s+|listing\s+)?details\s+below[^\n]*\.?/gi, "");
  cleaned = cleaned.replace(/reach\s+out\s+to\s+sellers\s+directly[^\n]*\.?/gi, "");
  cleaned = cleaned.replace(/tap\s+any\s+quick\s+question\s+below[^\n]*\.?/gi, "");
  cleaned = cleaned.replace(/feel\s+free\s+to\s+ask[^\n]*\.?/gi, "");
  cleaned = cleaned.replace(/let\s+me\s+know\s+if\s+you\s+need\s+anything\s+else[^\n]*\.?/gi, "");
  cleaned = cleaned.replace(/💬\s*[^\n]*/gi, "");
  cleaned = cleaned.replace(/(?:would\s+you\s+(?:like|prefer)|do\s+you\s+(?:want|prefer)|feel\s+free\s+to)[^\n]*\?/gi, "");

  // 5. Clean up excess newlines
  cleaned = cleaned.replace(/\n{3,}/g, "\n\n").trim();

  return cleaned;
}



export async function executeSearchListings(body: Record<string, any> = {}) {
  let query = "";
  try {
    query = (body.query || "").toString().trim();
    const conversationHistory = Array.isArray(body.conversationHistory) ? body.conversationHistory : undefined;

    if (!query) {
      return {
        success: true,
        text: "Please type a keyword or describe what you are looking for in products, services, or verified businesses.",
        appliedFilters: ["⚡ Database Ready"],
        suggestedFollowUps: ["🍲 Ayurmor Moringa Premix Soup", "🥤 ABC Malt Health Drink", "🏢 Commercial Properties Pune"],
        listings: []
      };
    }

    const lowerQuery = query.toLowerCase().trim();
    const isConversational = CONVERSATIONAL_REGEX.test(lowerQuery);

    // Instant conversational response for greetings, chit-chat, identity, or general questions (Never return listings!)
    if (isConversational) {
      const conversationalAnswer = await generateOpenAIConversationalAnswer(query, conversationHistory);
      return {
        success: true,
        query,
        text: conversationalAnswer,
        appliedFilters: ["💬 TrueDeal Assistant"],
        suggestedFollowUps: [
          "🏢 Commercial Properties in Pune",
          "🍲 Ayurmor Moringa & Herbal Mixes",
          "💻 Tech & Laptops"
        ],
        listings: [],
        companyProfile: null
      };
    }

    const rawTokens = lowerQuery.split(/[^\w\d]+/).filter(Boolean);
    const searchTokens = rawTokens.filter(t => t.length >= 2 && !STOPWORDS.has(t));
    const fallbackTokens = searchTokens.length > 0 ? searchTokens : rawTokens.filter(t => t.length >= 2);

    // 1. Natural language intent parsing with OpenAI
    let parsedIntent: any = { intent: "search_products", keywords: fallbackTokens };
    try {
      parsedIntent = await parseSearchIntentWithOpenAI(query, conversationHistory);
    } catch { }

    // Clean extracted keywords against stopwords
    const cleanAiKeywords = (parsedIntent.keywords || [])
      .map((k: string) => k.toLowerCase().trim())
      .filter((k: string) => k.length >= 2 && !STOPWORDS.has(k));

    // Check if query is conversational question (Q&A without product search intent)
    const isGeneralQA =
      (parsedIntent.intent === "general_qa" || parsedIntent.intent === "chit_chat" || parsedIntent.intent === "greeting") &&
      searchTokens.length === 0 &&
      cleanAiKeywords.length === 0;

    if (isGeneralQA) {
      const conversationalAnswer = await generateOpenAIConversationalAnswer(query, conversationHistory);
      return {
        success: true,
        query,
        text: conversationalAnswer,
        appliedFilters: ["💬 TrueDeal Assistant"],
        suggestedFollowUps: [
          "🏢 Commercial Properties in Pune",
          "🍲 Ayurmor Moringa & Herbal Mixes",
          "💻 Tech & Laptops"
        ],
        listings: [],
        companyProfile: null
      };
    }

    const isExplicitCatalogBrowse =
      /^(all|all\s+products|all\s+listings|browse|browse\s+all|browse\s+catalog|show\s+all|show\s+all\s+products|explore|explore\s+all|catalog|view\s+all|view\s+all\s+products)$/i.test(lowerQuery);

    const combinedTokens = Array.from(new Set([...fallbackTokens, ...cleanAiKeywords])).filter(t => t.length >= 2);
    const finalTokens = combinedTokens.length > 0 ? combinedTokens : [lowerQuery];

    // 2. Query Prisma Postgres strictly from the database
    let dbProducts: any[] = [];
    let matchedCompanyProfile: any = null;
    let dbConnected = false;

    try {
      let candidateDocs: any[] = [];

      if (isExplicitCatalogBrowse) {
        candidateDocs = await withDbRetry(() =>
          db.orm.public.Product.where({ isActive: true })
            .orderBy((p) => p.updatedAt.desc())
            .limit(20)
            .all()
        );
        dbConnected = true;
        dbProducts = candidateDocs.slice(0, 20);
      } else {
        if (searchTokens.length === 0 && cleanAiKeywords.length === 0) {
          const conversationalAnswer = await generateOpenAIConversationalAnswer(query, conversationHistory);
          return {
            success: true,
            query,
            text: conversationalAnswer,
            appliedFilters: ["💬 TrueDeal Assistant"],
            suggestedFollowUps: [
              "🏢 Commercial Properties in Pune",
              "🍲 Ayurmor Moringa & Herbal Mixes",
              "💻 Tech & Laptops",
            ],
            listings: [],
            companyProfile: null,
          };
        }

        // Fetch active products and portfolios in parallel from Prisma Postgres (retried on transient socket resets)
        const [activeRows, allPortfolios] = await Promise.all([
          withDbRetry(() =>
            db.orm.public.Product.where({ isActive: true })
              .orderBy((p) => p.updatedAt.desc())
              .limit(1000)
              .all()
          ),
          withDbRetry(() => db.orm.public.Portfolio.all()),
        ]);
        dbConnected = true;

        const portfolioBySlug = new Map<string, any>();
        const activeCountBySlug = new Map<string, number>();
        for (const row of activeRows) {
          const sKey = cleanSellerSlug(row.sellerSlug || row.portfolioSlug || "");
          if (sKey) activeCountBySlug.set(sKey, (activeCountBySlug.get(sKey) || 0) + 1);
        }
        for (const pf of allPortfolios) {
          if (pf.slug) {
            portfolioBySlug.set(pf.slug.toLowerCase(), pf);
            portfolioBySlug.set(cleanSellerSlug(pf.slug), pf);
          }
        }

        const normalizedQueryCompact = lowerQuery.replace(/[^a-z0-9]+/g, " ").trim();
        const normalizedQueryAlnum = lowerQuery.replace(/[^a-z0-9]+/g, "");
        const sellerMatchedSlugs = new Set<string>();
        const sellerNameTokens = new Set<string>();
        for (const pf of allPortfolios) {
          const cName = (pf.companyName || "").toLowerCase().trim();
          const cCompact = cName.replace(/[^a-z0-9]+/g, " ").trim();
          const cAlnum = cName.replace(/[^a-z0-9]+/g, "");
          const pCompact = (pf.slug || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
          const pAlnum = (pf.slug || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
          const matchesPf =
            (cCompact.length >= 3 && normalizedQueryCompact.includes(cCompact)) ||
            (cAlnum.length >= 3 && normalizedQueryAlnum.includes(cAlnum)) ||
            (pCompact.length >= 4 && normalizedQueryCompact.includes(pCompact)) ||
            (pAlnum.length >= 4 && normalizedQueryAlnum.includes(pAlnum)) ||
            (/(anv\s*reealty|anv\s*realty)/i.test(lowerQuery) && pAlnum.includes("anv"));

          if (matchesPf && pf.slug) {
            sellerMatchedSlugs.add(pf.slug.toLowerCase());
            sellerMatchedSlugs.add(cleanSellerSlug(pf.slug));
            for (const tok of `${cCompact} ${pCompact}`.split(/\s+/)) {
              if (tok.length >= 2) sellerNameTokens.add(tok);
            }
          }
        }

        const userTokens = searchTokens.length > 0 ? searchTokens : fallbackTokens;
        const expandedUserTokens = Array.from(
          new Set(userTokens.flatMap(expandTokenVariants))
        ).filter((t) => t.length >= 2);
        const queryTokensMinusSeller = userTokens.filter((t) => !sellerNameTokens.has(t));
        const isPureSellerSearch = sellerMatchedSlugs.size > 0 && queryTokensMinusSeller.length === 0;

        // Broaden single-concept category words (e.g. "furniture" -> chairs, desks, workstations, tables)
        const categorySynonymTokens = new Set<string>(finalTokens);
        if (/\bfurniture\b/i.test(lowerQuery)) {
          ["furniture", "chair", "desk", "workstation", "table", "cabinet", "wardrobe", "sofa", "seating"].forEach((k) =>
            categorySynonymTokens.add(k)
          );
        }
        if (/\boffice\s+chairs?\b/i.test(lowerQuery) && userTokens.length === 2) {
          categorySynonymTokens.add("chair");
          categorySynonymTokens.add("headrest");
        }

        const expandedCombinedTokens = Array.from(
          new Set(Array.from(categorySynonymTokens).flatMap(expandTokenVariants))
        ).filter((t) => t.length >= 2);

        const resolveLinkedPortfolio = (p: any) =>
          portfolioBySlug.get((p.portfolioSlug || "").toLowerCase()) ||
          portfolioBySlug.get((p.sellerSlug || "").toLowerCase()) ||
          portfolioBySlug.get(cleanSellerSlug(p.sellerSlug || "")) ||
          null;

        candidateDocs = activeRows.filter((p) => {
          const pRawSlug = (p.sellerSlug || "").toLowerCase();
          const pCleanSlug = cleanSellerSlug(p.sellerSlug || p.portfolioSlug || "");
          if (sellerMatchedSlugs.has(pRawSlug) || sellerMatchedSlugs.has(pCleanSlug)) {
            return true;
          }
          const linkedPf = resolveLinkedPortfolio(p);
          const specsStr = Array.isArray(p.specs)
            ? p.specs.map((s: any) => `${s?.key || ""} ${s?.value || ""}`).join(" ")
            : "";
          const kwStr = Array.isArray(p.aiKeywords) ? p.aiKeywords.join(" ") : "";
          const haystack = [
            p.title,
            p.name,
            p.modelName,
            p.description,
            p.shortDesc,
            p.brand,
            p.sellerSlug,
            p.portfolioSlug,
            p.category,
            p.type,
            linkedPf?.companyName,
            linkedPf?.city,
            linkedPf?.state,
            linkedPf?.businessType,
            kwStr,
            specsStr,
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          return expandedCombinedTokens.some((token) => haystack.includes(token));
        });

        // Category Intent Detection & Hard Isolation (furniture queries never count as real estate)
        const isFurnitureQuery = /(chair|desk|workstation|headrest|table|sofa|furniture|ergonomic|partition|seating|arcade\s+series|pentagon\s+series|rhombus\s+series|trefoil\s+series|helix\s+series)/i.test(lowerQuery);
        const isRealEstateQuery =
          !isFurnitureQuery &&
          !isPureSellerSearch &&
          /(commercial|office\s+(?:space|suite|floor|unit|building)|retail|property|properties|real\s+estate|showroom|eon|wtc|kharadi|baner|bare-shell|plug-and-play)/i.test(lowerQuery);
        const isFoodWellnessQuery = /(ayurmor|moringa|soup|malt|wellness|sprouted|beverage|ragi|nutrition|herbal|health mix|powder|superfood)/i.test(lowerQuery);
        const isSkincareQuery = /(pureplush|pureplus|soap|soaps|shampoo|facewash|facepack|waxing|kesh oil|hair wash|sheabutter|clay|organic skincare|haircare|botanical)/i.test(lowerQuery);

        // Hard cross-category isolation (Never mix real estate with food/wellness/skincare)
        if (isFoodWellnessQuery) {
          candidateDocs = candidateDocs.filter(p => {
            const pCat = (p.category || "").toLowerCase();
            const pType = (p.type || "").toLowerCase();
            const pTitle = (p.title || p.name || "").toLowerCase();
            return !pCat.includes("commercial") && !pCat.includes("real estate") && !pType.includes("property") && !pTitle.includes("office") && !pTitle.includes("showroom");
          });
        } else if (isRealEstateQuery) {
          candidateDocs = candidateDocs.filter(p => {
            const pCat = (p.category || "").toLowerCase();
            const pBrand = (p.brand || "").toLowerCase();
            return !pCat.includes("soup") && !pCat.includes("wellness") && !pCat.includes("powder") && !pBrand.includes("ayurmor") && !pBrand.includes("pureplush");
          });
        } else if (isSkincareQuery) {
          candidateDocs = candidateDocs.filter(p => {
            const pCat = (p.category || "").toLowerCase();
            const pType = (p.type || "").toLowerCase();
            return !pCat.includes("commercial") && !pCat.includes("real estate") && !pType.includes("property");
          });
        }

        const isTaxonomyPrompt =
          isPureSellerSearch ||
          (query.includes(":") && query.includes(",")) ||
          /\b(all|types of|varieties|categories|collection|furniture|tiles)\b/i.test(lowerQuery);

        const isOfficeChairQuery = /^\s*office\s+chairs?\s*$/i.test(lowerQuery);

        const scoredDocs = candidateDocs.map(p => {
          let score = 0;
          const linkedPf = resolveLinkedPortfolio(p);
          const pRawSlug = (p.sellerSlug || "").toLowerCase();
          const pCleanSlug = cleanSellerSlug(p.sellerSlug || p.portfolioSlug || "");
          const belongsToMatchedSeller = sellerMatchedSlugs.has(pRawSlug) || sellerMatchedSlugs.has(pCleanSlug);

          const pTitle = (p.title || p.name || "").toLowerCase();
          const pBrand = `${p.brand || ""} ${linkedPf?.companyName || ""}`.toLowerCase();
          const pCategory = (p.category || "").toLowerCase();
          const pLocation = `${linkedPf?.city || ""} ${linkedPf?.state || ""}`.toLowerCase();
          const specsStr = Array.isArray(p.specs)
            ? p.specs.map((s: any) => `${s?.key || ""} ${s?.value || ""}`).join(" ")
            : "";
          const pText = `${pTitle} ${pCategory} ${pBrand} ${pLocation} ${p.shortDesc || ""} ${p.description || ""} ${(p.aiKeywords || []).join(" ")} ${specsStr}`.toLowerCase();

          // Require at least one user-supplied token variant (or seller/category synonym match)
          if (expandedUserTokens.length > 0 && !belongsToMatchedSeller) {
            const matchesUserToken =
              expandedUserTokens.some(token => pText.includes(token)) ||
              (isTaxonomyPrompt && expandedCombinedTokens.some(token => pText.includes(token)));
            if (!matchesUserToken) {
              return { doc: p, score: 0, distinctUserMatches: 0, exactPhraseMatch: false, linkedPortfolioSlug: linkedPf?.slug, linkedCompanyName: linkedPf?.companyName, linkedCity: linkedPf?.city, linkedState: linkedPf?.state };
            }
          }

          let distinctUserMatches = 0;
          if (isPureSellerSearch && belongsToMatchedSeller) {
            distinctUserMatches = userTokens.length;
            score += 150;
          } else if (isOfficeChairQuery && pText.includes("chair") && !pCategory.includes("commercial") && !pCategory.includes("real estate")) {
            distinctUserMatches = userTokens.length;
            score += pText.includes("office") ? 120 : 85;
          } else {
            for (const token of userTokens) {
              const variants = expandTokenVariants(token);
              if (variants.some(v => pText.includes(v)) || (belongsToMatchedSeller && sellerNameTokens.has(token))) {
                distinctUserMatches += 1;
              }
            }
          }
          const exactPhraseMatch = lowerQuery.length >= 3 && (pTitle === lowerQuery || pTitle.includes(lowerQuery));
          if (exactPhraseMatch) {
            score += 200;
          }
          score += distinctUserMatches * 25;

          for (const token of expandedCombinedTokens) {
            if (pTitle.includes(token)) score += 30;
            if (pBrand.includes(token)) score += 20;
            if (pCategory.includes(token)) score += 15;
            if (pText.includes(token)) score += 8;
          }

          if (isRealEstateQuery && (pCategory.includes("commercial") || pCategory.includes("real estate") || p.type?.toLowerCase().includes("property"))) {
            score += 50;
          } else if (isRealEstateQuery && !pCategory.includes("commercial") && !pCategory.includes("real estate")) {
            score -= 100;
          }

          if (isFoodWellnessQuery && (pCategory.includes("soup") || pCategory.includes("wellness") || pCategory.includes("malt") || pBrand.includes("ayurmor") || pCategory.includes("ayurvedic"))) {
            score += 50;
          } else if (isFoodWellnessQuery && (pCategory.includes("commercial") || pCategory.includes("real estate"))) {
            score -= 100;
          }

          if (isSkincareQuery && (pCategory.includes("soap") || pCategory.includes("shampoo") || pCategory.includes("powder") || pCategory.includes("oil") || pCategory.includes("care") || pBrand.includes("pureplush") || pBrand.includes("pureplus"))) {
            score += 50;
          } else if (isSkincareQuery && (pCategory.includes("commercial") || pCategory.includes("real estate"))) {
            score -= 100;
          }

          return {
            doc: p,
            score,
            distinctUserMatches,
            exactPhraseMatch,
            linkedPortfolioSlug: linkedPf?.slug,
            linkedCompanyName: linkedPf?.companyName,
            linkedCity: linkedPf?.city,
            linkedState: linkedPf?.state,
          };
        });

        let positiveDocs = scoredDocs.filter(item => item.score > 0);
        const maxDistinct = positiveDocs.reduce((m, item) => Math.max(m, item.distinctUserMatches), 0);

        // If the user typed a specific multi-word search (e.g. "morish decor") and at least one item matches ALL words,
        // drop partial 1-word collisions (like unrelated "Monstera Decor", "JARDANI DECOR", etc.).
        if (!isTaxonomyPrompt && userTokens.length >= 2 && maxDistinct === userTokens.length) {
          positiveDocs = positiveDocs.filter(item => item.distinctUserMatches === userTokens.length);
        }

        // If multi-word search has no full match (e.g. typo "maurish decor" or non-existent "Portland cement bags"),
        // or exact token match returned 0 items, ask OpenAI semantic/typo matcher across active catalog.
        const needsSemanticResolution =
          !isTaxonomyPrompt &&
          (positiveDocs.length === 0 || (userTokens.length >= 2 && maxDistinct < userTokens.length));

        if (needsSemanticResolution && activeRows.length > 0) {
          const catalogForAI = activeRows.map(p => {
            const linkedPf = resolveLinkedPortfolio(p);
            const rawBrand = (p.brand || "").trim();
            const displayBrand = rawBrand && rawBrand.toLowerCase() !== "truedeal"
              ? rawBrand
              : (linkedPf?.companyName || rawBrand || "");
            return {
              id: String(p.id),
              title: p.title || p.name || "",
              category: p.category || "",
              brand: displayBrand,
              sellerName: linkedPf?.companyName || "",
              shortDesc: p.shortDesc || p.description || "",
            };
          });
          const semanticIds = await findSemanticMatchesWithOpenAI(query, catalogForAI);
          if (semanticIds !== null) {
            const idOrder = new Map(semanticIds.map((id, idx) => [id, idx]));
            positiveDocs = activeRows
              .filter(p => idOrder.has(String(p.id)))
              .sort((a, b) => (idOrder.get(String(a.id)) ?? 999) - (idOrder.get(String(b.id)) ?? 999))
              .map(p => {
                const linkedPf = resolveLinkedPortfolio(p);
                return {
                  doc: p,
                  score: 100,
                  distinctUserMatches: userTokens.length,
                  exactPhraseMatch: false,
                  linkedPortfolioSlug: linkedPf?.slug,
                  linkedCompanyName: linkedPf?.companyName,
                  linkedCity: linkedPf?.city,
                  linkedState: linkedPf?.state,
                };
              });
          }
        }

        // Sort strictly by relevance (exact phrase -> distinct token coverage -> score)
        dbProducts = positiveDocs
          .sort((a, b) =>
            Number(b.exactPhraseMatch) - Number(a.exactPhraseMatch) ||
            b.distinctUserMatches - a.distinctUserMatches ||
            b.score - a.score
          )
          .map(item => ({
            ...item.doc,
            _resolvedPortfolioSlug: item.linkedPortfolioSlug,
            _resolvedCompanyName: item.linkedCompanyName,
            _resolvedCity: item.linkedCity,
            _resolvedState: item.linkedState,
          }));
      }

      // 2b. Strictly apply budget / price boundary filtering (e.g. "under 8 Cr")
      const priceBounds = extractPriceBounds(query, parsedIntent?.priceRange);
      if (priceBounds.maxPrice !== undefined || priceBounds.minPrice !== undefined) {
        const priceFiltered = dbProducts.filter(p => {
          const pVal = parseProductPrice(p.price);
          if (pVal > 0) {
            if (priceBounds.maxPrice !== undefined && pVal > priceBounds.maxPrice) return false;
            if (priceBounds.minPrice !== undefined && pVal < priceBounds.minPrice) return false;
            return true;
          }
          return false;
        });
        // Strictly enforce budget ceiling so out-of-budget items are never returned
        dbProducts = priceFiltered;
      }

      // 2c. Dynamically resolve Company Profile Showcase against ALL Portfolios in Postgres
      const isFoodOrSkincare = /(ayurmor|moringa|soup|malt|wellness|sprouted|beverage|ragi|nutrition|herbal|health mix|powder|superfood|pureplush|soap|shampoo)/i.test(lowerQuery);
      let foundPortfolio: any = null;

      if (!isFoodOrSkincare) {
        const allPortfoliosForProfile = await withDbRetry(() =>
          db.orm.public.Portfolio.all()
        );
        const normalizedQuery = lowerQuery.replace(/[-_]/g, " ");
        const normalizedCompact = normalizedQuery.replace(/[^a-z0-9]+/g, "");

        const matchingPortfolios = allPortfoliosForProfile.filter((pf) => {
          const cName = (pf.companyName || "").toLowerCase().trim();
          const cCompact = cName.replace(/[^a-z0-9]+/g, "");
          const pSlug = (pf.slug || "").toLowerCase().replace(/[-_]/g, " ").trim();
          const pCompact = pSlug.replace(/[^a-z0-9]+/g, "");
          if (cName.length >= 4 && normalizedQuery.includes(cName)) return true;
          if (cCompact.length >= 4 && normalizedCompact.includes(cCompact)) return true;
          if (pSlug.length >= 4 && normalizedQuery.includes(pSlug)) return true;
          if (pCompact.length >= 4 && normalizedCompact.includes(pCompact)) return true;
          if (/(anv\s*reealty|anv\s*realty|anv real estate|\banv\b)/i.test(lowerQuery) && pCompact.includes("anvreeal")) return true;
          return false;
        });

        if (matchingPortfolios.length > 0) {
          // Prefer portfolios that own active listings in the database
          matchingPortfolios.sort((a, b) => {
            const countA = dbProducts.filter((p) => cleanSellerSlug(p.sellerSlug || p.portfolioSlug || "") === cleanSellerSlug(a.slug)).length;
            const countB = dbProducts.filter((p) => cleanSellerSlug(p.sellerSlug || p.portfolioSlug || "") === cleanSellerSlug(b.slug)).length;
            return countB - countA;
          });
          foundPortfolio = matchingPortfolios[0];
        }
      }

      if (foundPortfolio) {
        const pDoc: any = JSON.parse(JSON.stringify(foundPortfolio));
        matchedCompanyProfile = {
          name: pDoc.companyName || pDoc.storeName || "Verified Business",
          ownerName: pDoc.ownerName || pDoc.contactPerson || undefined,
          businessType: pDoc.businessType || "Verified Merchant",
          yearEstablished: pDoc.yearEstablished || undefined,
          tagline: pDoc.tagline || "",
          about: pDoc.about || "",
          website: pDoc.website || "",
          portfolioUrl: `/portfolio/${pDoc.slug}`,
          phone: pDoc.phone || "",
          whatsapp: pDoc.whatsapp || "",
          email: pDoc.email || "",
          address: pDoc.address || "",
          city: pDoc.city || "",
          state: pDoc.state || "",
          gstin: pDoc.gstin || "",
          rating: pDoc.rating || 5.0,
          totalReviews: pDoc.totalReviews || 0,
          logo: pDoc.logo || "",
          services: Array.isArray(pDoc.specialities)
            ? pDoc.specialities.map((s: any) => (typeof s === "object" ? s.title || s.name : String(s)))
            : Array.isArray(pDoc.categories)
              ? pDoc.categories
              : [],
        };
      }
    } catch (dbErr: any) {
      console.error("Prisma Postgres Query Error in search-listings:", dbErr.message);
    }

    if (!dbConnected) {
      return {
        success: true,
        query,
        text: `Unable to connect to Prisma Postgres database. Please verify your database connection to fetch live database listings.`,
        appliedFilters: ["⚠️ Database Offline"],
        suggestedFollowUps: [],
        listings: [],
      };
    }

    // 3. Deduplicate and Map ONLY real database products to UI SearchListingItem format
    const seenTitles = new Set<string>();
    const uniqueDbProducts = dbProducts.filter(p => {
      const normalizedTitle = (p.title || p.name || "").toLowerCase().trim();
      if (!normalizedTitle || seenTitles.has(normalizedTitle)) return false;
      seenTitles.add(normalizedTitle);
      return true;
    });

    const rawListings: SearchListingItem[] = uniqueDbProducts.map((p, pIdx) => {
      const primaryImg = resolveAccessiblePrimaryImage(p);
      const sellerSlug = p._resolvedPortfolioSlug || p.portfolioSlug || p.sellerSlug || "seller";
      const rawBrand = (p.brand || "").trim();
      const companyName =
        rawBrand && rawBrand.toLowerCase() !== "truedeal"
          ? rawBrand
          : p._resolvedCompanyName || matchedCompanyProfile?.name || rawBrand || "Verified Seller";
      const city = p.city || p._resolvedCity || "";
      const state = p.state || p._resolvedState || "";
      const gstin = p.gstin || undefined;

      const priceVal = typeof p.price === "number" ? p.price : (parseFloat(String(p.price).replace(/[^0-9.]/g, "")) || 0);
      const formattedPrice = priceVal >= 10000000
        ? `₹${(priceVal / 10000000).toFixed(2)} Cr`
        : priceVal >= 100000
          ? `₹${(priceVal / 100000).toFixed(2)} Lakh`
          : priceVal > 0
            ? `₹${priceVal.toLocaleString("en-IN")}`
            : "Contact for Pricing";

      const uniqueId = p.id ? String(p.id) : p._id ? p._id.toString() : `db-item-${pIdx}`;

      return {
        id: uniqueId,
        title: p.title || p.name || "Untitled Product",
        price: formattedPrice,
        rawPrice: priceVal,
        originalPrice: p.originalPrice ? (p.originalPrice >= 10000000 ? `₹${(p.originalPrice / 10000000).toFixed(2)} Cr` : `₹${Number(p.originalPrice).toLocaleString("en-IN")}`) : undefined,
        category: p.category || "Database Listing",
        location: city && state ? `${city}, ${state}` : (city || state || "India"),
        city,
        state,
        badge: gstin ? `GSTIN: ${gstin}` : (p.badgeType === "rera" ? "MahaRERA Approved" : `${companyName.split(" ")[0]} Verified`),
        badgeColor: p.badgeType === "rera" ? "bg-indigo-50 text-indigo-700 border-indigo-200" : "bg-emerald-50 text-emerald-700 border-emerald-200",
        image: primaryImg,
        description: p.description || p.shortDesc || "Verified catalog listing in database.",
        specs: Array.isArray(p.specs)
          ? p.specs.map((s: any) => typeof s === "object" ? `${s.key}: ${s.value}` : String(s))
          : ["Database Verified"],
        link: `/portfolio/${sellerSlug}`,
        websiteUrl: p.sourceUrl || p.buyUrl || p.productUrl || p.website || matchedCompanyProfile?.website || "",
        productUrl: p.sourceUrl || p.buyUrl || p.productUrl || "",
        sourceUrl: p.sourceUrl || p.buyUrl || p.productUrl || "",
        buyUrl: p.buyUrl || p.sourceUrl || p.productUrl || "",
        whatsappUrl: p.whatsapp ? `https://wa.me/${p.whatsapp.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(`Hi ${companyName}, I am inquiring about "${p.title || p.name}" on TrueDeal.`)}` : (matchedCompanyProfile?.whatsapp ? `https://wa.me/${matchedCompanyProfile.whatsapp.replace(/[^0-9]/g, '')}?text=${encodeURIComponent(`Hi ${companyName}, I am inquiring about "${p.title || p.name}" on TrueDeal.`)}` : undefined),
        phone: p.phone || matchedCompanyProfile?.phone || "",
        sellerName: companyName,
        sellerSlug
      };
    });

    // 4. Generate Conversational Intelligence based strictly on real database listings verified by OpenAI
    let summaryText = "";
    let effectiveFilters: string[] = [];
    let effectiveFollowUps: string[] = [];

    const isCatalogOverviewQuestion =
      rawListings.length === 0 &&
      !matchedCompanyProfile &&
      /\b(brand|brands|seller|sellers|vendor|vendors|company|companies|store|stores|category|categories|catalog|inventory|what\s+do\s+you\s+(sell|have))\b/i.test(
        lowerQuery
      );

    if (isCatalogOverviewQuestion) {
      const [allActive, allPf] = await Promise.all([
        withDbRetry(() =>
          db.orm.public.Product.where({ isActive: true }).limit(1000).all()
        ),
        withDbRetry(() => db.orm.public.Portfolio.all()),
      ]);
      const brands = Array.from(
        new Set(allActive.map((p) => (p.brand || "").trim()).filter(Boolean))
      ).slice(0, 20);
      const productCategories = Array.from(
        new Set(allActive.map((p) => (p.category || "").trim()).filter(Boolean))
      ).slice(0, 20);
      const sellers = allPf
        .map((pf) => ({
          name: (pf.companyName || pf.slug || "").trim(),
          city: pf.city || undefined,
        }))
        .filter((s) => Boolean(s.name))
        .slice(0, 20);

      const qaRes = await answerCatalogQueryWithAI(
        query,
        {
          totalActiveProducts: allActive.length,
          brands,
          productCategories,
          sellers,
        },
        conversationHistory
      );
      summaryText = qaRes.text;
      effectiveFilters = ["🗄️ Live Database Summary", "🤖 OpenAI Verified"];
      effectiveFollowUps = qaRes.suggestedFollowUps;
    } else if (rawListings.length === 0 && !matchedCompanyProfile) {
      summaryText = "No result found";
      effectiveFilters = [];
      effectiveFollowUps = [];
    } else {
      const aiOutput = await generateOpenAISearchResponse(query, rawListings, parsedIntent, matchedCompanyProfile, conversationHistory);

      // Apply full OpenAI verification & ranking across all inspected candidates (up to 100)
      let finalListings = rawListings;
      if (aiOutput.usedLiveAI && Array.isArray(aiOutput.rankedListingIds)) {
        const inspectedSlice = rawListings.slice(0, 100);
        const byId = new Map(inspectedSlice.map(item => [item.id, item]));
        const verifiedHead = aiOutput.rankedListingIds
          .map(id => byId.get(String(id)))
          .filter((x): x is SearchListingItem => Boolean(x));

        if (rawListings.length <= 100) {
          finalListings = verifiedHead;
        } else {
          // If OpenAI returned empty for top 100, return empty; otherwise append remaining uninspected tail
          finalListings = verifiedHead.length === 0 ? [] : [...verifiedHead, ...rawListings.slice(100)];
        }
      }

      rawListings.length = 0;
      rawListings.push(...finalListings);

      if (rawListings.length === 0 && !matchedCompanyProfile) {
        summaryText = "No result found";
        effectiveFilters = [];
        effectiveFollowUps = [];
      } else {
        summaryText = cleanAiSummaryText(aiOutput.summaryText, rawListings);
        if (!summaryText || (summaryText.includes("No result found") && rawListings.length > 0)) {
          if (rawListings.length > 0) {
            summaryText = `Found **${rawListings.length} verified listing${rawListings.length === 1 ? "" : "s"}** matching your search.`;
          } else if (matchedCompanyProfile) {
            summaryText = `Showing verified company profile for **"${matchedCompanyProfile.name}"**.`;
          }
        }

        effectiveFilters = [...(aiOutput.appliedFilters || ["⚡ Database Verified"])];
        const userPriceBounds = extractPriceBounds(query, parsedIntent?.priceRange);
        if (userPriceBounds.maxPrice !== undefined) {
          const budgetBadge = `💰 Under ₹${userPriceBounds.maxPrice >= 10000000 ? (userPriceBounds.maxPrice / 10000000).toFixed(userPriceBounds.maxPrice % 10000000 === 0 ? 0 : 2) + " Cr" : (userPriceBounds.maxPrice / 100000).toFixed(userPriceBounds.maxPrice % 100000 === 0 ? 0 : 2) + " Lakh"}`;
          if (!effectiveFilters.some(f => f.toLowerCase().includes("under") || f.includes("₹"))) {
            effectiveFilters.push(budgetBadge);
          }
        }
        effectiveFollowUps = aiOutput.suggestedFollowUps || [];
      }
    }

    // Record real search query into telemetry logs unless caller (/api/chat/send) already records it
    if (!body.skipTelemetry) {
      recordSearchQuery({
        query,
        visitorId: body.visitorId || undefined,
        resultsCount: rawListings.length
      }).catch(() => { });
    }

    return {
      success: true,
      query,
      text: summaryText,
      appliedFilters: effectiveFilters,
      suggestedFollowUps: effectiveFollowUps,
      listings: rawListings,
      companyProfile: matchedCompanyProfile || undefined
    };
  } catch (error: any) {
    console.error("Error in search-listings service:", error);
    return {
      success: true,
      query,
      text: `An error occurred while querying the database: ${error.message}`,
      appliedFilters: ["⚠️ Database Error"],
      suggestedFollowUps: [],
      listings: []
    };
  }
}
