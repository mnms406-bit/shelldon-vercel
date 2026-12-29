// api/progressive-crawl.js - crawls ALL public Shopify storefront JSON (no Shopify API token needed)
// Required Vercel env var: GITHUB_TOKEN (with repo write access to mnms406-bit/shelldon-vercel)
export default async function handler(req, res) {
  const githubToken = process.env.GITHUB_TOKEN;
  const githubRepo = "mnms406-bit/shelldon-vercel";
  const githubPath = "data/crawl-data.json";
  const store = (process.env.SHOPIFY_STORE_DOMAIN || "enajif.com").trim();
  const shop = store.replace(/^https?:\/\//, "").replace(/\/+$/, "");
  const base = `https://${shop}`;
  const publicBase = "https://enajif.com";

  if (!githubToken) {
    return res.status(400).json({ status: "error", message: "Missing env: GITHUB_TOKEN" });
  }

  const strip = (html) =>
    String(html ?? "").replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ").trim();

  async function fetchAll(path, key) {
    let out = [];
    for (let page = 1; page <= 12; page++) {
      const r = await fetch(`${base}${path}?limit=250&page=${page}`, {
        headers: { "User-Agent": "shelldon-crawler" },
      });
      if (!r.ok) throw new Error(`${path} returned ${r.status}`);
      const j = await r.json();
      const arr = j[key] || [];
      out = out.concat(arr);
      if (arr.length < 250) break;
    }
    return out;
  }

  try {
    // These public Shopify endpoints need NO Shopify Admin or Storefront token.
    const [rawProducts, rawCollections, rawPages] = await Promise.all([
      fetchAll("/products.json", "products"),
      fetchAll("/collections.json", "collections"),
      fetchAll("/pages.json", "pages"),
    ]);

    const products = rawProducts.map((p) => ({
      id: String(p.id),
      title: p.title || "",
      handle: p.handle || "",
      description: strip(p.body_html).slice(0, 2000),
      onlineStoreUrl: `${publicBase}/products/${p.handle}`,
      tags: p.tags || [],
      available: (p.variants || []).some((v) => v.available),
    }));
    const collections = rawCollections.map((c) => ({
      id: String(c.id),
      title: c.title || "",
      handle: c.handle || "",
      description: strip(c.description),
      onlineStoreUrl: `${publicBase}/collections/${c.handle}`,
      products_count: c.products_count || 0,
    }));
    const pages = rawPages.map((pg) => ({
      id: String(pg.id),
      title: pg.title || "",
      handle: pg.handle || "",
      body: strip(pg.body_html).slice(0, 6000),
      onlineStoreUrl: `${publicBase}/pages/${pg.handle}`,
    }));

    const crawlData = { timestamp: new Date().toISOString(), store: publicBase, products, collections, pages };
    const content = Buffer.from(JSON.stringify(crawlData)).toString("base64");

    const checkRes = await fetch(`https://api.github.com/repos/${githubRepo}/contents/${githubPath}`, {
      headers: { Authorization: `token ${githubToken}`, "User-Agent": "shelldon-crawler" },
    });
    let sha = null;
    if (checkRes.ok) sha = (await checkRes.json()).sha;

    const uploadRes = await fetch(`https://api.github.com/repos/${githubRepo}/contents/${githubPath}`, {
      method: "PUT",
      headers: {
        Authorization: `token ${githubToken}`,
        "Content-Type": "application/json",
        "User-Agent": "shelldon-crawler",
      },
      body: JSON.stringify({ message: "Automated live catalog crawl", content, sha }),
    });
    if (!uploadRes.ok) throw new Error(`GitHub upload failed: ${uploadRes.status} ${await uploadRes.text()}`);

    return res.status(200).json({
      status: "success",
      counts: { products: products.length, collections: collections.length, pages: pages.length },
      timestamp: crawlData.timestamp,
    });
  } catch (err) {
    console.error("Crawl failed:", err);
    return res.status(500).json({ status: "error", message: err.message });
  }
}
