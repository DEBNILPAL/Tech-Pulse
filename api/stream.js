const { scrapeAllNews } = require('../lib/scraper');

/**
 * Vercel-compatible Server-Sent Events (SSE) stream.
 * Emits initial connected event + live news count snapshot.
 */
module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');

  try {
    const data = await scrapeAllNews({ force: false });
    res.write(
      `event: connected\ndata: ${JSON.stringify({
        mode: 'sse',
        total: data.articles.length,
        lastUpdated: data.lastUpdated,
      })}\n\n`
    );
    res.write(
      `event: news:update\ndata: ${JSON.stringify({
        total: data.articles.length,
        newCount: 0,
        lastUpdated: data.lastUpdated,
        sourcesSucceeded: data.sourcesSucceeded,
        sourcesChecked: data.sourcesChecked,
      })}\n\n`
    );
  } catch (err) {
    res.write(`event: error\ndata: ${JSON.stringify({ message: err.message })}\n\n`);
  }

  res.end();
};
