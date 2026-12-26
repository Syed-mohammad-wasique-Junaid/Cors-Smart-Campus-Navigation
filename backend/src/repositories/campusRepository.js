const { loadCampuses, DEFAULT_CAMPUS_ID } = require("../data/loadCampuses");

/**
 * Campus data repository.
 * Currently backed by structured in-memory seed data cloned cleanly per instance,
 * designed to mirror `database/schema.sql` (PostgreSQL + PostGIS) for seamless DB swap.
 */
class CampusRepository {
  constructor(seedData = loadCampuses()) {
    this.data = JSON.parse(JSON.stringify(seedData));
    this.rebuildIndexes();
  }

  rebuildIndexes() {
    this.campusById = new Map(this.data.campuses.map((c) => [c.campus_id, c]));
    this.buildingById = new Map(this.data.buildings.map((b) => [b.building_id, b]));
    this.floorById = new Map(this.data.floors.map((f) => [f.floor_id, f]));
    this.roomById = new Map(this.data.rooms.map((r) => [r.room_id, r]));
    this.nodeById = new Map(this.data.navigation_nodes.map((n) => [n.node_id, n]));
    this.edgeById = new Map(this.data.navigation_edges.map((e) => [e.edge_id, e]));
    this.qrById = new Map(
      this.data.qr_checkpoints.map((q) => [q.checkpoint_id.toUpperCase(), q])
    );
  }

  getCampuses() {
    return this.data.campuses;
  }

  getCampus(campusId = DEFAULT_CAMPUS_ID) {
    return this.campusById.get(campusId) || null;
  }

  getBuildings(campusId = null) {
    if (!campusId) return this.data.buildings;
    return this.data.buildings.filter((b) => b.campus_id === campusId);
  }

  getBuilding(buildingId) {
    return this.buildingById.get(buildingId) || null;
  }

  getFloorsByBuilding(buildingId) {
    return this.data.floors
      .filter((f) => f.building_id === buildingId)
      .sort((a, b) => a.floor_number - b.floor_number);
  }

  getFloor(floorId) {
    return this.floorById.get(floorId) || null;
  }

  getRoomsByFloor(floorId) {
    return this.data.rooms.filter((r) => r.floor_id === floorId);
  }

  getRoomsByBuilding(buildingId) {
    return this.data.rooms.filter((r) => r.building_id === buildingId);
  }

  getAllRooms() {
    return this.data.rooms;
  }

  getRoom(roomId) {
    return this.roomById.get(roomId) || null;
  }

  getNodes(campusId = null) {
    if (!campusId) return this.data.navigation_nodes;
    return this.data.navigation_nodes.filter((n) => n.campus_id === campusId);
  }

  getNodesByFloor(floorId) {
    return this.data.navigation_nodes.filter((n) => n.floor_id === floorId);
  }

  getNode(nodeId) {
    return this.nodeById.get(nodeId) || null;
  }

  getEdges(campusId = null) {
    if (!campusId) return this.data.navigation_edges;
    return this.data.navigation_edges.filter((e) => e.campus_id === campusId);
  }

  getEdgesByFloor(floorId) {
    const floorNodeIds = new Set(this.getNodesByFloor(floorId).map((n) => n.node_id));
    return this.data.navigation_edges.filter(
      (e) => floorNodeIds.has(e.source_node_id) && floorNodeIds.has(e.destination_node_id)
    );
  }

  getActiveClosedEdgeIds() {
    const now = Date.now();
    const closed = new Set();
    for (const c of this.data.route_closures) {
      if (!c.active) continue;
      const starts = c.starts_at ? Date.parse(c.starts_at) : 0;
      const ends = c.ends_at ? Date.parse(c.ends_at) : Infinity;
      if (now >= starts && now <= ends) {
        closed.add(c.edge_id);
      }
    }
    return closed;
  }

  getClosures() {
    return this.data.route_closures;
  }

  addClosure({ edge_id, reason, ends_at = null }) {
    if (!this.edgeById.has(edge_id)) {
      return null;
    }
    const closure = {
      closure_id: `closure-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      edge_id,
      reason: String(reason || "Temporary pathway closure"),
      active: true,
      starts_at: new Date().toISOString(),
      ends_at,
    };
    this.data.route_closures.push(closure);
    return closure;
  }

  deactivateClosure(closureId) {
    const found = this.data.route_closures.find((c) => c.closure_id === closureId);
    if (!found) return null;
    found.active = false;
    return found;
  }

  getCheckpoints() {
    return this.data.qr_checkpoints;
  }

  getCheckpoint(checkpointId) {
    if (!checkpointId) return null;
    return this.qrById.get(String(checkpointId).trim().toUpperCase()) || null;
  }
}

module.exports = { CampusRepository };

