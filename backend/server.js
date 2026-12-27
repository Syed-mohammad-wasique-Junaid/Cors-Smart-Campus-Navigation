const express = require("express");
const path = require("path");
const http = require("http");
const WebSocket = require("ws");
const helmet = require("helmet");

const { loadEnvFiles } = require("./src/utils/env");
const { createRateLimiter } = require("./src/middleware/rateLimit");
const { createCorsMiddleware } = require("./src/middleware/corsHeaders");
const { CampusRepository } = require("./src/repositories/campusRepository");
const { NavigationEngine } = require("./src/services/navigationEngine");
const { SearchService } = require("./src/services/searchService");
const { CorsService } = require("./src/services/corsService");
const { PositioningEngine } = require("./src/services/positioningEngine");
const { QrService } = require("./src/services/qrService");
const { AssistantService } = require("./src/services/assistantService");
const { createCampusRouter } = require("./src/routes/campusRoutes");

const { loadCampuses } = require("./src/data/loadCampuses");
const { applyRealOutdoor } = require("./src/data/realOutdoor");

loadEnvFiles();

function createAppServer(options = {}) {
  const env = options.env || process.env;
  const app = express();

  app.use(
    helmet({
      referrerPolicy: { policy: "strict-origin-when-cross-origin" },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "https://unpkg.com"],
          styleSrc: [
            "'self'",
            "'unsafe-inline'",
            "https://fonts.googleapis.com",
            "https://unpkg.com",
            "https://unpkg.com",
          ],
          fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
          imgSrc: [
            "'self'",
            "data:",
            "blob:",
            "https://unpkg.com",
            "https://tile.openstreetmap.org",
          ],
          connectSrc: [
            "'self'",
            "ws:",
            "wss:",
            "https://photon.komoot.io",
            "https://valhalla1.openstreetmap.de",
          ],
          workerSrc: ["'self'", "blob:"],
        },
      },
    })
  );

  app.use(createCorsMiddleware(env));
  app.use(express.json({ limit: "256kb" }));
  app.use("/api", createRateLimiter({ windowMs: 60_000, maxRequests: 240 }));
  app.get("/api/client-config", (req, res) => {
    res.set("Cache-Control", "no-store");
    res.json({ googleMapsApiKey: env.GOOGLE_MAPS_API_KEY || "" });
  });

  // ===============================
  // Serve Frontend Static Assets
  // ===============================
  app.use(express.static(path.join(__dirname, "..", "frontend")));

  // ===============================
  // Preserved Canteen Occupancy State
  // ===============================
  let occupancy = 0;
  let peakOccupancy = 0;
  let totalScans = 0;
  const inside = new Set();
  let lastScan = null;
  const recentActivity = [];

  function addActivity(entry) {
    recentActivity.unshift(entry);
    if (recentActivity.length > 10) {
      recentActivity.pop();
    }
  }

  function getStatsPayload() {
    return {
      occupancy,
      peakOccupancy,
      totalScans,
      lastScan,
      recentActivity,
    };
  }

  // ===============================
  // Smart Campus Navigation Services
  // ===============================
  const repo = new CampusRepository(options.seedData);
  const navigationEngine = new NavigationEngine(repo);
  const searchService = new SearchService(repo);
  const corsService = new CorsService(env);
  const positioningEngine = new PositioningEngine(repo, corsService);
  const qrService = new QrService(repo, positioningEngine);
  const assistantService = new AssistantService({
    searchService,
    navigationEngine,
    positioningEngine,
    getCanteenStats: getStatsPayload,
  });

  app.use(
    "/api",
    createCampusRouter({
      repo,
      navigationEngine,
      searchService,
      positioningEngine,
      qrService,
      corsService,
      assistantService,
      getCanteenStats: getStatsPayload,
      env,
    })
  );

  // ===============================
  // HTTP + WebSocket Server
  // ===============================
  const server = http.createServer(app);
  const wss = new WebSocket.Server({ server });

  function broadcast(type, payload) {
    const message = JSON.stringify({ type, payload });
    wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(message);
      }
    });
  }

  wss.on("connection", (socket) => {
    socket.send(
      JSON.stringify({
        type: "init",
        payload: getStatsPayload(),
      })
    );
  });

  // ===============================
  // Preserved Barcode / Canteen Scan Endpoint (with hardened validation)
  // ===============================
  app.use("/scan", createRateLimiter({ windowMs: 60_000, maxRequests: 60 }));

  app.post("/scan", (req, res) => {
    const rawCode = req.body?.code;

    if (typeof rawCode !== "string" || rawCode.trim().length === 0) {
      return res.status(400).json({ error: "Missing or invalid code" });
    }

    const code = rawCode.trim();
    if (code.length > 128) {
      return res.status(400).json({ error: "Code exceeds maximum length (128)" });
    }

    let action = "enter";
    if (inside.has(code)) {
      inside.delete(code);
      occupancy = Math.max(0, occupancy - 1);
      action = "exit";
    } else {
      inside.add(code);
      occupancy += 1;
    }

    totalScans++;
    peakOccupancy = Math.max(peakOccupancy, occupancy);

    const scanData = {
      code,
      action,
      occupancy,
      ts: new Date().toISOString(),
    };

    lastScan = scanData;
    addActivity(scanData);

    broadcast("occupancy", scanData);
    broadcast("stats", getStatsPayload());

    return res.json({
      ok: true,
      payload: scanData,
    });
  });

  // ===============================
  // Health Endpoint
  // ===============================
  app.get("/health", (req, res) => {
    res.json({
      status: "ok",
      occupancy,
      peakOccupancy,
      totalScans,
      campusLoaded: Boolean(repo.getCampus()),
      corsStatus: corsService.getStatus().ntrip.status,
    });
  });

  return {
    app,
    server,
    wss,
    services: {
      repo,
      navigationEngine,
      searchService,
      corsService,
      positioningEngine,
      qrService,
      assistantService,
    },
  };
}

if (require.main === module) {
  const { server, services } = createAppServer({
    seedData: applyRealOutdoor(loadCampuses()),
  });
  const PORT = process.env.PORT || 3000;
  services.corsService.startIfConfigured();
  server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

module.exports = { createAppServer };

