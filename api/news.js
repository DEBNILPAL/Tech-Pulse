const { scrapeAllNews, filterArticles, selectTop15 } = require('../lib/scraper');
const { isGeminiConfigured } = require('../lib/summarizer');
const push = require('../lib/push');

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  try {
    const { category, company, q, refresh } = req.query || {};
    const data = await scrapeAllNews({ force: refresh === '1' || refresh === 'true' });
    const filtered = filterArticles(data.articles, { category, company, q });
    res.status(200).json({
      articles: filtered,
      top15: selectTop15(data.articles, { forceShuffle: req.query?.shuffle === '1' }),
      top15Slot: Math.floor(Date.now() / (30 * 60 * 1000)),
      total: data.articles.length,
      filteredTotal: filtered.length,
      lastUpdated: data.lastUpdated,
      sourcesChecked: data.sourcesChecked,
      sourcesSucceeded: data.sourcesSucceeded,
      fromCache: data.fromCache,
      geminiConfigured: isGeminiConfigured(),
      pushConfigured: push.isPushConfigured(),
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load news', details: err.message });
  }
};
