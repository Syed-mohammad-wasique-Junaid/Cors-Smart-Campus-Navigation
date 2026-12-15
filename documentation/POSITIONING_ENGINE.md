# Hybrid Positioning Engine

Implemented in [`backend/src/services/positioningEngine.js`](../backend/src/services/positioningEngine.js) and [`backend/src/services/qrService.js`](../backend/src/services/qrService.js).

## 1. Normalized `Position` Schema
Every session maintains:
- `latitude`, `longitude`, `altitude`
- `timestamp` (ISO-8601)
- `source` (`smartphone_gnss`, `external_gnss`, `cors_gnss`, `qr_checkpoint`, `sensor_fusion`, `manual_checkpoint`)
- `horizontal_accuracy` (meters)
- `fix_status` (`GPS Available`, `GPS Weak`, `CORS Connected`, `RTK Float`, `RTK Fixed`, `Indoor Position`, `Location Uncertain`)
- `confidence` (`0.0` – `1.0`)
- `correction_status` (`none`, `verified_rtcm`, `unverified_fallback_gnss`, `qr_verified`)
- `state` (state machine enum)
- `building_id`, `floor_id`, `node_id`, `nearby_entrance`, `warnings`

## 2. Explicit State Machine
- `LOCATION_UNCERTAIN`: Initial state, degraded GNSS (`horizontal_accuracy > 50m`), or anomalous jump detected.
- `OUTDOOR_GNSS`: Valid smartphone/external GNSS (`<= 50m` accuracy). Accuracy `> 20m` reports `GPS Weak`.
- `OUTDOOR_CORS`: Only entered when `CorsService.isVerifiedRoverFixAllowed()` is `true` and source is `cors_gnss`/`external_gnss`.
- `BUILDING_TRANSITION`: Triggered when a valid outdoor GNSS fix falls within `12 m` of a mapped `building_entrance` or `ramp`. Prompts the user to scan a QR checkpoint upon entering rather than guessing the indoor floor.
- `INDOOR_QR`: Triggered by validating an active `qr_checkpoints` identifier (`POST /api/checkpoints/validate`). Sets `confidence = 0.98`, `horizontal_accuracy = 1.0`, and binds exact `building_id`, `floor_id`, and `node_id`.
- `INDOOR_ESTIMATED`: Reserved for future calibrated sensor/BLE fusion.

## 3. Validation Rules
1. Rejects non-finite or out-of-range WGS84 coordinates (`lat` outside `[-90, 90]`, `lon` outside `[-180, 180]`).
2. Rejects stale fixes older than `60 seconds`.
3. Rejects outlier teleportation jumps (`speed > 15 m/s` and `distance > 35 m`) and flags `LOCATION_UNCERTAIN`.
4. Downgrades unverified `RTK Fixed` / `CORS Connected` claims to standard GNSS with an explicit warning.

