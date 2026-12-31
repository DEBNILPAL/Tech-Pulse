/**
 * Web Push notification manager (VAPID).
 * Sends real background OS notifications to phones & PCs when the PWA is installed.
 */

const fs = require('fs');
const path = require('path');
const webpush = require('web-push');

const IS_VERCEL = Boolean(process.env.VERCEL);
const SUBS_DIR = IS_VERCEL ? '/tmp' : path.join(__dirname, '..', '.cache');
const SUBS_FILE = path.join(SUBS_DIR, 'push-subscriptions.json');

let configured = false;
let subscriptions = [];

function ensureConfigured() {
  if (configured) return Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
  const pub = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const priv = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (process.env.VAPID_SUBJECT || 'mailto:news-alerts@techpulse.local').trim();
  if (pub && priv) {
    try {
      webpush.setVapidDetails(subject, pub, priv);
      configured = true;
      return true;
    } catch (err) {
      console.warn('[push] Invalid VAPID keys:', err.message);
      return false;
    }
  }
  return false;
}

function loadSubscriptions() {
  if (subscriptions.length > 0) return subscriptions;
  try {
    if (fs.existsSync(SUBS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SUBS_FILE, 'utf8'));
      if (Array.isArray(parsed)) subscriptions = parsed;
    }
  } catch {
    // ignore
  }
  return subscriptions;
}

function saveSubscriptions() {
  try {
    fs.mkdirSync(SUBS_DIR, { recursive: true });
    fs.writeFileSync(SUBS_FILE, JSON.stringify(subscriptions), 'utf8');
  } catch {
    // ignore on read-only fs
  }
}

function getPublicKey() {
  return (process.env.VAPID_PUBLIC_KEY || '').trim() || null;
}

function saveSubscription(subscription, preferences = {}) {
  loadSubscriptions();
  if (!subscription || typeof subscription.endpoint !== 'string' || !/^https:\/\//i.test(subscription.endpoint)) {
    throw new Error('Invalid push subscription endpoint (must use HTTPS)');
  }
  if (!subscription.keys || typeof subscription.keys.p256dh !== 'string' || typeof subscription.keys.auth !== 'string') {
    throw new Error('Invalid push subscription keys');
  }
  const entry = {
    subscription,
    preferences: {
      categories: Array.isArray(preferences.categories) && preferences.categories.length
        ? preferences.categories
        : ['ai', 'research', 'chips', 'cyber', 'quantum', 'layoffs', 'startups', 'india', 'world', 'technology', 'economy'],
      companies: Array.isArray(preferences.companies) ? preferences.companies : [],
    },
    updatedAt: new Date().toISOString(),
  };

  const idx = subscriptions.findIndex((s) => s.subscription.endpoint === subscription.endpoint);
  if (idx >= 0) {
    subscriptions[idx] = entry;
  } else {
    subscriptions.push(entry);
  }
  saveSubscriptions();
  return subscriptions.length;
}

function removeSubscription(endpoint) {
  loadSubscriptions();
  subscriptions = subscriptions.filter((s) => s.subscription.endpoint !== endpoint);
  saveSubscriptions();
  return subscriptions.length;
}

function matchesPreferences(article, prefs = {}) {
  if (!article) return true;
  const cats = prefs.categories || [];
  const comps = prefs.companies || [];
  const catOk = cats.length === 0 || cats.includes(article.category);
  const compOk = comps.length === 0 || (article.companies || []).some((c) => comps.includes(c));
  return catOk && compOk;
}

async function sendPushToAll(payload, articleForFilter = null) {
  if (!ensureConfigured()) return { sent: 0, skipped: true };
  loadSubscriptions();
  if (subscriptions.length === 0) return { sent: 0, skipped: false };

  const body = JSON.stringify(payload);
  let sent = 0;
  const staleEndpoints = new Set();

  await Promise.allSettled(
    subscriptions.map(async (item) => {
      if (articleForFilter && !matchesPreferences(articleForFilter, item.preferences)) return;
      try {
        await webpush.sendNotification(item.subscription, body);
        sent += 1;
      } catch (err) {
        if (err.statusCode === 404 || err.statusCode === 410) {
          staleEndpoints.add(item.subscription.endpoint);
        }
      }
    })
  );

  if (staleEndpoints.size > 0) {
    subscriptions = subscriptions.filter((s) => !staleEndpoints.has(s.subscription.endpoint));
    saveSubscriptions();
  }
  return { sent, skipped: false };
}

async function sendPushToOne(subscription, payload) {
  if (!ensureConfigured()) {
    throw new Error('VAPID keys are not configured in .env');
  }
  await webpush.sendNotification(subscription, JSON.stringify(payload));
  return true;
}

module.exports = {
  getPublicKey,
  isPushConfigured: ensureConfigured,
  saveSubscription,
  removeSubscription,
  sendPushToAll,
  sendPushToOne,
  getSubscriptionCount: () => {
    loadSubscriptions();
    return subscriptions.length;
  },
};
