/**
 * Live web scraper & RSS aggregator for Tech Pulse.
 * - Parses curated famous RSS/Atom feeds (AI, Research, Chips, Cyber Attacks, Quantum, Layoffs, Tech, Economy)
 * - Scrapes HTML pages directly with Cheerio (Hugging Face Daily Papers, Hacker News front page)
 * - Enriches missing thumbnails via og:image / twitter:image scraping
 * - Computes a smart Top 15 overall ranking balancing recency, source weight, and category diversity
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cheerio = require('cheerio');
const Parser = require('rss-parser');
const { RSS_SOURCES, COMPANY_RULES, CATEGORY_META } = require('./sources');
const { cleanText, buildEasyFallbackSummary } = require('./summarizer');
const { isSafePublicUrl } = require('./security');

const parser = new Parser({
  timeout: 12000,
  headers: {
    'User-Agent': 'Mozilla/5.0 (compatible; TechPulseBot/1.0; +https://vercel.app)',
    Accept: 'application/rss+xml, application/xml, text/xml, text/html;q=0.9, */*;q=0.8',
  },
  customFields: {
    item: [
      ['media:content', 'mediaContent'],
      ['media:thumbnail', 'mediaThumbnail'],
      ['content:encoded', 'contentEncoded'],
    ],
  },
});

const IS_VERCEL = Boolean(process.env.VERCEL);
const CACHE_DIR = IS_VERCEL ? '/tmp' : path.join(__dirname, '..', '.cache');
const CACHE_FILE = path.join(CACHE_DIR, 'tech-pulse-news.json');

let memoryCache = {
  articles: [],
  lastUpdated: null,
  sourcesChecked: 0,
  sourcesSucceeded: 0,
  errors: [],
};

let inFlightScrape = null;

function makeId(url) {
  return crypto.createHash('sha1').update(String(url)).digest('hex').slice(0, 14);
}

function normalizeUrl(url = '') {
  try {
    const u = new URL(url.trim());
    u.hash = '';
    ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'ref'].forEach((k) =>
      u.searchParams.delete(k)
    );
    return u.toString();
  } catch {
    return String(url || '').trim();
  }
}

function extractImageFromItem(item) {
  if (item.mediaContent?.$?.url && /^https?:\/\//i.test(item.mediaContent.$.url)) {
    return item.mediaContent.$.url;
  }
  if (Array.isArray(item.mediaContent) && item.mediaContent[0]?.$?.url) {
    return item.mediaContent[0].$.url;
  }
  if (item.mediaThumbnail?.$?.url && /^https?:\/\//i.test(item.mediaThumbnail.$.url)) {
    return item.mediaThumbnail.$.url;
  }
  if (item.enclosure?.url && /image/i.test(item.enclosure.type || 'image')) {
    return item.enclosure.url;
  }
  const html = item.contentEncoded || item.content || item.summary || '';
  if (html && /<img/i.test(html)) {
    const $ = cheerio.load(html);
    const src = $('img').first().attr('src') || $('img').first().attr('data-src');
    if (src && /^https?:\/\//i.test(src)) return src;
  }
  return null;
}

function detectCompanies(text, defaultCompany) {
  const found = new Set();
  for (const rule of COMPANY_RULES) {
    if (rule.pattern.test(text)) {
      found.add(rule.name);
    }
  }
  if (defaultCompany && found.size === 0) found.add(defaultCompany);
  return Array.from(found);
}

function classifyCategory(title, snippet, fallbackCategory) {
  const combined = `${title} ${snippet}`.toLowerCase();

  if (/\b(layoff|laid off|job cut|cuts? \d+ jobs|workforce reduction|downsizing|furlough|severance|headcount reduction)\b/.test(combined)) {
    return 'layoffs';
  }
  if (/\b(cyberattack|cyber attack|ransomware|data breach|zero-day|zero day|phishing|malware|hacked|hacker|exploit|cve-\d{4}|vulnerability|ddos|botnet|infosec|cybersecurity)\b/.test(combined)) {
    return 'cyber';
  }
  if (/\b(quantum computer|quantum computing|quantum chip|qubit|quantum supremacy|quantum error|quantum processor|post-quantum|quantum cryptography|majorana|willow chip)\b/.test(combined)) {
    return 'quantum';
  }
  if (/\b(startup|series [abcde]|seed round|funding round|raised \$\d+|raises \$\d+|unicorn|venture capital|yc |y combinator|ipo filing|founder)\b/.test(combined)) {
    return 'startups';
  }
  if (/\b(nvidia|tsmc|asml|semiconductor|gpu|wafer|chipmaker|chip export|h100|h200|b200|blackwell|intel foundry|amd instinct|2nm|3nm|dram|hbm)\b/.test(combined)) {
    return 'chips';
  }
  if (/\b(india|indian|modi|lok sabha|rajya sabha|parliament|rbi |sebi|rupee|bengaluru|mumbai|delhi|hyderabad|upi |niti aayog|digital india|make in india|bill passed)\b/.test(combined) && fallbackCategory !== 'world') {
    return 'india';
  }
  if (/\b(inflation|federal reserve|central bank|gdp|tariff|recession|interest rate|world economy|stock market|wall street|imf|world bank|treasury|dollar|bond yield)\b/.test(combined)) {
    return 'economy';
  }
  if (/\b(arxiv|paper|benchmark|preprint|theorem|transformer architecture|ablation|weights|parameter model)\b/.test(combined) && fallbackCategory !== 'economy' && fallbackCategory !== 'world') {
    return 'research';
  }
  if (/\b(openai|anthropic|deepseek|chatgpt|claude|gemini|llm|foundation model|ai agent|artificial intelligence|machine learning|deepmind|copilot)\b/.test(combined)) {
    return 'ai';
  }
  if (fallbackCategory === 'world') {
    return 'world';
  }
  return fallbackCategory || 'technology';
}

function parseDateSafe(dateStr) {
  if (!dateStr) return new Date().toISOString();
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return new Date().toISOString();
  if (d.getTime() > Date.now() + 24 * 60 * 60 * 1000) return new Date().toISOString();
  return d.toISOString();
}

function computeImpactScore(article, sourceWeight = 7) {
  const ageHours = Math.max(0, (Date.now() - new Date(article.publishedAt).getTime()) / (1000 * 60 * 60));
  const recencyBoost = Math.max(0, 48 - ageHours) * 0.45;
  const companyBoost = Math.min(3, (article.companies || []).length) * 2.5;
  const imageBoost = article.image ? 3 : 0;
  const officialBoost = article.sourceType === 'official' ? 5 : article.sourceType === 'news' ? 3 : 0;
  return sourceWeight + recencyBoost + companyBoost + imageBoost + officialBoost;
}

function buildArticle({ title, url, source, sourceType, publishedAt, excerpt, image, category, defaultCompany, sourceWeight = 7 }) {
  const cleanTitle = cleanText(title)
    .replace(/\s*-\s*[^-]{2,40}$/, (match) => (sourceType === 'wire' ? '' : match))
    .trim();
  const cleanUrl = normalizeUrl(url);
  if (!cleanTitle || !cleanUrl || !/^https?:\/\//i.test(cleanUrl)) return null;

  const cleanExcerpt = cleanText(excerpt).slice(0, 1200);
  const resolvedCategory = classifyCategory(cleanTitle, cleanExcerpt, category);
  const companies = detectCompanies(`${cleanTitle} ${cleanExcerpt}`, defaultCompany);
  const summary = buildEasyFallbackSummary(cleanTitle, cleanExcerpt, resolvedCategory);

  const art = {
    id: makeId(cleanUrl),
    title: cleanTitle,
    url: cleanUrl,
    source: source || 'Web Source',
    sourceType: sourceType || 'news',
    publishedAt: parseDateSafe(publishedAt),
    category: resolvedCategory,
    categoryLabel: (CATEGORY_META[resolvedCategory] || CATEGORY_META.technology).label,
    companies,
    summary,
    excerpt: cleanExcerpt.slice(0, 600),
    image: image && /^https?:\/\//i.test(image) ? image : null,
  };
  art.score = Number(computeImpactScore(art, sourceWeight).toFixed(2));
  return art;
}

/**
 * Deterministic hash in [0, 1) for rotating Top 15 selections cleanly every 30 minutes.
 */
function slotJitter(id, slotNumber) {
  const h = crypto.createHash('sha1').update(`${id}:${slotNumber}`).digest();
  return h.readUInt32BE(0) / 0xffffffff;
}

/**
 * Pick the Top 15 overall news stories dynamically:
 * - Recomputes recency decay on every call
 * - Rotates candidates across a 30-minute slot so Top 15 refreshes throughout the day
 * - Balances across all 11 verticals (AI, World, India, Startups, Cyber, Quantum, Chips, Layoffs, Economy, Research, Tech)
 */
function selectTop15(articles = [], { forceShuffle = false } = {}) {
  if (articles.length <= 15) return articles.slice();

  const slot = forceShuffle
    ? Math.floor(Date.now() / 1000)
    : Math.floor(Date.now() / (30 * 60 * 1000));

  const ranked = articles
    .map((a) => {
      const ageHours = Math.max(0, (Date.now() - new Date(a.publishedAt).getTime()) / (1000 * 60 * 60));
      const freshBonus = Math.max(0, 36 - ageHours) * 0.55;
      const rotationBoost = slotJitter(a.id, slot) * 14;
      const dynamicScore = (a.score || 10) * 0.55 + freshBonus + rotationBoost + (a.image ? 2.5 : 0);
      return { article: a, dynamicScore };
    })
    .sort((x, y) => y.dynamicScore - x.dynamicScore)
    .map((x) => x.article);

  const picked = [];
  const usedIds = new Set();
  const catCounts = {};

  // First pass: 1 strong story from each of the 11 verticals
  const orderedCats = ['ai', 'world', 'india', 'startups', 'cyber', 'quantum', 'chips', 'layoffs', 'economy', 'research', 'technology'];
  for (const cat of orderedCats) {
    const match = ranked.find((a) => a.category === cat && !usedIds.has(a.id));
    if (match) {
      picked.push(match);
      usedIds.add(match.id);
      catCounts[cat] = 1;
    }
  }

  // Second pass: fill remaining 4 slots with highest dynamic-scored stories (max 2 per category)
  for (const a of ranked) {
    if (picked.length >= 15) break;
    if (usedIds.has(a.id)) continue;
    const count = catCounts[a.category] || 0;
    if (count >= 2) continue;
    picked.push(a);
    usedIds.add(a.id);
    catCounts[a.category] = count + 1;
  }

  for (const a of ranked) {
    if (picked.length >= 15) break;
    if (usedIds.has(a.id)) continue;
    picked.push(a);
    usedIds.add(a.id);
  }

  return picked.slice(0, 15);
}

/**
 * Fetch og:image / twitter:image for a small batch of articles that lack thumbnails.
 */
async function fetchOgImage(url) {
  if (!isSafePublicUrl(url) || /news\.google\.com|arxiv\.org/i.test(url)) return null;
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; TechPulseBot/1.0)',
        Accept: 'text/html',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return null;
    if (res.url && !isSafePublicUrl(res.url)) return null;
    const html = await res.text();
    const headChunk = html.slice(0, 45000);
    const $ = cheerio.load(headChunk);
    const candidates = [
      $('meta[property="og:image"]').attr('content'),
      $('meta[property="og:image:secure_url"]').attr('content'),
      $('meta[name="twitter:image"]').attr('content'),
      $('meta[name="twitter:image:src"]').attr('content'),
    ];
    for (const c of candidates) {
      if (c && /^https?:\/\//i.test(c.trim()) && !/sprite|logo|favicon|1x1/i.test(c)) {
        return c.trim();
      }
    }
    return null;
  } catch {
    return null;
  }
}

async function enrichMissingThumbnails(articles) {
  const candidates = articles.filter((a) => !a.image && !/news\.google\.com|arxiv\.org/i.test(a.url)).slice(0, 18);
  if (candidates.length === 0) return;

  await Promise.allSettled(
    candidates.map(async (art) => {
      const img = await fetchOgImage(art.url);
      if (img) art.image = img;
    })
  );
}

/**
 * Fetch and parse a single RSS/Atom feed.
 */
async function scrapeRssSource(src) {
  const feed = await parser.parseURL(src.url);
  const items = (feed.items || []).slice(0, 10);
  const results = [];
  for (const item of items) {
    const rawSource = src.type === 'wire' && item.source ? cleanText(item.source) : src.name;
    const article = buildArticle({
      title: item.title,
      url: item.link || item.guid,
      source: rawSource,
      sourceType: src.type,
      publishedAt: item.isoDate || item.pubDate,
      excerpt: item.contentSnippet || item.summary || item.content || '',
      image: extractImageFromItem(item),
      category: src.category,
      defaultCompany: src.defaultCompany,
      sourceWeight: src.weight || 7,
    });
    if (article) results.push(article);
  }
  return results;
}

/**
 * Direct HTML web scrape of Hugging Face Daily Papers (AI Research).
 */
async function scrapeHuggingFacePapers() {
  const res = await fetch('https://huggingface.co/papers', {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; TechPulseBot/1.0)' },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`Hugging Face HTTP ${res.status}`);
  const html = await res.text();
  const $ = cheerio.load(html);
  const results = [];

  $('article').each((i, el) => {
    if (i >= 10) return false;
    const linkEl = $(el).find('h3 a').first();
    const title = linkEl.text().trim();
    const href = linkEl.attr('href');
    if (!title || !href) return;
    const url = href.startsWith('http') ? href : `https://huggingface.co${href}`;
    const img = $(el).find('img').first().attr('src');
    const summaryText = $(el).find('p').first().text().trim() ||
      'Trending AI research paper featured on Hugging Face Daily Papers.';
    const article = buildArticle({
      title,
      url,
      source: 'Hugging Face Papers',
      sourceType: 'paper',
      publishedAt: new Date().toISOString(),
      excerpt: summaryText,
      image: img && img.startsWith('http') ? img : null,
      category: 'research',
      sourceWeight: 8,
    });
    if (article) results.push(article);
  });

  return results;
}

/**
 * Direct HTML web scrape of Hacker News front page.
 */
async function scrapeHackerNewsFrontPage() {
  const res = await fetch('https://news.ycombinator.com/', {
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; TechPulseBot/1.0)' },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`Hacker News HTTP ${res.status}`);
  const html = await res.text();
  const $ = cheerio.load(html);
  const results = [];
  const relevantRegex = /\b(ai|llm|gpt|openai|anthropic|claude|deepseek|google|deepmind|microsoft|nvidia|tsmc|chip|gpu|silicon|semiconductor|model|research|paper|economy|market|tariff|fed|robot|agent|cyber|hack|breach|ransomware|quantum|layoff)\b/i;

  $('tr.athing').each((i, el) => {
    if (results.length >= 10) return false;
    const titleEl = $(el).find('.titleline > a').first();
    const title = titleEl.text().trim();
    const href = titleEl.attr('href');
    if (!title || !href || !/^https?:\/\//i.test(href)) return;
    if (!relevantRegex.test(title)) return;
    const domain = $(el).find('.sitestr').first().text().trim();
    const article = buildArticle({
      title,
      url: href,
      source: domain ? `HN · ${domain}` : 'Hacker News',
      sourceType: 'news',
      publishedAt: new Date().toISOString(),
      excerpt: `Trending on Hacker News${domain ? ` (${domain})` : ''}: ${title}`,
      image: null,
      category: 'technology',
      sourceWeight: 8,
    });
    if (article) results.push(article);
  });

  return results;
}

function loadCacheFromDisk() {
  if (memoryCache.articles.length > 0) return memoryCache;
  try {
    if (fs.existsSync(CACHE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
      if (parsed && Array.isArray(parsed.articles)) {
        memoryCache = parsed;
      }
    }
  } catch {
    // ignore corrupt cache
  }
  return memoryCache;
}

function saveCacheToDisk(data) {
  try {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(CACHE_FILE, JSON.stringify(data), 'utf8');
  } catch {
    // non-fatal
  }
}

function isCacheFresh() {
  const ttlMinutes = Math.max(1, Number(process.env.CACHE_TTL_MINUTES || 10));
  if (!memoryCache.lastUpdated || memoryCache.articles.length === 0) return false;
  const ageMs = Date.now() - new Date(memoryCache.lastUpdated).getTime();
  return ageMs < ttlMinutes * 60 * 1000;
}

async function scrapeAllNews({ force = false } = {}) {
  loadCacheFromDisk();
  if (!force && isCacheFresh()) {
    return {
      ...memoryCache,
      top15: selectTop15(memoryCache.articles),
      newArticles: [],
      fromCache: true,
    };
  }
  if (inFlightScrape) return inFlightScrape;

  inFlightScrape = (async () => {
    const previousIds = new Set(memoryCache.articles.map((a) => a.id));
    const maxArticles = Math.max(80, Number(process.env.MAX_ARTICLES || 260));

    const tasks = [
      ...RSS_SOURCES.map((src) => ({ name: src.name, fn: () => scrapeRssSource(src) })),
      { name: 'Hugging Face Papers (HTML)', fn: scrapeHuggingFacePapers },
      { name: 'Hacker News (HTML)', fn: scrapeHackerNewsFrontPage },
    ];

    const settled = await Promise.allSettled(tasks.map((t) => t.fn()));
    const byId = new Map();
    const errors = [];
    let succeeded = 0;

    settled.forEach((res, idx) => {
      if (res.status === 'fulfilled') {
        succeeded += 1;
        for (const art of res.value) {
          if (!byId.has(art.id)) {
            byId.set(art.id, art);
          }
        }
      } else {
        errors.push({ source: tasks[idx].name, message: res.reason?.message || 'Failed' });
      }
    });

    const seenTitles = new Set();
    const merged = [];
    const allSorted = Array.from(byId.values()).sort(
      (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
    );

    for (const art of allSorted) {
      const titleKey = art.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 65);
      if (seenTitles.has(titleKey)) continue;
      seenTitles.add(titleKey);
      merged.push(art);
      if (merged.length >= maxArticles) break;
    }

    const finalArticles = merged.length > 0 ? merged : memoryCache.articles;

    // Enrich missing thumbnails on top stories in parallel (fast 3.5s cap)
    await enrichMissingThumbnails(finalArticles);

    const newArticles = previousIds.size > 0
      ? finalArticles.filter((a) => !previousIds.has(a.id))
      : [];

    memoryCache = {
      articles: finalArticles,
      lastUpdated: new Date().toISOString(),
      sourcesChecked: tasks.length,
      sourcesSucceeded: succeeded,
      errors: errors.slice(0, 12),
    };

    if (finalArticles.length > 0) {
      saveCacheToDisk(memoryCache);
    }

    return {
      ...memoryCache,
      top15: selectTop15(finalArticles),
      newArticles,
      fromCache: false,
    };
  })();

  try {
    return await inFlightScrape;
  } finally {
    inFlightScrape = null;
  }
}

function filterArticles(articles, { category, company, q } = {}) {
  let out = articles || [];
  if (category && category !== 'all') {
    const c = category.toLowerCase();
    out = out.filter((a) => a.category === c);
  }
  if (company && company !== 'all') {
    const comp = company.toLowerCase();
    out = out.filter((a) => (a.companies || []).some((x) => x.toLowerCase() === comp));
  }
  if (q && q.trim()) {
    const needle = q.trim().toLowerCase();
    out = out.filter(
      (a) =>
        a.title.toLowerCase().includes(needle) ||
        (a.summary || '').toLowerCase().includes(needle) ||
        (a.source || '').toLowerCase().includes(needle) ||
        (a.companies || []).some((c) => c.toLowerCase().includes(needle))
    );
  }
  return out;
}

async function scrapeArticleText(url) {
  if (!isSafePublicUrl(url)) return '';
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; TechPulseBot/1.0)',
        Accept: 'text/html',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return '';
    if (res.url && !isSafePublicUrl(res.url)) return '';
    const html = (await res.text()).slice(0, 250000);
    const $ = cheerio.load(html);
    $('script, style, nav, footer, header, aside, noscript, iframe').remove();
    const paragraphs = [];
    const container = $('article').length ? $('article') : $('main').length ? $('main') : $('body');
    container.find('p').each((_, p) => {
      const txt = $(p).text().trim();
      if (txt.length > 40) paragraphs.push(txt);
    });
    return paragraphs.slice(0, 14).join(' ').slice(0, 3500);
  } catch {
    return '';
  }
}

module.exports = {
  scrapeAllNews,
  loadCacheFromDisk,
  filterArticles,
  selectTop15,
  scrapeArticleText,
  CATEGORY_META,
};
