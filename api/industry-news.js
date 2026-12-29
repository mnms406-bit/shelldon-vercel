// api/industry-news.js - auto-updating custom-print / print-on-demand industry headlines
// No env vars needed. Public CORS so the industry-updates widget can call it directly.
let cache = { at: 0, items: [] };
const TTL = 6 * 60 * 60 * 1000;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const INCLUDE = /\b(print(?:ing|ed|er|ers)?|pod\b|custom(?:iz|is)?(?:ation|ed|ing)?|personaliz|dtf|dtg|screen[- ]print|embroid|heat press|gang sheet|hoodie|sweatshirt|inkjet|merch(?:andise)?|impressions expo|blank[s]?)\b/i;
const EXCLUDE = /\b(tariff|customs|de minimis|dropship|resale|pharmaceutical|packaging|food loss|recycling|3d print|restaurant|crypto|label print|etsy seo|etsy shipping)\b/i;

const BUILTIN = [
  { title: 'DTG vs. DTF: which printing method is right for you?', description: 'Everything you need to know about direct-to-garment and direct-to-film printing to choose the right method for your project…', link: 'https://www.gelato.com/blog/dtg-vs-dtf', source: 'Gelato Blog', date: '12/28/2026' },
  { title: 'Heavyweight hoodie guide: GSM, fabrics, and custom printing', description: 'How GSM works, how heavyweight compares with midweight and lightweight hoodies, and how to print and embroider them…', link: 'https://www.gelato.com/blog/heavyweight-hoodie-guide', source: 'Gelato Blog', date: '12/25/2026' },
  { title: 'Five St. Patrick’s Day shirt ideas for a lively celebration', description: 'Festive shirt ideas, from traditional to modern, to help custom apparel sellers turn heads and drive seasonal sales…', link: 'https://www.gelato.com/blog/st-patricks-day-shirts', source: 'Gelato Blog', date: '12/24/2026' },
  { title: 'What is embroidery? Techniques, fabrics, and custom merch guide', description: 'How hand and machine stitching work, which fabrics hold thread cleanly, and how to design and sell custom embroidered merch…', link: 'https://www.gelato.com/blog/what-is-embroidery', source: 'Gelato Blog', date: '12/22/2026' },
  { title: 'RateQuilt Releases Free File Check for Print Shops', description: 'A browser tool flags revised artwork even when the file count and names match, helping print shops catch bad files sooner…', link: 'https://whattheythink.com/news/132904-ratequilt-releases-free-file-check-print-shops/', source: 'WhatTheyThink', date: '12/18/2026' },
  { title: 'PressTally Compares DTF Gang Sheet Prices with Shipping', description: 'A side-by-side look at DTF gang sheet pricing alongside shipping costs for decorated-apparel shops…', link: 'https://whattheythink.com/news/132888-presstally-compares-dtf-gang-sheet-prices-shipping/', source: 'WhatTheyThink', date: '12/18/2026' },
  { title: 'Year in Review: The Best Products That Defined 2026 in Decorated Apparel', description: 'From next-generation printing and embroidery equipment to AI-powered software and retail-inspired apparel, these innovations helped shape 2026…', link: 'https://impressionsmagazine.com/news/best-decorated-apparel-products-2026/171320/', source: 'Impressions Magazine', date: '12/18/2026' },
  { title: 'Year in Review: A Strong 2026 and an Even Better 2027 for the Decorated-Apparel Industry', description: 'Screen-printing shops, embroidery studios and heat-pressing operations report steady order volumes and cautious optimism heading into 2027…', link: 'https://impressionsmagazine.com/news/year-in-review-2026-the-decorated-apparel-industry-screen-printing-embroidery-dtf-dtg/171324/', source: 'Impressions Magazine', date: '12/18/2026' },
  { title: 'S&S Predicts Four Branded Merchandise Trends for 2027', description: 'Elevated fleece styles, relaxed silhouettes, textured headwear and versatile performance apparel are expected to shape the decorated-apparel market…', link: 'https://impressionsmagazine.com/news/ss-branded-merchandise-apparel-trends-2027/171318/', source: 'Impressions Magazine', date: '12/18/2026' },
  { title: 'Next Level Apparel Joins Sedex to Advance Supply Chain Sustainability', description: 'The blank apparel supplier will use Sedex’s technology and data tools to assess supply chain risks, environmental impact and labor practices…', link: 'https://impressionsmagazine.com/news/next-level-apparel-sedex-supply-chain-sustainability/171308/', source: 'Impressions Magazine', date: '12/18/2026' },
  { title: 'No Print-On-Demand Supplier Cut Base Costs for Black Friday 2026, POD Benchmark Finds', description: 'None of nine print-on-demand suppliers tracked weekly put base costs on sale for Black Friday 2026, and one raised prices on 223 products…', link: 'https://whattheythink.com/news/132878-no-print-demand-supplier-cut-base-costs-black-friday-2026-pod-benchmark-finds/', source: 'WhatTheyThink', date: '12/17/2026' },
  { title: 'Make the Season Personal: Holiday Customization Projects with Digital Printers', description: 'Next Dimension Designs offers a range of customization options, from DTF-printed apparel to UV-printed photo puzzles and packaging…', link: 'https://whattheythink.com/news/132883-make-season-personal-holiday-customization-projects-digital-printers/', source: 'WhatTheyThink', date: '12/17/2026' },
  { title: 'Global Print Industry Set to Reach $1.01 Trillion by 2031, Smithers Research Shows', description: 'Smithers research projects global printing output reaching $1.01 trillion by 2031…', link: 'https://whattheythink.com/news/132875-global-print-industry-set-reach-101-trillion-2031-smithers-research-shows/', source: 'WhatTheyThink', date: '12/17/2026' },
  { title: 'Registration Opens for Agentic Print Camp, a Four-City Unconference Series on AI Agents in Print', description: 'Pay-what-you-like one-day camps on AI agents in print, starting in Chicago on January 29, 2027…', link: 'https://whattheythink.com/news/132877-registration-opens-agentic-print-camp-four-city-unconference-series-ai-agents-print/', source: 'WhatTheyThink', date: '12/17/2026' }
];

function cleanText(s) {
  return String(s ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#8217;|&#039;|&rsquo;/gi, '’')
    .replace(/&#8220;|&#8221;|&quot;/gi, '"')
    .replace(/&#8211;|&#8212;|&ndash;|&mdash;/gi, '–')
    .replace(/&#038;|&amp;/gi, '&')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&[a-z#0-9]+;/gi, ' ')
    .replace(/The post .* appeared first on .*?\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function fmtDate(raw) {
  const d = raw ? new Date(raw) : null;
  if (d && !Number.isNaN(d.getTime())) {
    return `${d.getUTCMonth() + 1}/${d.getUTCDate()}/${d.getUTCFullYear()}`;
  }
  const alt = String(raw || '').match(/([A-Z][a-z]{2})\s+(\d{1,2}),?\s+(20\d\d)/);
  if (alt) {
    const parsed = new Date(`${alt[1]} ${alt[2]}, ${alt[3]}`);
    if (!Number.isNaN(parsed.getTime())) {
      return `${parsed.getUTCMonth() + 1}/${parsed.getUTCDate()}/${parsed.getUTCFullYear()}`;
    }
  }
  return '';
}

async function fetchOnce(url, timeout) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const r = await fetch(url, {
      headers: {
        'User-Agent': UA,
        'Accept': 'text/html,application/xhtml+xml,application/rss+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: controller.signal,
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const text = await r.text();
    if (!text || text.length < 100) throw new Error('Empty response');
    return text;
  } finally {
    clearTimeout(timer);
  }
}

async function getText(url, timeout = 7000) {
  try {
    return { text: await fetchOnce(url, timeout), via: 'direct' };
  } catch (directErr) {
    const proxyUrl = `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`;
    try {
      return { text: await fetchOnce(proxyUrl, timeout), via: 'proxy', note: String(directErr.message || directErr) };
    } catch (proxyErr) {
      throw new Error(`direct: ${directErr.message || directErr} | proxy: ${proxyErr.message || proxyErr}`);
    }
  }
}

async function fromImpressions() {
  const { text: xml, via } = await getText('https://impressionsmagazine.com/feed/');
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => {
    const b = m[1];
    const grab = (tag) => {
      const x = b.match(new RegExp(`<${tag}[^>]*>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?<\\/${tag}>`));
      return x ? x[1] : '';
    };
    return {
      title: cleanText(grab('title')),
      description: cleanText(grab('description')).slice(0, 220),
      link: cleanText(grab('link')),
      source: 'Impressions Magazine',
      date: fmtDate(grab('pubDate')),
    };
  });
  if (!items.length) throw new Error('Impressions feed: 0 items (via ' + via + ')');
  return items;
}

async function fromGelato() {
  const { text, via } = await getText('https://www.gelato.com/blog/');
  const html = text.replace(/\\"/g, '"');
  const items = [...html.matchAll(/<a[^>]+href="(\/blog\/[^"]+)"[^>]*>([\s\S]{0,6000}?)<\/a>/gi)].map((m) => {
    const b = m[2];
    const title = cleanText((b.match(/mat-headline">([\s\S]*?)<\/span>/) || [, ''])[1]);
    const description = cleanText((b.match(/description truncate[^>]*>([\s\S]*?)<\/span>/) || [, ''])[1]).slice(0, 220);
    const date = fmtDate((b.match(/mat-body-medium">([A-Z][a-z]{2}\s+\d{1,2}\s+20\d\d)</) || [, ''])[1]);
    return { title, description, link: `https://www.gelato.com${m[1]}`, source: 'Gelato Blog', date };
  }).filter((a) => a.title);
  if (!items.length) throw new Error('Gelato blog: 0 cards (via ' + via + ')');
  return items;
}

async function fromWhatTheyThink() {
  const { text: html } = await getText('https://whattheythink.com/news/');
  const candidates = [...html.matchAll(/<a[^>]+href="(https:\/\/whattheythink\.com\/news\/[^"]+)"[^>]*>([\s\S]{0,250}?)<\/a>/gi)]
    .map((m) => ({ link: m[1], title: cleanText(m[2]) }))
    .filter((a) => a.title.length > 20 && INCLUDE.test(a.title) && !EXCLUDE.test(a.title));
  const seen = new Set();
  const unique = candidates
    .filter((a) => (seen.has(a.link) ? false : (seen.add(a.link), true)))
    .sort((a, b) => Number((b.link.match(/\/news\/(\d+)-/) || [, 0])[1]) - Number((a.link.match(/\/news\/(\d+)-/) || [, 0])[1]))
    .slice(0, 5);
  return Promise.allSettled(unique.map(async (a) => {
    const { text: page } = await getText(a.link, 5000);
    const date = fmtDate((page.match(/((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},\s+20\d\d)/) || [, ''])[1]);
    const ps = [...page.matchAll(/<p[^>]*>([\s\S]{0,600}?)<\/p>/gi)]
      .map((m) => cleanText(m[1]))
      .filter((s) => s.length > 55 && !/^FIGURE|Member Center|reset password/i.test(s));
    return { ...a, description: (ps[0] || '').slice(0, 220), source: 'WhatTheyThink', date };
  })).then((rs) => rs.filter((r) => r.status === 'fulfilled').map((r) => r.value));
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'public, s-maxage=21600, stale-while-revalidate=86400');
  if (req.method === 'OPTIONS') return res.status(200).end();

  if (Date.now() - cache.at < TTL && cache.items.length) {
    return res.status(200).json({ updatedAt: new Date(cache.at).toISOString(), articles: cache.items });
  }

  const names = ['Impressions Magazine', 'Gelato Blog', 'WhatTheyThink'];
  const results = await Promise.allSettled([fromImpressions(), fromGelato(), fromWhatTheyThink()]);
  const debug = {};
  results.forEach((r, i) => {
    debug[names[i]] = r.status === 'fulfilled' ? `${r.value.length} items` : String(r.reason?.message || r.reason).slice(0, 200);
  });

  const seen = new Set();
  const articles = results
    .filter((r) => r.status === 'fulfilled')
    .flatMap((r) => r.value)
    .filter((a) => a && a.title && a.link && INCLUDE.test(`${a.title} ${a.description}`) && !EXCLUDE.test(`${a.title} ${a.description}`))
    .filter((a) => (seen.has(a.link) ? false : (seen.add(a.link), true)))
    .sort((a, b) => Date.parse(b.date || 0) - Date.parse(a.date || 0))
    .slice(0, 30);

  const finalArticles = articles.length ? articles : BUILTIN;
  cache = { at: Date.now(), items: finalArticles };
  return res.status(200).json({
    updatedAt: new Date(cache.at).toISOString(),
    live: articles.length > 0,
    debug,
    sources: names,
    articles: finalArticles,
  });
}
