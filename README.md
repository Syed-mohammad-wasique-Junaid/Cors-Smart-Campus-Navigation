# Smart Campus Navigation Using CORS

Unified outdoor and multi-floor indoor campus navigation system targeting **RNS Institute of Technology (RNSIT), Bengaluru**, integrating deterministic graph routing, QR-anchored indoor positioning, Survey of India CORS readiness, and the preserved Smart Canteen real-time occupancy dashboard.

---

## Key Capabilities

1. **Deterministic Graph Routing (`A*` & `Dijkstra`)**:
   - Outdoor-to-indoor and multi-floor routing across gates, pathways, ramps, building entrances, corridors, staircases, and elevators.
   - Accessible routing (`accessibleOnly`), temporary edge closures, emergency exit routing, and alternative path comparison.
2. **Hybrid Positioning Engine**:
   - Normalized `Position` telemetry with coordinate validation, staleness rejection, jump-outlier filtering, and an explicit state machine (`OUTDOOR_GNSS`, `OUTDOOR_CORS`, `BUILDING_TRANSITION`, `INDOOR_QR`, `INDOOR_ESTIMATED`, `LOCATION_UNCERTAIN`).
   - Strict integrity: never simulates RTK Fixed or fabricates CORS connectivity.
3. **Indoor QR Checkpoint Positioning**:
   - Camera QR scanning (`BarcodeDetector`) + manual checkpoint validation (`POST /api/checkpoints/validate`) with floor-mismatch detection and instant route recalculation.
4. **Survey of India CORS / GNSS Tooling (`gnss/`)**:
   - Environment-configured NTRIP client (`gnss/ntripClient.js`) with RTCM3 message-type inspection.
   - Offline RINEX 3.0 / Hatanaka inspection & RTKLIB `.pos` evaluation CLI (`gnss/rinex_processor.py`).
5. **Mobile-First Frontend & Preserved Smart Canteen**:
   - Navigation SPA (`frontend/index.html`) with an embedded Leaflet/OpenStreetMap view, Bengaluru place search, live browser GPS, walking routes, and indoor floor plans.
   - Preserved Smart Canteen Live Occupancy & Barcode Scanner dashboard at `/canteen.html` (`POST /scan`, WebSocket broadcasts, `/health`).
6. **Deterministic Campus Assistant (`POST /api/assistant/query`)**:
   - Translates natural-language questions into verified search and navigation tool calls without hallucinating locations or routes.

---

## Project Structure

```text
├── .env.example
├── .gitignore
├── README.md
├── backend/
│   ├── package.json
│   ├── server.js
│   └── src/
│       ├── data/{loadCampuses.js,campuses/}
│       ├── middleware/{corsHeaders,rateLimit}.js
│       ├── repositories/campusRepository.js
│       ├── routes/campusRoutes.js
│       ├── services/{assistantService,corsService,navigationEngine,positioningEngine,qrService,searchService}.js
│       └── utils/{env,geo}.js
├── database/
│   └── schema.sql
├── documentation/
│   ├── API_DOCUMENTATION.md
│   ├── CAMPUS_MAPPING.md
│   ├── CORS_INTEGRATION.md
│   ├── DATABASE_SCHEMA.md
│   ├── DEPLOYMENT_GUIDE.md
│   ├── DEVELOPMENT_ROADMAP.md
│   ├── POSITIONING_ENGINE.md
│   ├── PROJECT_ARCHITECTURE.md
│   ├── PROPOSED_ARCHITECTURE.md
│   └── TESTING_REPORT.md
├── frontend/
│   ├── index.html          # Smart Campus Navigation SPA
│   ├── canteen.html        # Preserved Smart Canteen Live Dashboard
│   ├── app.js / style.css  # Preserved Canteen Dashboard assets
│   ├── css/nav.css
│   └── js/{api,leafletCampusMap,mapRenderer,navApp,positioningClient}.js
├── gnss/
│   ├── ntripClient.js
│   └── rinex_processor.py
└── tests/
    ├── api.test.js
    ├── navigation.test.js
    └── positioning.test.js
```

---

## Quick Start

1. Copy `.env.example` to `backend/.env` and adjust settings. The embedded Bengaluru map uses OpenStreetMap tiles and does not require a Google Maps key. College search and walking routes use public OSM-based services; user-initiated browser location requires HTTPS (or localhost) and location permission.
2. Install dependencies (already installed in `backend/node_modules`):
   ```powershell
   cd backend
   npm install
   ```
3. Start the server:
   ```powershell
   npm start
   ```
4. Open:
   - **Smart Campus Navigation:** `http://localhost:3000/`
   - **Smart Canteen Dashboard:** `http://localhost:3000/canteen.html`
   - **Health Check:** `http://localhost:3000/health`

## Adding a College

Imports outdoor buildings and paths from OpenStreetMap (no rooms or QR points). Run from the project root, then restart the server:

```powershell
node scripts/import_campus.js --name "IIT Tirupati" --radius 800
```

Imported data is unverified. Data © OpenStreetMap contributors (ODbL).

## Running Tests

From the workspace root (or `backend` via `npm test`):
```powershell
node --test tests/navigation.test.js tests/positioning.test.js tests/api.test.js tests/campusData.test.js tests/multiCampus.test.js
```

