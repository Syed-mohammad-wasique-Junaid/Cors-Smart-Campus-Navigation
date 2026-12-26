# Project Architecture

## 1. Architectural Style
Modular monolith built on **Node.js (v24) + Express (`^4.22.1`) + `ws` (`^8.18.3`) + Helmet (`^7.2.0`)** serving a **Vanilla ES-Module mobile-first SPA** (`frontend/`), with an accompanying **Python/Node GNSS toolkit** (`gnss/`) and a **PostgreSQL + PostGIS** schema (`database/schema.sql`).

## 2. Backend Layers (`backend/`)
- **Entry Point (`backend/server.js`)**: Configures Helmet CSP, CORS, JSON body limit (`256kb`), API rate limiting, static asset hosting, WebSocket broadcast server, preserved `/scan` and `/health` endpoints, and mounts `/api`. Exports `createAppServer()` for deterministic integration testing.
- **Data Layer (`backend/src/repositories/campusRepository.js`, `backend/src/data/campuses/rnsit-bengaluru.js`)**: Indexes campuses, buildings, floors, rooms, navigation nodes, edges, QR checkpoints, and active route closures. Mirrors `database/schema.sql`.
- **Services (`backend/src/services/`)**:
  - `navigationEngine.js`: Weighted graph $G=(V,E)$ with admissible A* and Dijkstra, multi-floor traversal, accessible filtering, closures, and alternative routes.
  - `searchService.js`: Alias and partial-match scoring across buildings, rooms, gates, and parking.
  - `positioningEngine.js`: Per-session normalized `Position` state machine, coordinate/staleness/jump validation, and strict CORS/RTK verification.
  - `qrService.js`: Checkpoint payload parser (`QR-...`, URL, JSON) and floor mismatch detector.
  - `corsService.js`: Wraps `gnss/ntripClient.js` and optional external GNSS rover state.
  - `assistantService.js`: Deterministic NLP intent/entity parser calling `SearchService` and `NavigationEngine`.

## 3. Frontend Layers (`frontend/`)
- **Navigation SPA (`frontend/index.html`, `frontend/js/*`)**:
  - `api.js`: REST client with `localStorage` offline campus bundle cache (`scn_campus_cache_v1`) and per-browser `X-Session-Id`.
  - `mapRenderer.js`: MapLibre GL JS outdoor map with automatic interactive HTML5 Canvas fallback when offline/WebGL-blocked, plus an interactive SVG indoor floorplan renderer.
  - `positioningClient.js`: Browser Geolocation adapter and WebSocket listener for live Smart Canteen stats.
  - `navApp.js`: Screen state router across 12 views, camera `BarcodeDetector` QR scanner + manual validator, step-by-step navigation UI, and AI Assistant drawer.
- **Preserved Canteen Dashboard (`frontend/canteen.html`, `frontend/app.js`, `frontend/style.css`)**: Kept intact with relative WS URL, XSS-safe DOM rendering, and input-target keydown guard.

