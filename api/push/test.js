const { checkRateLimit, getClientIp, safeSecretEqual } = require('../../lib/security');
const push = require('../../lib/push');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const rl = checkRateLimit(`push-test:${getClientIp(req)}`, { max: 10, windowMs: 60_000 });
  if (!rl.allowed) {
    return res.status(429).json({ error: 'Too many test alert requests.' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const payload = {
      title: 'Tech Pulse · Alerts Active',
      body: '30-minute AI, Cyber, Quantum, Chips, Layoffs & Economy notifications are active!',
      url: '/',
      tag: 'tech-pulse-test-alert',
    };
    if (body.subscription && body.subscription.endpoint) {
      await push.sendPushToOne(body.subscription, payload);
      return res.status(200).json({ ok: true, sent: 1 });
    }
    const cronSecret = (process.env.CRON_SECRET || '').trim();
    const auth = req.headers.authorization || '';
    if (cronSecret && !safeSecretEqual(auth, `Bearer ${cronSecret}`)) {
      return res.status(401).json({ error: 'Provide a push subscription or valid CRON_SECRET.' });
    }
    const result = await push.sendPushToAll(payload);
    res.status(200).json({ ok: true, ...result });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};
