# API Documentation

Base URL (local): `http://localhost:3000`
Optional session correlation header: `X-Session-Id: <id>`

## Campus & Mapping Endpoints
- `GET /api/campus`: Returns all campuses, active RNSIT campus metadata, and entity counts.
- `GET /api/buildings?campusId=`: Lists campus buildings.
- `GET /api/buildings/:id`: Returns building details, ordered `floors`, and `rooms`.
- `GET /api/buildings/:id/floors`: Returns floors for a building.
- `GET /api/floors/:id/rooms`: Returns `floor`, `building`, `rooms`, `nodes`, and `edges` for SVG indoor rendering.
- `GET /api/graph`: Returns campus boundary, buildings, outdoor nodes/edges, and active closures.
- `GET /api/search?q=&category=&limit=`: Ranked partial & alias search across buildings, rooms, gates, and parking.

## Navigation & Closures
- `POST /api/navigation/route`
  - Body: `{ startNodeId?, startCoordinates?: { latitude, longitude }, roomId?, buildingId?, destinationNodeId?, accessibleOnly?, algorithm?: "astar"|"dijkstra", optimizeBy?: "distance"|"time", includeAlternatives?, emergencyMode? }`
  - Returns: `{ ok: true, startNode, snapInfo, route: { destination, building, floor, distance, estimatedTime, instructions, outdoorCoordinates, indoorSegmentsByFloor, qrCheckpointsOnRoute }, alternatives }`
- `GET /api/closures`: Lists route closures.
- `POST /api/closures`: Adds a closure (`{ edge_id, reason, ends_at? }`). Requires `X-Admin-Token` when `ADMIN_API_TOKEN` is set.
- `DELETE /api/closures/:id`: Deactivates a closure.

## Positioning, QR & CORS
- `POST /api/position`: Validates & normalizes a GNSS/sensor reading (`{ latitude, longitude, altitude?, horizontal_accuracy?, source?, timestamp?, fix_status?, correction_status? }`). Rejects invalid coordinates (`400`), stale timestamps (`400`), and anomalous jumps.
- `GET /api/positioning/status`: Returns current session `position`, `cors` status, and valid state constants.
- `GET /api/checkpoints`: Lists QR checkpoints.
- `POST /api/checkpoints/validate`: Body `{ code, expectedFloorId? }`. Confirms QR checkpoint, transitions session state to `INDOOR_QR` (or `OUTDOOR_GNSS` for gate QR), and flags floor mismatches.
- `GET /api/cors/status`: Reports Survey of India NTRIP caster connection status, RTCM frame counts, and external rover bridge status.

## Deterministic Assistant & Preserved Canteen Endpoints
- `POST /api/assistant/query`: Body `{ query, startNodeId? }`. Resolves natural-language questions via deterministic `SearchService` and `NavigationEngine`.
- `GET /api/canteen/status`: Returns `{ occupancy, peakOccupancy, totalScans, lastScan, recentActivity }`.
- `POST /scan`: Preserved barcode scan endpoint (`{ code }`), toggling enter/exit and broadcasting WebSocket `"occupancy"` and `"stats"` events.
- `GET /health`: Returns `{ status: "ok", occupancy, peakOccupancy, totalScans, campusLoaded, corsStatus }`.

