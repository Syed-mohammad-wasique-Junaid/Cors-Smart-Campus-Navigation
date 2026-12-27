const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const { CampusRepository } = require("../backend/src/repositories/campusRepository");
// Sample data only, so imported map files cannot change these results.
const DEMO = require("../backend/src/data/campuses/rnsit-bengaluru");
const { CorsService } = require("../backend/src/services/corsService");
const { PositioningEngine, STATES } = require("../backend/src/services/positioningEngine");
const { QrService } = require("../backend/src/services/qrService");
const { extractRtcm3MessageTypes } = require("../gnss/ntripClient");

describe("Hybrid PositioningEngine, QrService & RTCM3 Parser", () => {
  it("accepts valid smartphone GNSS reading and rejects invalid/stale coordinates", () => {
    const repo = new CampusRepository(DEMO);
    const cors = new CorsService({});
    const engine = new PositioningEngine(repo, cors);

    const valid = engine.updatePosition("s1", {
      latitude: 12.90015,
      longitude: 77.51735,
      horizontal_accuracy: 8.5,
      source: "smartphone_gnss",
    });
    assert.equal(valid.accepted, true);
    assert.equal(valid.position.state, STATES.OUTDOOR_GNSS);
    assert.equal(valid.position.fix_status, "GPS Available");

    const invalid = engine.updatePosition("s1", {
      latitude: 199.0,
      longitude: 77.5,
    });
    assert.equal(invalid.accepted, false);

    const stale = engine.updatePosition("s1", {
      latitude: 12.90015,
      longitude: 77.51735,
      timestamp: new Date(Date.now() - 120_000).toISOString(),
    });
    assert.equal(stale.accepted, false);
  });

  it("classifies weak GNSS and rejects spoofed RTK Fixed without verified CORS/rover", () => {
    const repo = new CampusRepository(DEMO);
    const cors = new CorsService({});
    const engine = new PositioningEngine(repo, cors);

    const weak = engine.updatePosition("s2", {
      latitude: 12.90068,
      longitude: 77.51768,
      horizontal_accuracy: 35,
      source: "smartphone_gnss",
    });
    assert.equal(weak.accepted, true);
    assert.equal(weak.position.fix_status, "GPS Weak");

    // Attempt to claim RTK Fixed when CORS is not configured/connected
    const spoofed = engine.updatePosition("s3", {
      latitude: 12.90068,
      longitude: 77.51768,
      horizontal_accuracy: 0.02,
      source: "cors_gnss",
      fix_status: "RTK Fixed",
      correction_status: "verified_rtcm",
    });
    assert.equal(spoofed.accepted, true);
    assert.notEqual(spoofed.position.fix_status, "RTK Fixed");
    assert.equal(spoofed.position.state, STATES.OUTDOOR_GNSS);
  });

  it("detects anomalous position jumps and building entrance transitions", () => {
    const repo = new CampusRepository(DEMO);
    const cors = new CorsService({});
    const engine = new PositioningEngine(repo, cors);

    engine.updatePosition("s4", {
      latitude: 12.90015,
      longitude: 77.51735,
      horizontal_accuracy: 5,
    });

    // Sudden 2 km teleport 1 second later
    const jump = engine.updatePosition("s4", {
      latitude: 12.92015,
      longitude: 77.51735,
      horizontal_accuracy: 5,
    });
    assert.equal(jump.accepted, false);
    assert.equal(jump.position.state, STATES.LOCATION_UNCERTAIN);

    // Near CSE entrance -> BUILDING_TRANSITION
    const nearEnt = engine.updatePosition("s5", {
      latitude: 12.90142,
      longitude: 77.5184,
      horizontal_accuracy: 6,
    });
    assert.equal(nearEnt.accepted, true);
    assert.equal(nearEnt.position.state, STATES.BUILDING_TRANSITION);
    assert.equal(nearEnt.position.floor_id, null, "must not auto-claim indoor floor from GNSS");
  });

  it("validates QR checkpoints and detects floor mismatch", () => {
    const repo = new CampusRepository(DEMO);
    const cors = new CorsService({});
    const engine = new PositioningEngine(repo, cors);
    const qr = new QrService(repo, engine);

    const ok = qr.validateAndApply({
      rawCode: "QR-CSE-F2-001",
      sessionId: "s6",
      expectedFloorId: "floor-cse-0",
    });

    assert.equal(ok.ok, true);
    assert.equal(ok.position.state, STATES.INDOOR_QR);
    assert.equal(ok.position.fix_status, "Indoor Position");
    assert.equal(ok.checkpoint.floor_number, 2);
    assert.ok(
      ok.position.warnings.some((w) => w.includes("Floor mismatch")),
      "should report floor mismatch warning"
    );

    const bad = qr.validateAndApply({ rawCode: "QR-DOES-NOT-EXIST", sessionId: "s6" });
    assert.equal(bad.ok, false);
    assert.equal(bad.code, 404);
  });

  it("parses RTCM3 message types from valid binary frames", () => {
    // Construct a minimal RTCM3 frame for message type 1074 (0x432 -> bytes 0x43, 0x20)
    // Header: 0xD3, len=2 (0x00, 0x02), payload=[0x43, 0x20], crc=[0,0,0]
    const frame = Buffer.from([0xd3, 0x00, 0x02, 0x43, 0x20, 0x00, 0x00, 0x00]);
    const types = extractRtcm3MessageTypes(frame);
    assert.deepEqual(types, [1074]);
  });
});

