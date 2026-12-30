const { scrapeArticleText } = require('../lib/scraper');
const { summarizeWithGemini, isGeminiConfigured } = require('../lib/summarizer');
const { isSafePublicUrl, checkRateLimit, getClientIp } = require('../lib/security');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const rl = checkRateLimit(`summarize:${getClientIp(req)}`, { max: 15, windowMs: 60_000 });
  res.setHeader('X-RateLimit-Remaining', String(rl.remaining));
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(rl.retryAfterSec));
    return res.status(429).json({ error: 'Too many summarize requests. Try again shortly.' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const { title, excerpt, source, category, url } = body;
    if (!title || typeof title !== 'string') return res.status(400).json({ error: 'Missing article title' });
    if (url && !isSafePublicUrl(url)) return res.status(400).json({ error: 'Invalid or unsafe article URL' });

    let richText = typeof excerpt === 'string' ? excerpt.slice(0, 4000) : '';
    if (url && richText.length < 300) {
      const scraped = await scrapeArticleText(url);
      if (scraped.length > richText.length) richText = scraped;
    }

    const result = await summarizeWithGemini({
      title: title.slice(0, 300),
      text: richText,
      source: typeof source === 'string' ? source.slice(0, 120) : '',
      category: typeof category === 'string' ? category.slice(0, 40) : 'technology',
      url: url || '',
    });
    res.status(200).json({ ok: true, ...result, geminiConfigured: isGeminiConfigured() });
  } catch (err) {
    res.status(500).json({ error: 'Summarization failed', details: err.message });
  }
};
