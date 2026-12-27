/**
 * Deterministic partial-match & alias search across RNSIT buildings, rooms, gates, and landmarks.
 */
const { DEFAULT_CAMPUS_ID } = require("../data/loadCampuses");

class SearchService {
  constructor(repository) {
    this.repo = repository;
  }

  scoreText(text, query) {
    if (!text) return 0;
    const t = String(text).toLowerCase();
    const q = query.toLowerCase();
    if (t === q) return 100;
    if (t.startsWith(q)) return 80;
    if (t.includes(q)) return 60;
    const tokens = q.split(/\s+/).filter(Boolean);
    if (tokens.length > 1 && tokens.every((tok) => t.includes(tok))) {
      return 50;
    }
    return 0;
  }

  search(rawQuery, { category = null, limit = 20, campusId = DEFAULT_CAMPUS_ID } = {}) {
    const query = String(rawQuery || "").trim();
    const results = [];

    // 1. Buildings
    for (const b of this.repo.getBuildings(campusId)) {
      if (category && b.category !== category) continue;
      let score = query
        ? Math.max(
            this.scoreText(b.building_name, query),
            this.scoreText(b.building_code, query),
            this.scoreText(b.description, query) * 0.6
          )
        : 50;

      if (score > 0) {
        results.push({
          type: "building",
          id: b.building_id,
          buildingId: b.building_id,
          nodeId: b.entrance_location?.node_id || null,
          title: b.building_name,
          subtitle: `${b.building_code} • ${b.number_of_floors} floor(s)`,
          category: b.category,
          verification_status: b.verification_status,
          score,
        });
      }
    }

    // 2. Rooms
    for (const r of this.repo.getAllRooms()) {
      if (this.repo.getBuilding(r.building_id)?.campus_id !== campusId) continue;
      if (category && r.room_type !== category) continue;
      const building = this.repo.getBuilding(r.building_id);
      const floor = this.repo.getFloor(r.floor_id);
      const aliasScore = r.aliases.reduce(
        (max, alias) => Math.max(max, this.scoreText(alias, query)),
        0
      );
      const score = query
        ? Math.max(
            this.scoreText(r.room_number, query),
            this.scoreText(r.room_name, query),
            this.scoreText(r.department, query) * 0.8,
            this.scoreText(r.room_type.replace(/_/g, " "), query) * 0.75,
            aliasScore * 0.9
          )
        : 40;

      if (score > 0) {
        results.push({
          type: "room",
          id: r.room_id,
          roomId: r.room_id,
          buildingId: r.building_id,
          floorId: r.floor_id,
          nodeId: r.location_node_id,
          title: `${r.room_name} (${r.room_number})`,
          subtitle: `${building ? building.building_name : ""} • ${floor ? floor.floor_name : ""}`,
          category: r.room_type,
          department: r.department,
          verification_status: r.verification_status,
          score,
        });
      }
    }

    // 3. Key outdoor nodes (gates, parking)
    for (const n of this.repo.getNodes(campusId)) {
      if (n.node_type !== "campus_gate" && n.node_type !== "parking_area") continue;
      if (category && n.node_type !== category) continue;
      const score = query ? this.scoreText(n.label, query) : 35;
      if (score > 0) {
        results.push({
          type: "landmark",
          id: n.node_id,
          nodeId: n.node_id,
          title: n.label,
          subtitle: n.node_type === "campus_gate" ? "Campus Entrance" : "Parking Area",
          category: n.node_type,
          verification_status: n.verification_status,
          score,
        });
      }
    }

    results.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
    return results.slice(0, limit);
  }
}

module.exports = { SearchService };

