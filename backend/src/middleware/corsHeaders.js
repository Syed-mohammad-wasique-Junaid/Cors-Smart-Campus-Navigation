/**
 * Configures CORS based on ALLOWED_ORIGINS env variable (comma-separated).
 */
function createCorsMiddleware(env = process.env) {
  const allowed = String(env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  return (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && (allowed.length === 0 || allowed.includes(origin))) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,DELETE,OPTIONS");
      res.setHeader(
        "Access-Control-Allow-Headers",
        "Content-Type, Authorization, X-Session-Id, X-Admin-Token"
      );
    }

    if (req.method === "OPTIONS") {
      return res.status(204).end();
    }
    return next();
  };
}

module.exports = { createCorsMiddleware };

