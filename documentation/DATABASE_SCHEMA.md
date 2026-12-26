# Database Schema

The full relational and spatial DDL is defined in [`database/schema.sql`](../database/schema.sql) targeting **PostgreSQL + PostGIS**.

## Tables Overview

| Table | Primary Key | Spatial / Key Columns | Purpose |
| --- | --- | --- | --- |
| `campuses` | `campus_id` | `boundary GEOMETRY(Polygon, 4326)` | Multi-campus metadata & verification status |
| `buildings` | `building_id` | `entrance_location GEOMETRY(Point, 4326)` | Campus buildings, codes, floor counts |
| `floors` | `floor_id` | `UNIQUE(building_id, floor_number)` | Per-building floors & floorplan references |
| `navigation_nodes` | `node_id` | `geom GEOMETRY(Point, 4326)`, `indoor_x`, `indoor_y` | Outdoor & indoor graph vertices (`campus_gate`, `building_entrance`, `staircase`, `elevator`, `ramp`, `qr_checkpoint`, `room_entrance`, etc.) |
| `rooms` | `room_id` | `aliases TEXT[]`, `location_node_id` | Classrooms, labs, offices, libraries, cafeterias |
| `navigation_edges` | `edge_id` | `distance`, `estimated_travel_time`, `accessibility_status`, `restricted_status` | Weighted directed/bidirectional graph edges |
| `qr_checkpoints` | `checkpoint_id` | `building_id`, `floor_id`, `node_id`, `active` | Verified indoor/gate QR positioning anchors |
| `route_closures` | `closure_id` | `edge_id`, `active`, `starts_at`, `ends_at` | Temporary path closures |
| `position_reports` | `report_id` | `session_id`, `source`, `fix_status`, `state` | Optional position telemetry log |

## Local Development Adapter
When `DATABASE_URL` is unset, `CampusRepository` loads [`backend/src/data/campuses/rnsit-bengaluru.js`](../backend/src/data/campuses/rnsit-bengaluru.js) with identical entity fields and verification flags (`public_reference` vs `sample_placeholder`).

