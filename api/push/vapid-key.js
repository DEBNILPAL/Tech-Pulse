const push = require('../../lib/push');

module.exports = function handler(req, res) {
  res.status(200).json({
    publicKey: push.getPublicKey(),
    configured: push.isPushConfigured(),
  });
};
