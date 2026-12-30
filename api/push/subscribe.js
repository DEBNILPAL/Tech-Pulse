const push = require('../../lib/push');

module.exports = function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const count = push.saveSubscription(body.subscription, body.preferences);
    res.status(200).json({ ok: true, subscribers: count });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
};
