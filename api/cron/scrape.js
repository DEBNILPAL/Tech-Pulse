const { scrapeAllNews } = require('../lib/scraper');
const { safeSecretEqual } = require('../lib/security');
const push = require('../lib/push');

/**
 * Vercel Cron endpoint — runs every 30 minutes (configured in vercel.json).
 * Scrapes fresh news and sends background Web Push notifications to phones & PCs.
 */
module.exports = async function handler(req, res) {
  const cronSecret = (process.env.CRON_SECRET || '').trim();
  if (cronSecret) {
    const auth = req.headers.authorization || '';
    if (!safeSecretEqual(auth, `Bearer ${cronSecret}`)) {
      return res.status(401).json({ error: 'Unauthorized cron request' });
    }
  }

  try {
    const result = await scrapeAllNews({ force: true });
    const lead = result.newArticles[0] || (result.top15 || [])[0];
    let pushResult = { sent: 0 };

    if (lead) {
      const extraCount = Math.max(0, result.newArticles.length - 1);
      pushResult = await push.sendPushToAll(
        {
          title: result.newArticles.length > 0
            ? `Tech Pulse · ${lead.categoryLabel}`
            : 'Tech Pulse · 30-Min Briefing',
          body: extraCount > 0 ? `${lead.title} (+${extraCount} more updates)` : lead.title,
          url: lead.url,
          tag: `tech-pulse-${lead.id}`,
        },
        result.newArticles.length > 0 ? lead : null
      );
    }

    res.status(200).json({
      ok: true,
      scraped: result.articles.length,
      newArticles: result.newArticles.length,
      pushSent: pushResult.sent,
      lastUpdated: result.lastUpdated,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
