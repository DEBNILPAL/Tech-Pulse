const { scrapeAllNews, CATEGORY_META } = require('../lib/scraper');
const { isGeminiConfigured } = require('../lib/summarizer');
const push = require('../lib/push');

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  const data = await scrapeAllNews({ force: false }).catch(() => ({ articles: [], lastUpdated: null }));
  res.status(200).json({
    ok: true,
    runtime: 'vercel-serverless',
    socketEnabled: false,
    sseEnabled: true,
    geminiConfigured: isGeminiConfigured(),
    geminiModel: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
    pushConfigured: push.isPushConfigured(),
    pushSubscribers: push.getSubscriptionCount(),
    totalArticles: data.articles.length,
    lastUpdated: data.lastUpdated,
    categories: CATEGORY_META,
  });
};
