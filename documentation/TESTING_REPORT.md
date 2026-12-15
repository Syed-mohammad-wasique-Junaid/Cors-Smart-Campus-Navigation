# Testing Report

**Test Run Date:** 2026-12-11
**Runtime:** Node.js `v24.12.0`, Python `3.14.0`

## 1. Executed Automated Tests

### Command 1 — Unit & API Integration Test Suite
`node --test tests/navigation.test.js tests/positioning.test.js tests/api.test.js`
*(Note: `tests/api.test.js` requires loopback TCP binding/fetch outside the restricted terminal sandbox.)*

**Observed Result:** **14 / 14 passed, 0 failed, 0 skipped** across 3 suites (`duration_ms: 879.11`).

| Suite | Test Case | Outcome |
| --- | --- | --- |
| `NavigationEngine & SearchService` | Same-floor indoor route to Room 301 (`22 m`) | **Passed** |
| `NavigationEngine & SearchService` | Outdoor-to-indoor multi-floor route from Main Gate to Room 301 + alternatives | **Passed** |
| `NavigationEngine & SearchService` | Accessible routing (`accessibleOnly=true` avoids stairs, uses elevator) | **Passed** |
| `NavigationEngine & SearchService` | A* and Dijkstra distance agreement | **Passed** |
| `NavigationEngine & SearchService` | Temporary route closures & `emergency_only` access control | **Passed** |
| `NavigationEngine & SearchService` | Partial & alias search (`301`, `admissions`, `computer laboratory`) | **Passed** |
| `PositioningEngine, QrService & RTCM3` | Valid GNSS acceptance & invalid/stale rejection | **Passed** |
| `PositioningEngine, QrService & RTCM3` | `GPS Weak` classification & downgrade of unverified `RTK Fixed` claim | **Passed** |
| `PositioningEngine, QrService & RTCM3` | Jump outlier rejection (`LOCATION_UNCERTAIN`) & `BUILDING_TRANSITION` detection | **Passed** |
| `PositioningEngine, QrService & RTCM3` | QR checkpoint validation (`QR-CSE-F2-001`) & floor mismatch warning | **Passed** |
| `PositioningEngine, QrService & RTCM3` | RTCM3 binary frame message type extraction (`1074`) | **Passed** |
| `Backend REST API Integration` | `GET /health` & preserved `POST /scan` enter/exit + input validation | **Passed** |
| `Backend REST API Integration` | `/api/campus`, `/api/search`, `/api/navigation/route`, `/api/checkpoints/validate`, `/api/assistant/query` | **Passed** |
| `Backend REST API Integration` | Static assets (`/`, `/canteen.html`, CSS/JS modules), `/api/graph`, `/api/floors/:id/rooms`, `/api/cors/status`, `/api/position`, `/api/closures` | **Passed** |

### Command 2 — Frontend Syntax & GNSS CLI Checks
- `node --check frontend/js/api.js frontend/js/positioningClient.js frontend/js/mapRenderer.js frontend/js/navApp.js frontend/app.js`: **Exited 0 (no syntax errors)**.
- `python gnss/rinex_processor.py --help`: **Exited 0**.

## 2. Not Yet Executed (External Dependencies Required)
- **Live Survey of India CORS NTRIP & RTK Rover Field Experiment**: Blocked on approved SOI CORS credentials, Bengaluru mountpoint availability, and physical external RTK receiver.
- **On-Campus Browser GPS & Physical QR Camera Walk-Through at RNSIT**: Pending on-site campus testing and surveyed building/room coordinates.

