# Survey of India CORS Integration

Official Portal: https://cors.surveyofindia.gov.in

## 1. Technical Reality & Guardrails
- Ordinary smartphones **cannot** automatically obtain centimetre-level RTK solutions solely by opening an NTRIP stream; RTK requires carrier-phase GNSS observations, an active RTCM correction stream, satellite visibility, and an RTK solver (e.g., an external dual-frequency GNSS rover or raw GNSS + RTKLIB pipeline).
- This system **never** simulates `RTK Fixed` or `CORS Connected`. `PositioningEngine` only permits `OUTDOOR_CORS` / `RTK Fixed` when `CorsService.isVerifiedRoverFixAllowed()` confirms both an active NTRIP RTCM stream (`rtcmFramesReceived > 0`) and a connected external GNSS rover bridge.

## 2. Live NTRIP Client (`gnss/ntripClient.js`)
Configured exclusively via `.env`:
- `SOI_CORS_ENABLED=true`
- `SOI_CORS_HOST` / `SOI_CORS_PORT` (regional SOI caster, e.g., port `2101`)
- `SOI_CORS_MOUNTPOINT`
- `SOI_CORS_USER` / `SOI_CORS_PASSWORD`
- `SOI_CORS_RTCM_VERSION=3.2`

Implemented behavior:
- Sends NTRIP HTTP/1.0 Basic Auth `GET /<mountpoint>` request.
- Verifies `ICY 200 OK` / `200 OK` response (detecting `401` auth failures or `SOURCETABLE` invalid mountpoints).
- Parses RTCM v3 frames (`0xD3` preamble + 10-bit length) and records observed 12-bit RTCM message types (e.g., `1005`, `1074`/`1077`, `1084`/`1087`, `1124`/`1127`).
- Reports live status at `GET /api/cors/status`.

## 3. Offline RINEX 3.0 / Hatanaka Processing Workflow (`gnss/rinex_processor.py`)
When live rover hardware or NTRIP credentials are unavailable, teams can run offline post-processing validation using authorized Survey of India RINEX archives:

1. Download authorized RINEX 3.0 / Hatanaka (`.crx`) observation + navigation files from `https://cors.surveyofindia.gov.in` into `gnss/data/raw/` (gitignored).
2. Inspect RINEX headers, interval, marker, and observation types:
   ```powershell
   python gnss/rinex_processor.py --rinex gnss/data/raw/<station>.rnx
   ```
3. Decompress Hatanaka `.crx` files (requires `CRX2RNX` on `PATH`):
   ```powershell
   python gnss/rinex_processor.py --rinex gnss/data/raw/<station>.crx --decompress
   ```
4. Solve rover vs CORS base using RTKLIB (`rnx2rtkp`) to produce a `.pos` file, then compute Fix/Float/Single epoch counts and horizontal/vertical RMSE against a reference coordinate:
   ```powershell
   python gnss/rinex_processor.py --pos gnss/data/processed/solution.pos --ref 12.901100 77.518100 900.0
   ```

## 4. Field Experiment Status
- **Live SOI NTRIP & Rover Field Test:** **Not yet executed** (requires approved Survey of India CORS credentials, local Bengaluru mountpoint verification, and external RTK rover hardware).
- **RTCM3 Parser & Fallback Verification:** Verified via automated unit tests (`tests/positioning.test.js` and `tests/api.test.js`).

