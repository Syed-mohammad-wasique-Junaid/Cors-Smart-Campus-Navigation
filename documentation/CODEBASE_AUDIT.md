# Codebase Audit

**Audit Date:** 2026-12-11
**Workspace:** `d:\MY PROJECTS\CLAUDE DUMMY`
**Runtime Environment Observed:** Node.js `v24.12.0`, npm `11.6.2`, Python `3.14.0`

## 1. Critical Finding: Repository vs. Target Domain

The repository in `d:\MY PROJECTS\CLAUDE DUMMY` is **not** an existing RNSIT Campus Wayfinder application. It is a **Smart Canteen Dashboard (`barcode-server`)** that tracks real-time canteen occupancy via barcode scans and WebSockets.

- No `README.md`, geospatial data, map library, routing engine, GNSS/CORS pipeline, QR indoor checkpoint system, or database exists in the workspace.
- Because the prompt specifies preserving existing working functionality and avoiding unnecessary rewrites, the existing Express + WebSocket backend and vanilla frontend can be preserved (e.g., as a live **Campus Facility / Canteen Occupancy & Scanner** module) while extending the stack cleanly for **Smart Campus Navigation** — **once the user confirms** whether this repository is indeed the intended starting point (rather than a separate repository for `rnsit-campus-wayfinder.tejas8055.chatgpt.site`).

---

## 2. Repository Structure

```text
d:\MY PROJECTS\CLAUDE DUMMY\
├── backend/
│   ├── .git/               (git repo rooted inside backend/, 1 commit: cbbc6d7)
│   ├── node_modules/       (installed Express, Helmet, ws, transitive deps)
│   ├── package.json
│   ├── package-lock.json
│   └── server.js
└── frontend/
    ├── index.html
    ├── app.js
    └── style.css
```

### Missing Standard Project Files
- Root `README.md`
- Root `.gitignore` (`backend/node_modules/` and `backend/package-lock.json` are currently untracked in `backend/.git`, and `frontend/` is outside the git root)
- `.env` / `.env.example`
- `tests/` or any automated test suite
- `documentation/` (created in this audit)

---

## 3. Technology Stack Inventory

| Layer | Technology / Version | Notes |
| --- | --- | --- |
| Backend Runtime | Node.js (`v24.12.0` local) | CommonJS (`require`) in `backend/server.js` |
| Backend Framework | `express` (`^4.22.1`) | Serves static `../frontend`, `POST /scan`, `GET /health` |
| Security Middleware | `helmet` (`^7.2.0`) | Default headers applied in `backend/server.js` |
| Realtime Transport | `ws` (`^8.18.3`) | Attached to Node `http.createServer(app)` |
| Frontend | Vanilla HTML5 / CSS3 / ES6 JS | No build tool, no bundler, no UI framework |
| Typography | Google Fonts (`Inter`) | Loaded via `<link>` in `frontend/index.html` |
| Database | None | All state stored in Node.js process memory |
| Mapping / GIS | None | No MapLibre, Leaflet, or spatial data present |
| GNSS / CORS | None | No NTRIP, RTCM, or RINEX tooling present |
| Authentication | None | All endpoints are unauthenticated |

---

## 4. How to Run the Existing Application

1. Ensure dependencies are installed in `backend/` (already present in `backend/node_modules/`):
   ```powershell
   cd backend
   npm install
   ```
2. Start the server:
   ```powershell
   npm start
   ```
   (`node server.js`, listens on `process.env.PORT || 3000`).
3. Open `http://localhost:3000/` in a browser.

### Local Verification Results (2026-12-11)
- Started `node backend/server.js` locally:
  - `STDOUT`: `Server running on port 3000`
  - `GET http://127.0.0.1:3000/health` returned `200` with `{"status":"ok","occupancy":0,"peakOccupancy":0,"totalScans":0}`.
  - `GET http://127.0.0.1:3000/` returned `200`.

---

## 5. Identified Technical Issues & Bugs

1. **WebSocket Target Mismatch (`frontend/app.js`):**
   - `frontend/app.js` hardcodes `new WebSocket("wss://barcode-backend-cegj.onrender.com")` (lines 14–16), with local `ws://${window.location.host}` commented out (lines 5–9).
   - Meanwhile, `fetch("/scan", ...)` posts to the **same-origin** server. Running locally sends scans to `localhost:3000` while listening for WebSocket updates from Render.
2. **Helmet CSP vs. Remote WebSocket / Future Map Tiles (`backend/server.js`):**
   - `app.use(helmet())` enforces a default Content Security Policy (`connect-src 'self'`), which blocks browser WebSocket connections to external origins like `wss://barcode-backend-cegj.onrender.com` and will block external map tile/API requests unless explicitly configured.
3. **Stored/Reflected DOM XSS (`frontend/app.js`):**
   - `renderActivity()` interpolates `${scan.code}` directly into `item.innerHTML` (lines 193–213). Any HTML payload sent to `POST /scan` is rendered as HTML in all connected dashboards.
4. **Global `keydown` Scanner Capture (`frontend/app.js`):**
   - `window.addEventListener("keydown", ...)` captures all single-character keypresses globally and triggers `POST /scan` on `Enter`. Adding search bars or form inputs on the same page will conflict unless input elements are excluded.
5. **No Input Validation / Sanitization (`backend/server.js`):**
   - `POST /scan` checks only `if (!code)` — it accepts non-strings (objects, numbers, arrays), empty whitespace, or arbitrarily long strings.
6. **No Persistence (`backend/server.js`):**
   - `occupancy`, `peakOccupancy`, `totalScans`, `inside` (`Set`), `lastScan`, and `recentActivity` are purely in-memory and lost on server restart.
7. **Test-sized Crowd Thresholds (`frontend/app.js`):**
   - `updateCrowdStatus()` marks `occupancy > 3` as `"🔴 Highly Crowded"` and `> 2` as `"🟠 Moderately Crowded"`.
8. **Git Repository Misalignment:**
   - `.git` lives inside `backend/` instead of the workspace root (`d:\MY PROJECTS\CLAUDE DUMMY`), leaving `frontend/` untracked/outside version control and `backend/node_modules` untracked without `.gitignore`.

