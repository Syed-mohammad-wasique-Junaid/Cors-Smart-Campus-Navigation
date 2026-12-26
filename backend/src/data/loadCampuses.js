const fs = require("fs");
const path = require("path");

const CAMPUS_DIR = path.join(__dirname, "campuses");
const DEFAULT_CAMPUS_ID = "rnsit-bengaluru";

// Each collection and the field that must be unique across all colleges.
const COLLECTIONS = {
  campuses: "campus_id",
  buildings: "building_id",
  floors: "floor_id",
  navigation_nodes: "node_id",
  rooms: "room_id",
  navigation_edges: "edge_id",
  qr_checkpoints: "checkpoint_id",
  route_closures: "closure_id",
};

/** Merges every college file in `dir` into one dataset. */
function loadCampuses(dir = CAMPUS_DIR) {
  const merged = {};
  const seen = {};
  for (const name of Object.keys(COLLECTIONS)) {
    merged[name] = [];
    seen[name] = new Set();
  }

  const files = fs.readdirSync(dir).filter((f) => /\.(js|json)$/.test(f)).sort();
  for (const file of files) {
    const data = require(path.resolve(dir, file));
    for (const [name, idField] of Object.entries(COLLECTIONS)) {
      for (const item of data[name] || []) {
        const id = String(item[idField]).toUpperCase();
        if (seen[name].has(id)) {
          throw new Error(`Duplicate ${idField} "${item[idField]}" in campus file ${file}`);
        }
        seen[name].add(id);
        merged[name].push(item);
      }
    }
  }
  return merged;
}

module.exports = { loadCampuses, DEFAULT_CAMPUS_ID };
