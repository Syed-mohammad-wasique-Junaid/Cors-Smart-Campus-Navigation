const { haversineMeters, isValidCoordinate } = require("../utils/geo");

const STATES = {
  OUTDOOR_GNSS: "OUTDOOR_GNSS",
  OUTDOOR_CORS: "OUTDOOR_CORS",
  BUILDING_TRANSITION: "BUILDING_TRANSITION",
  INDOOR_QR: "INDOOR_QR",
  INDOOR_ESTIMATED: "INDOOR_ESTIMATED",
  LOCATION_UNCERTAIN: "LOCATION_UNCERTAIN",
};

const VALID_SOURCES = new Set([
  "smartphone_gnss",
  "external_gnss",
  "cors_gnss",
  "qr_checkpoint",
  "sensor_fusion",
  "manual_checkpoint",
]);

const MAX_STALE_MS = 60_000;
const MAX_WALKING_SPEED_MPS = 15.0; // Outlier jump threshold (~54 km/h)
const BUILDING_TRANSITION_RADIUS_M = 12.0;

/**
 * Hybrid Outdoor/Indoor Positioning Engine.
 * Maintains per-session normalized Position state with strict validation and honest RTK status.
 */
class PositioningEngine {
  constructor(repository, corsService) {
    this.repo = repository;
    this.corsService = corsService;
    this.sessions = new Map();
  }

  getInitialState(sessionId = "default") {
    if (!this.sessions.has(sessionId)) {
      this.sessions.set(sessionId, {
        sessionId,
        latitude: null,
        longitude: null,
        altitude: null,
        timestamp: null,
        source: null,
        horizontal_accuracy: null,
        fix_status: "Location Uncertain",
        confidence: 0,
        correction_status: "none",
        state: STATES.LOCATION_UNCERTAIN,
        building_id: null,
        floor_id: null,
        node_id: null,
        nearby_entrance: null,
        warnings: ["No verified position received yet. Enable GPS outdoors or scan a QR checkpoint indoors."],
      });
    }
    return this.sessions.get(sessionId);
  }

  getStatus(sessionId = "default") {
    const pos = this.getInitialState(sessionId);
    return {
      position: pos,
      cors: this.corsService ? this.corsService.getStatus() : null,
      states: STATES,
    };
  }

  findNearbyBuildingEntrance(latitude, longitude) {
    if (!isValidCoordinate(latitude, longitude)) return null;
    let closest = null;
    let minDist = Infinity;

    for (const node of this.repo.getNodes()) {
      if (node.node_type !== "building_entrance" && node.node_type !== "ramp") continue;
      if (!isValidCoordinate(node.latitude, node.longitude)) continue;
      const dist = haversineMeters(latitude, longitude, node.latitude, node.longitude);
      if (dist < minDist) {
        minDist = dist;
        closest = { node, distanceMeters: Math.round(dist * 10) / 10 };
      }
    }

    if (closest && closest.distanceMeters <= BUILDING_TRANSITION_RADIUS_M) {
      const building = closest.node.building_id
        ? this.repo.getBuilding(closest.node.building_id)
        : null;
      return {
        nodeId: closest.node.node_id,
        label: closest.node.label,
        buildingId: building ? building.building_id : null,
        buildingName: building ? building.building_name : null,
        distanceMeters: closest.distanceMeters,
      };
    }
    return null;
  }

  /**
   * Processes an outdoor or sensor-assisted position update.
   */
  updatePosition(sessionId = "default", rawInput = {}) {
    const prev = this.getInitialState(sessionId);
    const warnings = [];

    const latitude = Number(rawInput.latitude);
    const longitude = Number(rawInput.longitude);
    const altitude =
      rawInput.altitude !== undefined && rawInput.altitude !== null
        ? Number(rawInput.altitude)
        : null;
    const accuracy =
      rawInput.horizontal_accuracy !== undefined && rawInput.horizontal_accuracy !== null
        ? Number(rawInput.horizontal_accuracy)
        : null;

    if (!isValidCoordinate(latitude, longitude)) {
      return {
        accepted: false,
        reason: "Invalid latitude/longitude coordinates.",
        position: prev,
      };
    }

    if (accuracy !== null && (!Number.isFinite(accuracy) || accuracy < 0)) {
      return {
        accepted: false,
        reason: "Invalid horizontal_accuracy value.",
        position: prev,
      };
    }

    const nowMs = Date.now();
    const parsedTs = rawInput.timestamp ? Date.parse(rawInput.timestamp) : nowMs;
    if (!Number.isFinite(parsedTs)) {
      return {
        accepted: false,
        reason: "Invalid timestamp format.",
        position: prev,
      };
    }

    if (nowMs - parsedTs > MAX_STALE_MS) {
      return {
        accepted: false,
        reason: `Stale position rejected (older than ${MAX_STALE_MS / 1000}s).`,
        position: prev,
      };
    }

    const source = VALID_SOURCES.has(rawInput.source)
      ? rawInput.source
      : "smartphone_gnss";

    // Outlier jump detection against previous outdoor GNSS fix
    if (
      prev.timestamp &&
      isValidCoordinate(prev.latitude, prev.longitude) &&
      (prev.state === STATES.OUTDOOR_GNSS || prev.state === STATES.OUTDOOR_CORS)
    ) {
      const dtSeconds = Math.max(0.5, (parsedTs - Date.parse(prev.timestamp)) / 1000);
      const jumpMeters = haversineMeters(
        prev.latitude,
        prev.longitude,
        latitude,
        longitude
      );
      if (jumpMeters / dtSeconds > MAX_WALKING_SPEED_MPS && jumpMeters > 35) {
        const uncertain = {
          ...prev,
          fix_status: "Location Uncertain",
          state: STATES.LOCATION_UNCERTAIN,
          confidence: Math.min(prev.confidence || 0.3, 0.25),
          warnings: [
            `Rejected anomalous position jump (${Math.round(jumpMeters)}m in ${dtSeconds.toFixed(1)}s).`,
          ],
        };
        this.sessions.set(sessionId, uncertain);
        return {
          accepted: false,
          reason: uncertain.warnings[0],
          position: uncertain,
        };
      }
    }

    // Strict verification of CORS / RTK claims
    const requestedFix = rawInput.fix_status || null;
    const requestedCorr = rawInput.correction_status || "none";
    const corsVerified = this.corsService ? this.corsService.isVerifiedRoverFixAllowed() : false;

    let fix_status = "GPS Available";
    let correction_status = "none";
    let state = STATES.OUTDOOR_GNSS;
    let confidence = 0.75;

    if (
      (source === "cors_gnss" || source === "external_gnss") &&
      (requestedFix === "RTK Fixed" ||
        requestedFix === "RTK Float" ||
        requestedFix === "CORS Connected" ||
        requestedCorr === "verified_rtcm")
    ) {
      if (corsVerified) {
        fix_status = requestedFix || "CORS Connected";
        correction_status = "verified_rtcm";
        state = STATES.OUTDOOR_CORS;
        confidence = fix_status === "RTK Fixed" ? 0.99 : 0.92;
      } else {
        warnings.push(
          "CORS/RTK status downgraded: active SOI NTRIP stream and external GNSS rover fix are not both verified."
        );
        fix_status = accuracy !== null && accuracy > 25 ? "GPS Weak" : "GPS Available";
        correction_status = "unverified_fallback_gnss";
        state = STATES.OUTDOOR_GNSS;
      }
    }

    if (state === STATES.OUTDOOR_GNSS) {
      if (accuracy !== null && accuracy > 50) {
        fix_status = "Location Uncertain";
        state = STATES.LOCATION_UNCERTAIN;
        confidence = 0.2;
        warnings.push(`GNSS accuracy is severely degraded (${Math.round(accuracy)}m).`);
      } else if (accuracy !== null && accuracy > 20) {
        fix_status = "GPS Weak";
        confidence = 0.45;
        warnings.push(`Weak GNSS signal (${Math.round(accuracy)}m accuracy); consider moving outdoors or scanning a QR checkpoint.`);
      } else if (accuracy !== null) {
        confidence = Math.max(0.55, Math.min(0.9, 1 - accuracy / 40));
      }
    }

    // Check indoor/outdoor transition near building entrance
    const nearbyEntrance = this.findNearbyBuildingEntrance(latitude, longitude);
    if (nearbyEntrance && state !== STATES.LOCATION_UNCERTAIN) {
      state = STATES.BUILDING_TRANSITION;
      warnings.push(
        `Near ${nearbyEntrance.buildingName} entrance (${nearbyEntrance.distanceMeters}m). Scan an indoor QR checkpoint upon entry to confirm your floor.`
      );
    }

    // Never assume outdoor GNSS knows an indoor floor automatically
    const updated = {
      sessionId,
      latitude,
      longitude,
      altitude: Number.isFinite(altitude) ? altitude : null,
      timestamp: new Date(parsedTs).toISOString(),
      source,
      horizontal_accuracy: accuracy,
      fix_status,
      confidence: Math.round(confidence * 100) / 100,
      correction_status,
      state,
      building_id: null,
      floor_id: null,
      node_id: null,
      nearby_entrance: nearbyEntrance,
      warnings,
    };

    this.sessions.set(sessionId, updated);
    return {
      accepted: true,
      position: updated,
    };
  }

  /**
   * Transitions positioning state using a verified QR checkpoint anchor.
   */
  applyQrCheckpoint(sessionId = "default", checkpoint, expectedFloorId = null) {
    const node = this.repo.getNode(checkpoint.node_id);
    const building = checkpoint.building_id
      ? this.repo.getBuilding(checkpoint.building_id)
      : null;
    const floor = checkpoint.floor_id
      ? this.repo.getFloor(checkpoint.floor_id)
      : null;

    const warnings = [];
    if (expectedFloorId && checkpoint.floor_id !== expectedFloorId) {
      const expectedFloor = this.repo.getFloor(expectedFloorId);
      warnings.push(
        `Floor mismatch detected: expected ${
          expectedFloor ? expectedFloor.floor_name : expectedFloorId
        }, but QR confirms ${floor ? floor.floor_name : "outdoor/other floor"}. Route should be recalculated.`
      );
    }

    const isOutdoorGate = !checkpoint.building_id;
    const updated = {
      sessionId,
      latitude: node ? node.latitude : null,
      longitude: node ? node.longitude : null,
      altitude: null,
      timestamp: new Date().toISOString(),
      source: "qr_checkpoint",
      horizontal_accuracy: 1.0,
      fix_status: isOutdoorGate ? "GPS Available" : "Indoor Position",
      confidence: 0.98,
      correction_status: "qr_verified",
      state: isOutdoorGate ? STATES.OUTDOOR_GNSS : STATES.INDOOR_QR,
      building_id: checkpoint.building_id,
      floor_id: checkpoint.floor_id,
      node_id: checkpoint.node_id,
      checkpoint_id: checkpoint.checkpoint_id,
      building_name: building ? building.building_name : null,
      floor_name: floor ? floor.floor_name : null,
      floor_number: floor ? floor.floor_number : null,
      nearby_entrance: null,
      warnings,
    };

    this.sessions.set(sessionId, updated);
    return updated;
  }
}

module.exports = {
  PositioningEngine,
  STATES,
};

