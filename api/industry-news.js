// api/industry-news.js - auto-updating custom-print / print-on-demand industry headlines
// No env vars needed. Public CORS so the industry-updates widget can call it directly.
let cache = { at: 0, items: [] };
const TTL = 6 * 60 * 60 * 1000;

const INCLUDE = /\b(print(?:ing|ed|er|ers)?|pod\b|custom(?:iz|is)?(?:ation|ed|ing)?|personaliz|dtf|dtg|screen[- ]print|embroid|heat press|gang sheet|hoodie|sweatshirt|inkjet|merch(?:andise)?|impressions expo|blank[s]?)\b/i;
const EXCLUDE = /\b(tariff|customs|de minimis|dropship|resale|pharmaceutical|packaging|food loss|recycling|3d print|restaurant|crypto|label print|etsy seo|etsy shipping)\b/i;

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

async function getText(url, timeout = 8000) {
  const r = await fetch(url, {
    headers: { 'User-Agent': 'EnajifIndustryNews/1.0', 'Accept': 'text/html,application/rss+xml,*/*' },
    signal: AbortSignal.timeout(timeout),
  });
  if (!r.ok) throw new Error(`${url} -> ${r.status}`);
  return r.text();
}

async function fromImpressions() {
  const xml = await getText('https://impressionsmagazine.com/feed/');
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => {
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
}

async function fromGelato() {
  const html = (await getText('https://www.gelato.com/blog/')).replace(/\\"/g, '"');
  return [...html.matchAll(/<a[^>]+href="(\/blog\/[^"]+)"[^>]*>([\s\S]{0,6000}?)<\/a>/gi)].map((m) => {
    const b = m[1 + 1];
    const title = cleanText((b.match(/mat-headline">([\s\S]*?)<\/span>/) || [, ''])[1]);
    const description = cleanText((b.match(/description truncate[^>]*>([\s\S]*?)<\/span>/) || [, ''])[1]).slice(0, 220);
    const date = fmtDate((b.match(/mat-body-medium">([A-Z][a-z]{2}\s+\d{1,2}\s+20\d\d)</) || [, ''])[1]);
    return {
      title,
      description,
      link: `https://www.gelato.com${m[1]}`,
      source: 'Gelato Blog',
      date,
    };
  }).filter((a) => a.title);
}

async function fromWhatTheyThink() {
  const html = await getText('https://whattheythink.com/news/');
  const candidates = [...html.matchAll(/<a[^>]+href="(https:\/\/whattheythink\.com\/news\/[^"]+)"[^>]*>([\s\S]{0,250}?)<\/a>/gi)]
    .map((m) => ({ link: m[1], title: cleanText(m[2]) }))
    .filter((a) => a.title.length > 20 && INCLUDE.test(a.title) && !EXCLUDE.test(a.title));
  const seen = new Set();
  const unique = candidates
    .filter((a) => (seen.has(a.link) ? false : (seen.add(a.link), true)))
    .sort((a, b) => Number((b.link.match(/\/news\/(\d+)-/) || [, 0])[1]) - Number((a.link.match(/\/news\/(\d+)-/) || [, 0])[1]))
    .slice(0, 6);
  return Promise.allSettled(unique.map(async (a) => {
    const page = await getText(a.link, 6000);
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

  const results = await Promise.allSettled([fromImpressions(), fromGelato(), fromWhatTheyThink()]);
  const seen = new Set();
  const articles = results
    .filter((r) => r.status === 'fulfilled')
    .flatMap((r) => r.value)
    .filter((a) => a && a.title && a.link && INCLUDE.test(`${a.title} ${a.description}`) && !EXCLUDE.test(`${a.title} ${a.description}`))
    .filter((a) => (seen.has(a.link) ? false : (seen.add(a.link), true)))
    .sort((a, b) => Date.parse(b.date || 0) - Date.parse(a.date || 0))
    .slice(0, 30);

  if (articles.length) {
    cache = { at: Date.now(), items: articles };
  }
  return res.status(200).json({
    updatedAt: new Date(cache.at || Date.now()).toISOString(),
    sources: ['Impressions Magazine', 'Gelato Blog', 'WhatTheyThink'],
    articles: articles.length ? articles : cache.items,
  });
}
