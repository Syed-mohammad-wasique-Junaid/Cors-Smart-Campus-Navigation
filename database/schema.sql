-- ============================================================================
-- Smart Campus Navigation using CORS
-- PostgreSQL + PostGIS Relational & Spatial Schema
-- Supports multi-campus deployments; initial seed targets RNSIT Bengaluru.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS postgis;

-- 1. Campuses
CREATE TABLE IF NOT EXISTS campuses (
    campus_id           VARCHAR(64) PRIMARY KEY,
    campus_name         VARCHAR(200) NOT NULL,
    latitude            DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude           DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    boundary            GEOMETRY(Polygon, 4326),
    address             TEXT NOT NULL,
    verification_status VARCHAR(40) NOT NULL DEFAULT 'sample_placeholder'
                        CHECK (verification_status IN ('verified', 'public_reference', 'sample_placeholder', 'unverified')),
    source_info         TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Buildings
CREATE TABLE IF NOT EXISTS buildings (
    building_id         VARCHAR(64) PRIMARY KEY,
    campus_id           VARCHAR(64) NOT NULL REFERENCES campuses(campus_id) ON DELETE CASCADE,
    building_name       VARCHAR(200) NOT NULL,
    building_code       VARCHAR(32) NOT NULL,
    category            VARCHAR(64) NOT NULL DEFAULT 'academic',
    latitude            DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude           DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    entrance_location   GEOMETRY(Point, 4326),
    number_of_floors    INTEGER NOT NULL CHECK (number_of_floors >= 1),
    verification_status VARCHAR(40) NOT NULL DEFAULT 'sample_placeholder'
                        CHECK (verification_status IN ('verified', 'public_reference', 'sample_placeholder', 'unverified')),
    source_info         TEXT,
    UNIQUE (campus_id, building_code)
);

-- 3. Floors
CREATE TABLE IF NOT EXISTS floors (
    floor_id             VARCHAR(64) PRIMARY KEY,
    building_id          VARCHAR(64) NOT NULL REFERENCES buildings(building_id) ON DELETE CASCADE,
    floor_number         INTEGER NOT NULL,
    floor_name           VARCHAR(100) NOT NULL,
    floor_plan_reference TEXT,
    verification_status  VARCHAR(40) NOT NULL DEFAULT 'sample_placeholder'
                         CHECK (verification_status IN ('verified', 'public_reference', 'sample_placeholder', 'unverified')),
    UNIQUE (building_id, floor_number)
);

-- 4. Navigation Nodes (outdoor + indoor graph vertices)
CREATE TABLE IF NOT EXISTS navigation_nodes (
    node_id             VARCHAR(64) PRIMARY KEY,
    campus_id           VARCHAR(64) NOT NULL REFERENCES campuses(campus_id) ON DELETE CASCADE,
    node_type           VARCHAR(40) NOT NULL CHECK (node_type IN (
                            'campus_gate',
                            'outdoor_junction',
                            'building_entrance',
                            'corridor_junction',
                            'staircase',
                            'elevator',
                            'ramp',
                            'room_entrance',
                            'qr_checkpoint',
                            'parking_area',
                            'emergency_exit'
                        )),
    building_id         VARCHAR(64) REFERENCES buildings(building_id) ON DELETE SET NULL,
    floor_id            VARCHAR(64) REFERENCES floors(floor_id) ON DELETE SET NULL,
    latitude            DOUBLE PRECISION CHECK (latitude IS NULL OR (latitude BETWEEN -90 AND 90)),
    longitude           DOUBLE PRECISION CHECK (longitude IS NULL OR (longitude BETWEEN -180 AND 180)),
    geom                GEOMETRY(Point, 4326),
    indoor_x            DOUBLE PRECISION,
    indoor_y            DOUBLE PRECISION,
    label               VARCHAR(200) NOT NULL,
    verification_status VARCHAR(40) NOT NULL DEFAULT 'sample_placeholder'
                        CHECK (verification_status IN ('verified', 'public_reference', 'sample_placeholder', 'unverified'))
);

-- 5. Rooms
CREATE TABLE IF NOT EXISTS rooms (
    room_id             VARCHAR(64) PRIMARY KEY,
    floor_id            VARCHAR(64) NOT NULL REFERENCES floors(floor_id) ON DELETE CASCADE,
    building_id         VARCHAR(64) NOT NULL REFERENCES buildings(building_id) ON DELETE CASCADE,
    room_number         VARCHAR(64) NOT NULL,
    room_name           VARCHAR(200) NOT NULL,
    room_type           VARCHAR(64) NOT NULL CHECK (room_type IN (
                            'classroom',
                            'computer_lab',
                            'administrative_office',
                            'faculty_office',
                            'library',
                            'seminar_hall',
                            'cafeteria',
                            'parking',
                            'restroom',
                            'facility'
                        )),
    department          VARCHAR(120),
    aliases             TEXT[] NOT NULL DEFAULT '{}',
    location_node_id    VARCHAR(64) NOT NULL REFERENCES navigation_nodes(node_id) ON DELETE RESTRICT,
    verification_status VARCHAR(40) NOT NULL DEFAULT 'sample_placeholder'
                        CHECK (verification_status IN ('verified', 'public_reference', 'sample_placeholder', 'unverified'))
);

-- 6. Navigation Edges (weighted graph connections)
CREATE TABLE IF NOT EXISTS navigation_edges (
    edge_id               VARCHAR(64) PRIMARY KEY,
    campus_id             VARCHAR(64) NOT NULL REFERENCES campuses(campus_id) ON DELETE CASCADE,
    source_node_id        VARCHAR(64) NOT NULL REFERENCES navigation_nodes(node_id) ON DELETE CASCADE,
    destination_node_id   VARCHAR(64) NOT NULL REFERENCES navigation_nodes(node_id) ON DELETE CASCADE,
    distance              DOUBLE PRECISION NOT NULL CHECK (distance >= 0),
    movement_type         VARCHAR(32) NOT NULL CHECK (movement_type IN (
                              'walking',
                              'corridor',
                              'staircase',
                              'elevator',
                              'ramp',
                              'outdoor_pathway'
                          )),
    accessibility_status  VARCHAR(32) NOT NULL DEFAULT 'accessible'
                          CHECK (accessibility_status IN ('accessible', 'stairs_only', 'limited', 'unknown')),
    restricted_status     VARCHAR(32) NOT NULL DEFAULT 'public'
                          CHECK (restricted_status IN ('public', 'staff_only', 'emergency_only', 'closed')),
    estimated_travel_time DOUBLE PRECISION NOT NULL CHECK (estimated_travel_time >= 0),
    bidirectional         BOOLEAN NOT NULL DEFAULT TRUE,
    verification_status   VARCHAR(40) NOT NULL DEFAULT 'sample_placeholder',
    CHECK (source_node_id <> destination_node_id)
);

-- 7. QR Checkpoints
CREATE TABLE IF NOT EXISTS qr_checkpoints (
    checkpoint_id       VARCHAR(64) PRIMARY KEY,
    campus_id           VARCHAR(64) NOT NULL REFERENCES campuses(campus_id) ON DELETE CASCADE,
    building_id         VARCHAR(64) REFERENCES buildings(building_id) ON DELETE CASCADE,
    floor_id            VARCHAR(64) REFERENCES floors(floor_id) ON DELETE CASCADE,
    node_id             VARCHAR(64) NOT NULL REFERENCES navigation_nodes(node_id) ON DELETE CASCADE,
    label               VARCHAR(200) NOT NULL,
    description         TEXT,
    active              BOOLEAN NOT NULL DEFAULT TRUE,
    verification_status VARCHAR(40) NOT NULL DEFAULT 'sample_placeholder'
);

-- 8. Temporary Route Closures
CREATE TABLE IF NOT EXISTS route_closures (
    closure_id          VARCHAR(64) PRIMARY KEY,
    edge_id             VARCHAR(64) NOT NULL REFERENCES navigation_edges(edge_id) ON DELETE CASCADE,
    reason              TEXT NOT NULL,
    active              BOOLEAN NOT NULL DEFAULT TRUE,
    starts_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ends_at             TIMESTAMPTZ
);

-- 9. Position Audit Log (optional telemetry storage)
CREATE TABLE IF NOT EXISTS position_reports (
    report_id           BIGSERIAL PRIMARY KEY,
    session_id          VARCHAR(128) NOT NULL,
    latitude            DOUBLE PRECISION,
    longitude           DOUBLE PRECISION,
    altitude            DOUBLE PRECISION,
    source              VARCHAR(40) NOT NULL,
    horizontal_accuracy DOUBLE PRECISION,
    fix_status          VARCHAR(40) NOT NULL,
    confidence          DOUBLE PRECISION NOT NULL CHECK (confidence BETWEEN 0 AND 1),
    correction_status   VARCHAR(40) NOT NULL,
    state               VARCHAR(40) NOT NULL,
    recorded_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_buildings_campus ON buildings(campus_id);
CREATE INDEX IF NOT EXISTS idx_buildings_entrance_gist ON buildings USING GIST(entrance_location);
CREATE INDEX IF NOT EXISTS idx_floors_building ON floors(building_id);
CREATE INDEX IF NOT EXISTS idx_rooms_floor ON rooms(floor_id);
CREATE INDEX IF NOT EXISTS idx_rooms_building ON rooms(building_id);
CREATE INDEX IF NOT EXISTS idx_nodes_campus ON navigation_nodes(campus_id);
CREATE INDEX IF NOT EXISTS idx_nodes_building_floor ON navigation_nodes(building_id, floor_id);
CREATE INDEX IF NOT EXISTS idx_nodes_geom_gist ON navigation_nodes USING GIST(geom);
CREATE INDEX IF NOT EXISTS idx_edges_source ON navigation_edges(source_node_id);
CREATE INDEX IF NOT EXISTS idx_edges_dest ON navigation_edges(destination_node_id);
CREATE INDEX IF NOT EXISTS idx_qr_node ON qr_checkpoints(node_id);
CREATE INDEX IF NOT EXISTS idx_closures_edge_active ON route_closures(edge_id, active);
CREATE INDEX IF NOT EXISTS idx_pos_session_time ON position_reports(session_id, recorded_at DESC);

