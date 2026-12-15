/**
 * Simple sliding-window rate limiter middleware.
 */
function createRateLimiter({ windowMs = 60_000, maxRequests = 180 } = {}) {
  const hits = new Map();

  return (req, res, next) => {
    const key = req.ip || req.socket?.remoteAddress || "unknown";
    const now = Date.now();
    const record = hits.get(key);

    if (!record || now - record.windowStart >= windowMs) {
      hits.set(key, { windowStart: now, count: 1 });
      return next();
    }

    record.count += 1;
    if (record.count > maxRequests) {
      return res.status(429).json({
        error: "Too many requests. Please slow down and try again shortly.",
      });
    }

    return next();
  };
}

module.exports = { createRateLimiter };

