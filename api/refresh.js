const { scrapeAllNews } = require('../lib/scraper');
const { checkRateLimit, getClientIp } = require('../lib/security');
const push = require('../lib/push');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST' && req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const rl = checkRateLimit(`refresh:${getClientIp(req)}`, { max: 6, windowMs: 60_000 });
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(rl.retryAfterSec));
    return res.status(429).json({ error: 'Too many refresh requests. Try again shortly.' });
  }

  try {
    const result = await scrapeAllNews({ force: true });
    if (result.newArticles.length > 0) {
      const lead = result.newArticles[0];
      await push.sendPushToAll(
        {
          title: `Tech Pulse · ${lead.categoryLabel}`,
          body: lead.title,
          url: lead.url,
          tag: `tech-pulse-${lead.id}`,
        },
        lead
      );
    }
    res.status(200).json({
      ok: true,
      total: result.articles.length,
      newCount: result.newArticles.length,
      lastUpdated: result.lastUpdated,
      sourcesChecked: result.sourcesChecked,
      sourcesSucceeded: result.sourcesSucceeded,
    });
  } catch (err) {
    res.status(500).json({ error: 'Refresh failed', details: err.message });
  }
};
