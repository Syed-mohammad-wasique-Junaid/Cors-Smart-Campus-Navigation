# Existing Features Inventory

Classification legend:
- **Working**: Implemented and verified in local execution / code inspection.
- **Partially implemented**: Present in code but incomplete, hardcoded, or environment-dependent.
- **Broken**: Does not function correctly as configured.
- **Missing**: Not present in the repository.
- **Requires verification**: Present or externally referenced; cannot be verified without external access/hardware.

## A. Existing Features in Current Repository (`Smart Canteen Dashboard`)

| Feature | Location | Status | Observations |
| --- | --- | --- | --- |
| Static frontend serving | `backend/server.js` | **Working** | Serves `../frontend` via `express.static`; verified `GET /` returns `200`. |
| Health check endpoint | `backend/server.js` | **Working** | `GET /health` returns `{ status: "ok", occupancy, peakOccupancy, totalScans }`. Verified locally. |
| Barcode scan ingestion (`POST /scan`) | `backend/server.js` | **Partially implemented** | Toggles `code` in `inside` `Set` (`enter`/`exit`), updates counters & `recentActivity` (max 10), broadcasts via WS. Lacks type/length validation, rate limiting, and persistence. |
| WebSocket server & state broadcast | `backend/server.js` | **Working** | `ws` sends `init` on connect and broadcasts `occupancy` + `stats` on scan. |
| Frontend WebSocket client | `frontend/app.js` | **Broken (local)** | Hardcoded to `wss://barcode-backend-cegj.onrender.com` while `POST /scan` uses same-origin `/scan`; blocked by default Helmet CSP or points away from local backend. |
| Keyboard-wedge barcode input listener | `frontend/app.js` | **Partially implemented** | Buffers keystrokes (<200ms gap) and posts on `Enter` with 350ms cooldown; lacks `input`/`textarea` target filtering. |
| Live occupancy & stats UI | `frontend/index.html`, `frontend/app.js`, `frontend/style.css` | **Working** | Displays current occupancy ring, peak occupancy, total scans, crowd status badge, last scan, and recent activity feed (note: `renderActivity` uses unsafe `innerHTML`). |
| Theme switcher (`Dark`, `Neon`, `Sunset`) | `frontend/index.html`, `frontend/app.js`, `frontend/style.css` | **Working** | Persists selected CSS class in `localStorage`. |
| Helmet HTTP security headers | `backend/server.js` | **Working** | `app.use(helmet())` enabled; needs explicit CSP directives once map/WS origins are finalized. |

## B. Smart Campus Navigation Features (from Master Specification)

| Domain | Feature | Status | Notes |
| --- | --- | --- | --- |
| Campus Data Model | Campus, buildings, floors, rooms, nodes, edges | **Missing** | No database, schema, or RNSIT geospatial dataset in repo. |
| Mapping UI | Outdoor campus map & indoor floor map | **Missing** | No MapLibre/Leaflet integration or map views. |
| Search | Search buildings, rooms, labs, offices, aliases | **Missing** | No search endpoint or search UI. |
| Routing Engine | Deterministic multi-floor indoor/outdoor A*/Dijkstra | **Missing** | No graph representation or routing logic. |
| Outdoor Positioning | Normalized GNSS engine, accuracy & jump filtering | **Missing** | No geolocation API integration or position state machine. |
| CORS / GNSS | Survey of India RINEX workflow, NTRIP/RTCM client | **Missing** | No GNSS/RTK processing scripts, NTRIP client, or credentials. |
| Indoor Positioning | QR checkpoints (`QR-...`), state machine, validation API | **Missing** | Only canteen barcode enter/exit toggle exists; no camera QR scanner or indoor node binding. |
| Frontend Screens | Splash, Home, Map, Search, Building, Floor, Nav, QR, Status, Alternatives, Settings, Info | **Missing** | Only single-page Canteen Dashboard exists. |
| Security & Reliability | Rate limiting, env config, offline/cached map fallback | **Missing** | Only `helmet()` and `process.env.PORT` exist. |
| Testing | Automated unit/integration/E2E tests | **Missing** | No test runner or test files exist. |
| External Prototype | `https://rnsit-campus-wayfinder.tejas8055.chatgpt.site` | **Requires verification** | Referenced in prompt, not present in local workspace. |

