/**
 * Parses and validates QR checkpoint identifiers against verified/seeded campus anchors.
 */
class QrService {
  constructor(repository, positioningEngine) {
    this.repo = repository;
    this.positioningEngine = positioningEngine;
  }

  /**
   * Normalizes raw QR string (plain ID, JSON payload, or URL with ?checkpoint=).
   */
  extractCheckpointId(rawInput) {
    if (!rawInput || typeof rawInput !== "string") return null;
    const trimmed = rawInput.trim();
    if (!trimmed) return null;

    if (trimmed.startsWith("{")) {
      try {
        const parsed = JSON.parse(trimmed);
        return parsed.checkpointId || parsed.checkpoint_id || parsed.id || null;
      } catch {
        return null;
      }
    }

    if (trimmed.includes("://") || trimmed.includes("checkpoint=")) {
      try {
        const url = new URL(trimmed, "http://localhost");
        const param = url.searchParams.get("checkpoint") || url.searchParams.get("id");
        if (param) return param.trim();
      } catch {
        // Fallback to raw trimmed string
      }
    }

    return trimmed;
  }

  validateAndApply({ rawCode, sessionId = "default", expectedFloorId = null }) {
    const checkpointId = this.extractCheckpointId(rawCode);
    if (!checkpointId) {
      return {
        ok: false,
        code: 400,
        error: "Invalid or empty QR checkpoint payload.",
      };
    }

    const checkpoint = this.repo.getCheckpoint(checkpointId);
    if (!checkpoint) {
      return {
        ok: false,
        code: 404,
        error: `Unknown QR checkpoint: ${checkpointId}`,
      };
    }

    if (!checkpoint.active) {
      return {
        ok: false,
        code: 409,
        error: `QR checkpoint ${checkpoint.checkpoint_id} is currently inactive.`,
      };
    }

    const position = this.positioningEngine.applyQrCheckpoint(
      sessionId,
      checkpoint,
      expectedFloorId
    );

    const building = checkpoint.building_id
      ? this.repo.getBuilding(checkpoint.building_id)
      : null;
    const floor = checkpoint.floor_id
      ? this.repo.getFloor(checkpoint.floor_id)
      : null;
    const node = this.repo.getNode(checkpoint.node_id);

    return {
      ok: true,
      checkpoint: {
        checkpoint_id: checkpoint.checkpoint_id,
        label: checkpoint.label,
        description: checkpoint.description,
        building_id: checkpoint.building_id,
        building_name: building ? building.building_name : null,
        floor_id: checkpoint.floor_id,
        floor_name: floor ? floor.floor_name : null,
        floor_number: floor ? floor.floor_number : null,
        node_id: checkpoint.node_id,
        node_label: node ? node.label : null,
        verification_status: checkpoint.verification_status,
      },
      position,
    };
  }
}

module.exports = { QrService };

