# Feature Gap Analysis

This document compares the verified current state of `d:\MY PROJECTS\CLAUDE DUMMY` against the Smart Campus Navigation requirements.

## 1. Summary of Gaps by Subsystem

| Subsystem | Current State | Target State | Gap Severity |
| --- | --- | --- | --- |
| **Domain & Data** | In-memory canteen occupancy counters only | Relational/spatial campus schema (`campuses`, `buildings`, `floors`, `rooms`, `nav_nodes`, `nav_edges`, `qr_checkpoints`) with RNSIT verified/placeholder flags | Critical |
| **Backend API** | `GET /health`, `POST /scan`, WS broadcast | Modular Express API (`/api/campus`, `/api/buildings`, `/api/floors`, `/api/search`, `/api/navigation/route`, `/api/position`, `/api/checkpoints/validate`, `/api/positioning/status`, plus preserved `/scan` & `/health`) | Critical |
| **Navigation Engine** | None | Deterministic weighted graph $G=(V,E)$ supporting Dijkstra / admissible A*, multi-floor transitions, building entrances, accessible routes, alternative routes, and turn-by-turn instructions | Critical |
| **Outdoor Positioning** | None | Normalized `Position` interface, browser/mobile GNSS adapter, validity/staleness/jump filtering, explicit accuracy & confidence tracking | High |
| **Indoor Positioning** | Barcode toggle (`inside` Set) | Camera QR scanning + manual checkpoint fallback, backend checkpoint validation, explicit state machine (`OUTDOOR_GNSS`, `OUTDOOR_CORS`, `BUILDING_TRANSITION`, `INDOOR_QR`, `INDOOR_ESTIMATED`, `LOCATION_UNCERTAIN`) | Critical |
| **CORS / GNSS Integration** | None | Offline RINEX 3.0 / Hatanaka processing workflow (Python/RTKLIB), optional env-configured NTRIP/RTCM receiver bridge, honest accuracy/fix-status reporting | High (depends on SOI CORS access & receiver hardware) |
| **Frontend Application** | Single-screen Smart Canteen Dashboard | Mobile-first responsive navigation UI with 12 required views/screens, interactive MapLibre outdoor map, SVG/Canvas indoor floorplan viewer, QR scanner, and preserved Canteen Crowd module | Critical |
| **Persistence & Caching** | None (in-memory) | PostgreSQL + PostGIS (or SQLite/JSON spatial store for local zero-infra dev, schema-compatible with PostGIS) + frontend cached campus graph for offline resilience | High |
| **Security & Reliability** | Basic `helmet()` | Input validation (`zod`/schema), rate limiting, XSS-safe DOM rendering, configurable CSP, environment-based secrets | High |
| **Testing & Docs** | None | Automated backend/routing/positioning/API tests (`node --test` or Vitest/Jest), frontend tests, CORS experiment report | High |

## 2. Preserved Reusable Assets

Rather than deleting the existing codebase, the following pieces can be preserved and integrated:
1. **Express + `ws` + Helmet Server (`backend/server.js`)**: Already configured to serve static frontend assets, REST JSON endpoints, and WebSockets on a single port (`process.env.PORT || 3000`).
2. **Canteen Occupancy & Barcode Scanner Module (`/scan`, `/health`, WS broadcasts)**: Can remain operational as a live **Smart Canteen Occupancy** feed inside the campus awareness / facilities view (fixing the WS URL and XSS bug first).
3. **Theme System & Responsive Glassmorphism CSS (`frontend/style.css`)**: Existing CSS variables and mobile breakpoints can inform or coexist with the navigation UI theme.

