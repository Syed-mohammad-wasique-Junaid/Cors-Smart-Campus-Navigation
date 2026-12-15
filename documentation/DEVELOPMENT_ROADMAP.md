# Development Roadmap

This roadmap follows the phased delivery model, keeping the application runnable after every milestone.

## Phase 1 — Discovery & Baseline Stabilization (Current)
- [x] Inspect repository structure, dependencies, and runtime behavior.
- [x] Verify local startup (`GET /health`, `GET /`).
- [x] Produce audit & planning documentation (`CODEBASE_AUDIT.md`, `EXISTING_FEATURES.md`, `FEATURE_GAP_ANALYSIS.md`, `PROPOSED_ARCHITECTURE.md`, `DEVELOPMENT_ROADMAP.md`).
- [ ] **Immediate Stabilization Fixes**:
  - Fix `frontend/app.js` WebSocket URL (use relative host instead of hardcoded Render URL, with configurable fallback).
  - Fix `renderActivity` XSS vulnerability (`textContent` instead of `innerHTML`).
  - Scope `keydown` scanner listener away from text inputs.
  - Add input validation to `POST /scan`, add `.gitignore` and root `README.md`.

## Phase 2 — Campus Data Model & RNSIT Placeholder/Verified Dataset
- Define PostgreSQL + PostGIS SQL schema (`documentation/DATABASE_SCHEMA.md` + `database/schema.sql`).
- Implement repository interface + local JSON/SQLite-backed store for immediate local execution.
- Seed clearly labeled placeholder/verified structure for **RNSIT Campus** (Main Gate, CSE Block, Library, Admin Block, Canteen, Parking, Sample Floors & Rooms) pending verified coordinates/floorplans from the team.

## Phase 3 — Deterministic Core Navigation Engine
- Implement weighted graph $G=(V,E)$ with Dijkstra and admissible A* (haversine outdoor + floor penalty indoor).
- Support multi-floor transitions (stairs, elevators, ramps), building entrances, accessible routes, restricted/closed edges, and alternative routes.
- Expose REST endpoints: `/api/campus`, `/api/buildings`, `/api/buildings/:id/floors`, `/api/floors/:id/rooms`, `/api/search`, `/api/navigation/route`.
- Build unit tests for all routing cases.

## Phase 4 — Hybrid Positioning & Indoor QR Navigation
- Implement normalized `Position` model and explicit positioning state machine (`OUTDOOR_GNSS`, `OUTDOOR_CORS`, `BUILDING_TRANSITION`, `INDOOR_QR`, `INDOOR_ESTIMATED`, `LOCATION_UNCERTAIN`).
- Build QR checkpoint registry, generator helper, and `POST /api/checkpoints/validate`.
- Integrate frontend Geolocation API + camera QR scanner + manual checkpoint fallback + MapLibre outdoor map + SVG indoor floor map + 12 required mobile-first screens.

## Phase 5 — Survey of India CORS / GNSS Integration
- Document registration/mountpoint/station prerequisites (`documentation/CORS_INTEGRATION.md`).
- Build offline RINEX 3.0 / Hatanaka decompression and RTKLIB post-processing workflow (`gnss/`).
- Build env-configured NTRIP client + RTCM message validator (no fabricated RTK Fixed status).
- Run and document comparative accuracy experiment (`Standard GNSS` vs `CORS-corrected` if authorized data/hardware is available).

## Phase 6 — Advanced Features & AI Assistant Foundation
- Temporary route closures API, emergency exit routing, canteen live crowd integration into campus facilities.
- Optional sensor-assisted indoor dead-reckoning / BLE hooks (only if calibrated/verified).
- Deterministic tool-calling AI assistant layer (translates natural language into verified `/api/search` and `/api/navigation/route` calls without hallucinating locations).

## Phase 7 — Verification, Documentation & Deployment
- Complete `TESTING_REPORT.md`, `API_DOCUMENTATION.md`, `DEPLOYMENT_GUIDE.md`, `CAMPUS_MAPPING.md`, `POSITIONING_ENGINE.md`.
- End-to-end verification and deployment packaging.

