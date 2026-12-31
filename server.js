/**
 * Tech Pulse — Local / Persistent Node.js Server
 * Created by Debnil Pal
 * Runs Express + Socket.IO WebSockets + 30-min Scheduled Web Scraping + Web Push Notifications.
 */

require('dotenv').config();
const path = require('path');
const http = require('http');
const express = require('express');
const cors = require('cors');
const cron = require('node-cron');
const { Server } = require('socket.io');

const { scrapeAllNews, filterArticles, selectTop15, scrapeArticleText, CATEGORY_META } = require('./lib/scraper');
const { summarizeWithGemini, isGeminiConfigured } = require('./lib/summarizer');
const { applySecurityHeaders, createExpressRateLimiter, isSafePublicUrl, safeSecretEqual } = require('./lib/security');
const push = require('./lib/push');

const PORT = Number(process.env.PORT || 3000);
const SCRAPE_MINUTES = Math.max(5, Math.min(59, Number(process.env.SCRAPE_INTERVAL_MINUTES || 30)));

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: process.env.PUBLIC_SITE_URL || true,
    methods: ['GET', 'POST'],
  },
});

app.use(applySecurityHeaders);
app.use(cors({ origin: process.env.PUBLIC_SITE_URL || true, methods: ['GET', 'POST'] }));
app.use(express.json({ limit: '256kb' }));

const refreshLimiter = createExpressRateLimiter('refresh', { max: 6, windowMs: 60_000 });
const summarizeLimiter = createExpressRateLimiter('summarize', { max: 15, windowMs: 60_000 });
const pushLimiter = createExpressRateLimiter('push', { max: 20, windowMs: 60_000 });

const sseClients = new Set();

function broadcastSSE(event, data) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(payload);
    } catch {
      sseClients.delete(res);
    }
  }
}

function broadcastEvent(event, data) {
  io.emit(event, data);
  broadcastSSE(event, data);
}

app.get('/sw.js', (req, res) => {
  res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
  res.setHeader('Service-Worker-Allowed', '/');
  res.sendFile(path.join(__dirname, 'public', 'sw.js'));
});

app.get('/manifest.json', (req, res) => {
  res.setHeader('Content-Type', 'application/manifest+json');
  res.sendFile(path.join(__dirname, 'public', 'manifest.json'));
});

app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/status', (req, res) => {
  res.json({
    ok: true,
    name: 'Tech Pulse',
    creator: 'Debnil Pal',
    runtime: 'node-socketio',
    socketEnabled: true,
    sseEnabled: true,
    connectedClients: io.engine.clientsCount + sseClients.size,
    geminiConfigured: isGeminiConfigured(),
    geminiModel: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
    pushConfigured: push.isPushConfigured(),
    pushSubscribers: push.getSubscriptionCount(),
    scrapeIntervalMinutes: SCRAPE_MINUTES,
    categories: CATEGORY_META,
  });
});

app.get('/api/news', async (req, res) => {
  try {
    const { category, company, q, refresh } = req.query;
    const data = await scrapeAllNews({ force: refresh === '1' || refresh === 'true' });
    const filtered = filterArticles(data.articles, { category, company, q });
    res.json({
      articles: filtered,
      top15: selectTop15(data.articles, { forceShuffle: req.query.shuffle === '1' }),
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
});

async function runScrapeAndNotify({ force = true, trigger = 'manual', sendDigest = false } = {}) {
  broadcastEvent('scraper:status', { state: 'scraping', trigger, at: new Date().toISOString() });
  const result = await scrapeAllNews({ force });

  broadcastEvent('news:update', {
    total: result.articles.length,
    newCount: result.newArticles.length,
    lastUpdated: result.lastUpdated,
    sourcesSucceeded: result.sourcesSucceeded,
    sourcesChecked: result.sourcesChecked,
    trigger,
  });

  const lead = result.newArticles[0] || (sendDigest ? (result.top15 || [])[0] : null);
  if (lead) {
    if (result.newArticles.length > 0) {
      broadcastEvent('news:breaking', { articles: result.newArticles.slice(0, 3), at: new Date().toISOString() });
    }
    const extraCount = Math.max(0, result.newArticles.length - 1);
    const title = result.newArticles.length > 0
      ? `Tech Pulse · ${lead.categoryLabel}`
      : `Tech Pulse · 30-Min Briefing`;
    const body = extraCount > 0
      ? `${lead.title} (+${extraCount} more updates)`
      : lead.title;

    await push.sendPushToAll(
      {
        title,
        body,
        url: lead.url,
        tag: `tech-pulse-${lead.id}`,
        badgeCount: result.newArticles.length || 1,
      },
      result.newArticles.length > 0 ? lead : null
    );
  }

  broadcastEvent('scraper:status', {
    state: 'idle',
    trigger,
    lastUpdated: result.lastUpdated,
    newCount: result.newArticles.length,
  });
  return result;
}

app.post('/api/refresh', refreshLimiter, async (req, res) => {
  try {
    const result = await runScrapeAndNotify({ force: true, trigger: 'manual' });
    res.json({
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
});

app.post('/api/summarize', summarizeLimiter, async (req, res) => {
  try {
    const { title, excerpt, source, category, url } = req.body || {};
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
    res.json({
      ok: true,
      ...result,
      geminiConfigured: isGeminiConfigured(),
    });
  } catch (err) {
    res.status(500).json({ error: 'Summarization failed', details: err.message });
  }
});

app.get('/api/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  sseClients.add(res);
  res.write(`event: connected\ndata: ${JSON.stringify({ mode: 'sse', at: new Date().toISOString() })}\n\n`);

  const heartbeat = setInterval(() => {
    res.write(': heartbeat\n\n');
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    sseClients.delete(res);
  });
});

app.get('/api/push/vapid-key', (req, res) => {
  res.json({
    publicKey: push.getPublicKey(),
    configured: push.isPushConfigured(),
  });
});

app.post('/api/push/subscribe', pushLimiter, (req, res) => {
  try {
    const { subscription, preferences } = req.body || {};
    const count = push.saveSubscription(subscription, preferences);
    res.json({ ok: true, subscribers: count });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/push/unsubscribe', pushLimiter, (req, res) => {
  const { endpoint } = req.body || {};
  const count = push.removeSubscription(endpoint);
  res.json({ ok: true, subscribers: count });
});

app.post('/api/push/test', pushLimiter, async (req, res) => {
  try {
    const { subscription } = req.body || {};
    const payload = {
      title: 'Tech Pulse · Alerts Active',
      body: '30-minute AI, Cyber, Quantum, Chips, Layoffs & Economy notifications are active!',
      url: '/',
      tag: 'tech-pulse-test-alert',
    };
    if (subscription && subscription.endpoint) {
      await push.sendPushToOne(subscription, payload);
      return res.json({ ok: true, sent: 1 });
    }
    const cronSecret = (process.env.CRON_SECRET || '').trim();
    const auth = req.headers.authorization || '';
    if (cronSecret && !safeSecretEqual(auth, `Bearer ${cronSecret}`)) {
      return res.status(401).json({ error: 'Provide a push subscription or valid CRON_SECRET to broadcast' });
    }
    const result = await push.sendPushToAll(payload);
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

io.on('connection', (socket) => {
  io.emit('clients:count', { count: io.engine.clientsCount });

  socket.on('scrape:request', async () => {
    try {
      await runScrapeAndNotify({ force: true, trigger: 'socket-client' });
    } catch (err) {
      socket.emit('scraper:status', { state: 'error', message: err.message });
    }
  });

  socket.on('disconnect', () => {
    io.emit('clients:count', { count: io.engine.clientsCount });
  });
});

// 30-minute digest scrape + background Web Push notifications (works even when app is closed)
cron.schedule(`*/${SCRAPE_MINUTES} * * * *`, () => {
  runScrapeAndNotify({ force: true, trigger: 'cron', sendDigest: true }).catch((err) =>
    console.warn('[cron] scrape error:', err.message)
  );
});

server.listen(PORT, () => {
  console.log(`\n  Tech Pulse Newsroom (by Debnil Pal) running at http://localhost:${PORT}`);
  console.log(`  WebSockets (Socket.IO): ENABLED`);
  console.log(`  Push Digest interval  : every ${SCRAPE_MINUTES} min`);
  console.log(`  Gemini AI summaries   : ${isGeminiConfigured() ? 'ENABLED' : 'FALLBACK (set GEMINI_API_KEY in .env)'}`);
  console.log(`  Web Push (VAPID)      : ${push.isPushConfigured() ? 'ENABLED' : 'DISABLED (set VAPID keys in .env)'}\n`);

  scrapeAllNews({ force: false })
    .then((r) => console.log(`[startup] Loaded ${r.articles.length} articles from ${r.sourcesSucceeded}/${r.sourcesChecked} sources`))
    .catch((err) => console.warn('[startup] initial scrape failed:', err.message));
});
