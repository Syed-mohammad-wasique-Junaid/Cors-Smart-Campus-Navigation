# Campus Mapping & Data Integrity (RNSIT Bengaluru)

## 1. Data Provenance & Verification Policy
Every campus entity carries a `verification_status` field:
- `public_reference`: Campus center (`12.9011° N, 77.5181° E`) and official institutional address (`RNS Farms Road, Channasandra, Rajarajeshwari Nagar Post, Bengaluru 560098`).
- `sample_placeholder`: Building footprints, entrance coordinates, floor plans, room positions, navigation nodes/edges, and QR checkpoint anchors currently seeded in [`backend/src/data/campuses/rnsit-bengaluru.js`](../backend/src/data/campuses/rnsit-bengaluru.js).
- `verified`: Reserved for field-surveyed coordinates (total station / RTK-CORS / verified CAD floor plans).

**No fabricated surveyed accuracy is claimed for placeholder data.**

## 2. Currently Seeded Campus Graph

| Building / Landmark | Code | Floors | Sample Key Rooms / Checkpoints |
| --- | --- | --- | --- |
| RNSIT Main Gate & Parking | — | Outdoor | `QR-RNSIT-GATE-001` |
| Administrative Block | `ADMIN` | Ground (`0`), First (`1`) | Admissions Office (`A-001`), Principal's Office (`A-101`), `QR-ADMIN-F0-001` |
| CSE & Computing Block | `CSE` | Ground (`0`), First (`1`), Second (`2`) | Lab 1 (`101`), Seminar Hall (`104`), HOD (`201`), Room `202`, **Room `301`**, AI Lab (`302`), Ramp, Stairs, Elevator, Emergency Exit, `QR-CSE-F0-001`, `QR-CSE-F1-001`, `QR-CSE-F2-001` |
| Central Library Block | `LIB` | Ground (`0`), First (`1`) | Reading Hall (`L-001`), Digital Library (`L-101`), Ramp, `QR-LIB-F0-001` |
| Campus Canteen & Cafeteria | `CANT` | Ground (`0`) | Dining Hall (`C-001`), `QR-CANT-F0-001`, linked to Smart Canteen occupancy |

## 3. Replacing Placeholders with Surveyed Data
1. Measure building entrances and outdoor pathway junctions using an RTK-capable rover connected to Survey of India CORS (or verified campus GIS export).
2. Digitise indoor corridor nodes and room entrances in normalized floor coordinates (`indoor_x`, `indoor_y` in `[0..100]`) or local metric meters.
3. Print and mount physical QR tags matching `checkpoint_id` values at verified anchors and update `verification_status` to `"verified"`.

