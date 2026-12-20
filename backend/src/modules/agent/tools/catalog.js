const { z } = require("zod");
const smart = require("../../smart/smart.service");
const productService = require("../../product/product.service");
const { toProduct } = require("../../../db/mappers");
const { isUuid } = require("../../../utils/schemas");
const { defineTool, productBrief } = require("./defineTool");

const SORTS = {
  price_asc: { totalPrice: "asc" },
  price_desc: { totalPrice: "desc" },
  rating: [{ rating: "desc" }, { numReviews: "desc" }],
  newest: { createdAt: "desc" },
};

/** Category ids for a name the model passed, including everything beneath a department. */
const categoryIdsFor = async (name) => {
  const { categories } = await smart.vocabulary();
  const wanted = name.toLowerCase().trim();
  const matched = categories.filter((category) => {
    const own = category.name.toLowerCase();
    return own === wanted || own.includes(wanted) || wanted.includes(own);
  });
  const ids = new Set(matched.map((category) => category.id));
  categories.filter((child) => ids.has(child.parentId)).forEach((child) => ids.add(child.id));
  return [...ids];
};

/** "Close to the budget": up to this factor beyond it. */
const NEAR = 1.5;

const STOP = /^(the|and|for|with|some|any|best|good|cheap|buy|show|find|under|below|above|price|products?|items?)$/i;

const searchProducts = defineTool({
  name: "search_products",
  description:
    "Search the Planet Zone catalogue. Use for any request to find, recommend or compare products. " +
    "Put what the shopper wants in `query` in English (translate if needed); use the filters for budget in INR, brand, category and sort. " +
    "Returns real products with ids, prices in INR, ratings and stock.",
  schema: z.object({
    query: z.string().min(1).max(120).describe("What to look for, in English, e.g. 'wireless headphones' or 'gift for a runner'"),
    category: z.string().max(60).optional().describe("Category or department name, e.g. 'Laptops', 'Beauty', 'Fashion'"),
    brand: z.string().max(60).optional().describe("Exact brand name if the shopper named one"),
    minPrice: z.number().min(0).optional().describe("Lowest price in INR"),
    maxPrice: z.number().min(0).optional().describe("Highest price in INR"),
    sort: z.enum(["relevance", "price_asc", "price_desc", "rating", "newest"]).optional(),
    limit: z.number().int().min(1).max(8).optional().describe("How many results, at most 8 (default 6)"),
  }),
  run: async ({ query, category, brand, minPrice, maxPrice, sort = "relevance", limit = 6 }) => {
    const where = { isActive: true };
    if (category) {
      const ids = await categoryIdsFor(category);
      if (ids.length) where.categoryRefId = { in: ids };
    }
    if (brand) where.brand = { equals: brand.trim(), mode: "insensitive" };
    if (minPrice != null || maxPrice != null) {
      where.totalPrice = { ...(minPrice != null ? { gte: minPrice } : {}), ...(maxPrice != null ? { lte: maxPrice } : {}) };
    }

    // Singular stems, so "headphones" also finds "Headphone".
    const words = query
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((word) => word.length > 2 && !STOP.test(word))
      .map((word) => (word.length > 4 ? word.replace(/(es|s)$/, "") : word))
      .slice(0, 5);
    const keyword = words.length
      ? {
          OR: words.flatMap((word) => [
            { name: { contains: word, mode: "insensitive" } },
            { brand: { contains: word, mode: "insensitive" } },
            { category: { contains: word, mode: "insensitive" } },
            { shortDescription: { contains: word, mode: "insensitive" } },
          ]),
        }
      : {};
    const narrowed = Boolean(where.categoryRefId || where.brand);

    // Meaning search when the local model is ready (it also understands
    // "something warm for winter"); keyword search otherwise.
    let products = null;
    let mode = "keyword";
    const meaning = await smart.searchByMeaning(query, { where, limit: sort === "relevance" ? limit : 24 });
    if (meaning?.products.length) {
      products = meaning.products;
      mode = "meaning";
    }
    if (!products) {
      const orderBy = SORTS[sort] || SORTS.rating;
      products = await smart.findProducts({ ...where, ...keyword }, { take: limit, orderBy });
      // The words narrowed too far but the filters alone have results.
      if (!products.length && words.length && narrowed) {
        products = await smart.findProducts(where, { take: limit, orderBy });
        mode = "filters_only";
      }
    }

    // Nothing asked for is within budget: show only in-stock matches close to it,
    // or none, and say so. Meaning search always finds something nearby, so its
    // results count only if something in budget mentions what was asked for.
    let budgetNote = null;
    const missed =
      where.totalPrice &&
      (!products.length || (mode === "meaning" && words.length && !(await smart.findProducts({ ...where, ...keyword }, { take: 1 })).length));
    if (missed) {
      const { totalPrice, ...rest } = where;
      const inStock = { ...rest, countInStock: { gt: 0 } };
      const mentions = words.flatMap((word) => [
        { name: { contains: word, mode: "insensitive" } },
        { category: { contains: word, mode: "insensitive" } },
      ]);
      let matches = words.length ? await smart.findProducts({ ...inStock, OR: mentions }, { take: 60 }) : [];
      if (!matches.length && !products.length) {
        if (narrowed) matches = await smart.findProducts(inStock, { take: 60 });
        else matches = ((await smart.searchByMeaning(query, { where: inStock, limit: 24, minScore: 0.3 }))?.products || []);
      }
      if (matches.length || !products.length) {
        const distance = (product) => (maxPrice != null && product.totalPrice > maxPrice ? product.totalPrice - maxPrice : minPrice - product.totalPrice);
        const outside = matches
          .filter((product) => (maxPrice != null && product.totalPrice > maxPrice) || (minPrice != null && product.totalPrice < minPrice))
          .sort((a, b) => distance(a) - distance(b));
        products = outside
          .filter((product) => (maxPrice == null || product.totalPrice <= maxPrice * NEAR) && (minPrice == null || product.totalPrice >= minPrice / NEAR))
          .slice(0, 3);
        mode = "over_budget";
        if (products.length) {
          budgetNote = "Nothing matches within the budget. These are the closest in-stock prices outside it: say so clearly before mentioning them.";
        } else {
          budgetNote =
            "Nothing in stock matches within or near the budget. Say so." +
            (outside.length ? ` The nearest in-stock match costs ₹${Math.round(outside[0].totalPrice)}.` : "") +
            " Do not search again with a different budget unless the shopper asks.";
        }
      }
    }

    if (where.totalPrice && mode === "meaning") {
      const named = products.filter((product) => words.some((word) => `${product.name} ${product.category}`.toLowerCase().includes(word)));
      if (named.length) products = named;
    }

    if (sort === "price_asc") products.sort((a, b) => a.totalPrice - b.totalPrice);
    if (sort === "price_desc") products.sort((a, b) => b.totalPrice - a.totalPrice);
    if (sort === "rating") products.sort((a, b) => b.rating - a.rating);
    products = products.slice(0, limit);

    const best = products[0]?.match;
    return {
      data: {
        searchMode: mode,
        ...(mode === "meaning" && best < 0.3 ? { note: "Nothing matches closely; these are only the nearest by meaning. Say so." } : {}),
        ...(budgetNote ? { note: budgetNote } : {}),
        ...(mode === "filters_only" ? { note: "No product matched the words; these match only the filters. Say so." } : {}),
        count: products.length,
        products: products.map(productBrief),
      },
      products,
    };
  },
});

const getProductDetails = defineTool({
  name: "get_product_details",
  description: "Full details of one product by its id (from search results): description, options, stock, rating and recent reviews.",
  schema: z.object({ productId: z.string().describe("The product id (a UUID from search_products)") }),
  run: async ({ productId }) => {
    if (!isUuid(productId)) return { data: { error: "That is not a product id. Search for the product first." } };
    const product = toProduct(await productService.getProductById(productId));
    if (!product.isActive) return { data: { error: "This product is no longer sold." } };
    return {
      data: {
        ...productBrief(product),
        mrpINR: product.price,
        shortDescription: product.shortDescription,
        description: String(product.description || "").slice(0, 700),
        attributes: (Array.isArray(product.attributes) ? product.attributes : []).slice(0, 12),
        variants: (product.variants || []).slice(0, 12).map((variant) => ({
          option: Object.values(variant.options || {}).join(" / "),
          priceINR: variant.totalPrice,
          inStock: variant.countInStock > 0,
        })),
        recentReviews: (product.reviews || []).slice(-3).map((review) => ({ rating: review.rating, comment: String(review.comment || "").slice(0, 200) })),
      },
      products: [{ ...product, reviews: undefined }],
    };
  },
});

module.exports = { searchProducts, getProductDetails };
