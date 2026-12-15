# Proposed Architecture (Minimal Extension of Existing Stack)

## 1. Architectural Principle

Preserve the existing **Node.js + Express + `ws` + Vanilla Web Frontend** runtime (no framework rewrite unless needed) and extend it cleanly into modular layers. This avoids unnecessary build complexity while supporting a responsive mobile-first PWA/web application, deterministic graph routing, hybrid positioning, and CORS/GNSS tooling.

## 2. Logical Component Architecture

```text
+-------------------------------------------------------------------+
|               Frontend (Mobile-First PWA / Web App)               |
|  - MapLibre GL JS (outdoor campus map, pathways, buildings)       |
|  - Interactive SVG Indoor Floor Viewer (corridors, rooms, stairs) |
|  - QR Scanner (Web Camera / html5-qrcode or BarcodeDetector)      |
|  - Positioning Client (Browser Geolocation + State Machine UI)    |
|  - Preserved Smart Canteen Live Occupancy Panel                   |
+---------------------------------+---------------------------------+
                                  | HTTPS REST (/api/*) + WebSocket
+---------------------------------v---------------------------------+
|                   Backend API (Node.js / Express)                 |
|  - /api/campus, /api/buildings, /api/floors, /api/search          |
|  - /api/navigation/route  (Deterministic Graph Engine)            |
|  - /api/checkpoints/validate (QR indoor anchor verification)      |
|  - /api/position, /api/positioning/status (Normalized state)      |
|  - Preserved: POST /scan, GET /health, WS occupancy broadcasts    |
+-------+-------------------------+-------------------------+-------+
        |                         |                         |
+-------v-------+         +-------v-------+         +-------v-------+
| Routing Engine|         | Campus Store  |         | CORS / GNSS   |
| - A* / Dijkstra|        | - PostgreSQL  |         |   Service     |
| - Multi-floor |         |   + PostGIS   |         | - NTRIP client|
| - Accessible  |         |   (prod)      |         |   (when auth) |
| - Alternatives|         | - Verified    |         | - Offline     |
+---------------+         |   JSON/SQLite |         |   RINEX tools |
                          |   adapter(dev)|         |   (Python/    |
                          +---------------+         |    RTKLIB)    |
                                                    +---------------+
```

## 3. Recommended Minimal Extensions

1. **Backend Modularization (`backend/src/`)**:
   - Keep `backend/server.js` as the entry point (preserving `npm start`), refactoring route handlers, validation, routing engine, positioning state, and data repositories into `backend/src/` modules.
   - Add `cors`, `express-rate-limit`, `dotenv`, and input validation (lightweight schema validator).
2. **Database Layer**:
   - Design SQL schema for **PostgreSQL + PostGIS** (`campuses`, `buildings`, `floors`, `rooms`, `navigation_nodes`, `navigation_edges`, `qr_checkpoints`, `position_logs`, `route_closures`).
   - Provide a **repository abstraction** with a local JSON/SQLite seed fallback when PostgreSQL is not provisioned, so the application remains runnable locally after every milestone without blocking on DB setup.
3. **Frontend Modularization (`frontend/`)**:
   - Use **MapLibre GL JS** (via CDN or local vendor bundle with explicit Helmet CSP allowlist) for outdoor campus rendering.
   - Build a clean ES-module frontend (`frontend/js/...`) implementing the 12 required views/screens while preserving the Canteen Occupancy dashboard as a campus facility view (`/canteen` or Facilities tab) and fixing its WebSocket URL (`${protocol}//${window.location.host}`) and XSS escaping.
4. **GNSS / CORS Tooling (`gnss/`)**:
   - Separate Python/CLI scripts under `gnss/` for **archived RINEX 3.0 / Hatanaka decompression & RTKLIB post-processing experiments**, plus an optional Node NTRIP client (`gnss/ntrip-client.js`) controlled strictly by `.env` variables so the core navigation app never blocks or fabricates RTK status when hardware/credentials are absent.
5. **Testing (`tests/`)**:
   - Use Node.js built-in test runner (`node --test`, available natively in Node v24) for unit and HTTP integration tests with zero extra heavy dependencies.

