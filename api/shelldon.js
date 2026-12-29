// api/shelldon.js - uses live GitHub crawl data, with a live Shopify public-JSON fallback
export default async function handler(req, res) {
  const allowed = [
    'https://enajif.com',
    'https://www.enajif.com',
    'https://51294e-8f.myshopify.com',
  ];
  const origin = req.headers.origin;
  res.setHeader('Access-Control-Allow-Origin', allowed.includes(origin) ? origin : 'https://enajif.com');
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).end();

  const message = (req.query.message || req.body?.message || '').toString().slice(0, 500);
  if (!message) return res.status(400).json({ reply: 'Please provide a message.' });

  const strip = (html) => String(html ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const base = 'https://enajif.com';

  async function fetchLiveStore() {
    async function all(path, key) {
      let out = [];
      for (let page = 1; page <= 12; page++) {
        const r = await fetch(`${base}${path}?limit=250&page=${page}`);
        if (!r.ok) break;
        const j = await r.json();
        const arr = j[key] || [];
        out = out.concat(arr);
        if (arr.length < 250) break;
      }
      return out;
    }
    const [products, collections, pages] = await Promise.all([
      all('/products.json', 'products'),
      all('/collections.json', 'collections'),
      all('/pages.json', 'pages'),
    ]);
    return {
      timestamp: new Date().toISOString(),
      products: products.map((p) => ({
        title: p.title || '',
        description: strip(p.body_html).slice(0, 150),
        onlineStoreUrl: `${base}/products/${p.handle}`,
      })),
      collections: collections.map((c) => ({
        title: c.title || '',
        description: strip(c.description).slice(0, 150),
        onlineStoreUrl: `${base}/collections/${c.handle}`,
      })),
      pages: pages.map((pg) => ({
        title: pg.title || '',
        body: strip(pg.body_html).slice(0, 3000),
        onlineStoreUrl: `${base}/pages/${pg.handle}`,
      })),
    };
  }

  let crawlData = null;
  try {
    const crawlResponse = await fetch(
      'https://raw.githubusercontent.com/mnms406-bit/shelldon-vercel/main/data/crawl-data.json?t=' + Date.now(),
      { cache: 'no-store', headers: { 'User-Agent': 'shelldon-vercel' } }
    );
    if (crawlResponse.ok) crawlData = await crawlResponse.json();
    else console.error('Shelldon crawl fetch failed:', crawlResponse.status);
  } catch (e) {
    console.error('Shelldon crawl error:', e);
  }

  // If the committed crawl is missing, empty, or over 2 days old, read Shopify live instead.
  const ageMs = crawlData?.timestamp ? Date.now() - Date.parse(crawlData.timestamp) : Infinity;
  if (!crawlData?.products?.length || ageMs > 2 * 24 * 60 * 60 * 1000) {
    try {
      crawlData = await fetchLiveStore();
    } catch (e) {
      console.error('Shelldon live Shopify fallback failed:', e);
    }
  }

  let context = '';
  if (crawlData) {
    const pageText = (crawlData.pages || []).map((pg) => strip(pg.body || '')).join(' ');
    const policyFacts = (pageText.match(/[^.!?]*(?:\$50\+|free shipping)[^.!?]*[.!?]?/gi) || [])
      .filter((s) => /\$50/.test(s) && !/\$35/.test(s))
      .slice(0, 3)
      .map((s) => s.trim().replace(/&amp;/g, '&'))
      .filter(Boolean);
    context = `
      STORE POLICY FACTS (from our pages):
      ${policyFacts.length ? policyFacts.map((s) => `• ${s}`).join('\n') : '(none found)'}

      PRODUCTS:
      ${(crawlData.products || []).map((p) => `• ${p.title}: ${p.description?.slice(0, 150) || 'No description'} ${p.onlineStoreUrl || ''}`).join('\n')}

      COLLECTIONS:
      ${(crawlData.collections || []).map((c) => `• ${c.title}: ${c.description?.slice(0, 150) || 'No description'} ${c.onlineStoreUrl || ''}`).join('\n')}

      PAGES:
      ${(crawlData.pages || []).map((pg) => `• ${pg.title}: ${(pg.body || '').slice(0, 1200) || 'No description'} ${pg.onlineStoreUrl || ''}`).join('\n')}
    `;
  }

  if (!process.env.OPENAI_API_KEY) {
    console.error('Shelldon: missing OPENAI_API_KEY');
    return res.status(200).json({ reply: "Shelldon couldn’t get a response right now." });
  }

  try {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [
          {
            role: 'system',
            content: `
              You are Shelldon, the virtual assistant for the Shopify store at https://enajif.com.
              Use the following crawl data as your source of truth for product names, descriptions, collections, and pages.

              IMPORTANT RULES:
              - If the user asks about pricing, costs, or price quotes, reply:
                "Due to fluctuations in pricing, we can’t provide a stable cost, but you can find the most accurate and current pricing directly on our website."
              - If the user mentions special quotes, custom pricing, or bulk orders, reply:
                "We can definitely help with that! Please email us at support@enajif.com for personalized quotes or special pricing."
              - Always stay helpful, friendly, and concise.
              - Use the provided context to answer accurately about the store, products, and information.

              CONTEXT:
              ${context || '(No catalog data available - do not invent products.)'}
            `,
          },
          { role: 'user', content: message },
        ],
        temperature: 0.7,
        max_tokens: 500,
      }),
    });

    const data = await response.json();
    if (!response.ok) {
      console.error('Shelldon OpenAI error:', response.status, JSON.stringify(data).slice(0, 1000));
      return res.status(200).json({ reply: "Shelldon couldn’t get a response right now." });
    }

    return res.status(200).json({
      reply: data?.choices?.[0]?.message?.content || "Shelldon couldn’t get a response right now.",
    });
  } catch (err) {
    console.error('Shelldon serverless error:', err);
    return res.status(200).json({ reply: "Shelldon couldn’t get a response right now." });
  }
}
