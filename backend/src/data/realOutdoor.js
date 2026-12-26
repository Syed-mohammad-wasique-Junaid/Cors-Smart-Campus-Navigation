/**
 * Replaces RNSIT's invented outdoor layout with the imported OpenStreetMap one,
 * keeping the sample indoor demo. Does nothing if the import file is absent.
 */
const { haversineMeters } = require("../utils/geo");

const DEMO = "rnsit-bengaluru";
const OSM = "rns-institute-of-technology";

// Demo building -> building name on OpenStreetMap.
const MATCHES = {
  "bldg-admin": "Admin block",
  "bldg-cse": "CSE, ISE & CSDS Department",
  "bldg-library": "Library",
  "bldg-canteen": "Canteen",
};
const NOT_RNSIT = ["Feather Touch Sports Arena", "Spurthi Comfort", "Naughtee Cafe", "Old Canteen(closed)"];
// Assumed main entrance; the team still has to confirm it on campus.
const MAIN_GATE = `${OSM}-n11135575046`;
const SAMPLE_OUTDOOR = ["campus_gate", "outdoor_junction", "parking_area"];

function applyRealOutdoor(data) {
  if (!data.campuses.some((c) => c.campus_id === OSM)) return data;

  const matched = new Map(); // demo building id -> OSM building
  for (const [id, name] of Object.entries(MATCHES)) {
    const found = data.buildings.find((b) => b.campus_id === OSM && b.building_name === name);
    if (found) matched.set(id, found);
  }

  // OSM buildings that duplicate a demo building, or are not part of the college.
  const dropped = new Set([...matched.values()].map((b) => b.building_id));
  for (const b of data.buildings) {
    if (b.campus_id === OSM && NOT_RNSIT.includes(b.building_name)) dropped.add(b.building_id);
  }

  // Where each matched building joins the real path network.
  const pathNode = new Map();
  for (const [id, b] of matched) {
    const link = data.navigation_edges.find((e) => e.source_node_id === b.entrance_location.node_id);
    if (link) pathNode.set(id, link.destination_node_id);
  }

  const sample = new Set(
    data.navigation_nodes
      .filter((n) => n.campus_id === DEMO && n.floor_id === null && SAMPLE_OUTDOOR.includes(n.node_type))
      .map((n) => n.node_id)
  );
  const droppedNodes = new Set(
    data.navigation_nodes.filter((n) => dropped.has(n.building_id)).map((n) => n.node_id)
  );
  const rename = (id) => (id === MAIN_GATE ? "node-main-gate" : id);

  // Move each demo building, with its indoor points, onto the real footprint.
  const shift = new Map();
  for (const b of data.buildings) {
    const real = matched.get(b.building_id);
    if (real) shift.set(b.building_id, { lat: real.latitude - b.latitude, lon: real.longitude - b.longitude });
  }
  const move = (item, buildingId) => {
    const s = shift.get(buildingId);
    if (!s || !Number.isFinite(item.latitude)) return item;
    return { ...item, latitude: item.latitude + s.lat, longitude: item.longitude + s.lon };
  };

  const nodes = data.navigation_nodes
    .filter((n) => !sample.has(n.node_id) && !droppedNodes.has(n.node_id))
    .map((n) => {
      if (n.campus_id !== OSM) return move(n, n.building_id);
      const gate = n.node_type === "campus_gate";
      return {
        ...n,
        campus_id: DEMO,
        node_id: rename(n.node_id),
        node_type: gate && n.node_id !== MAIN_GATE ? "outdoor_junction" : n.node_type,
        label: n.node_id === MAIN_GATE ? "RNSIT Main Gate" : gate ? "Path junction" : n.label,
      };
    });
  const byId = new Map(nodes.map((n) => [n.node_id, n]));

  const edges = [];
  for (const e of data.navigation_edges) {
    if (droppedNodes.has(e.source_node_id) || droppedNodes.has(e.destination_node_id)) continue;
    const fromSample = sample.has(e.source_node_id);
    const toSample = sample.has(e.destination_node_id);
    if (fromSample || toSample) continue;
    edges.push(
      e.campus_id === OSM
        ? { ...e, campus_id: DEMO, source_node_id: rename(e.source_node_id), destination_node_id: rename(e.destination_node_id) }
        : e
    );
  }

  // Join the demo entrances (and ramp) to the real paths.
  const joined = new Set();
  for (const e of data.navigation_edges) {
    if (e.campus_id !== DEMO) continue;
    for (const [a, b] of [[e.source_node_id, e.destination_node_id], [e.destination_node_id, e.source_node_id]]) {
      const entrance = byId.get(b);
      if (!sample.has(a) || !entrance || joined.has(b)) continue;
      const target = byId.get(rename(pathNode.get(entrance.building_id)));
      if (!target) continue;
      const distance = Math.max(1, Math.round(haversineMeters(entrance.latitude, entrance.longitude, target.latitude, target.longitude)));
      joined.add(b);
      edges.push({
        ...e,
        edge_id: `edge-osm-${b}`,
        source_node_id: target.node_id,
        destination_node_id: b,
        distance,
        estimated_travel_time: Math.round(distance / 1.3),
        verification_status: "unverified_osm",
      });
    }
  }

  const buildings = data.buildings
    .filter((b) => !dropped.has(b.building_id))
    .map((b) => {
      if (b.campus_id === OSM) return { ...b, campus_id: DEMO };
      const real = matched.get(b.building_id);
      if (!real) return b;
      const entrance = byId.get(b.entrance_location.node_id);
      return {
        ...b,
        latitude: real.latitude,
        longitude: real.longitude,
        entrance_location: { ...b.entrance_location, latitude: entrance.latitude, longitude: entrance.longitude },
        verification_status: "unverified_osm",
      };
    });

  const osmCampus = data.campuses.find((c) => c.campus_id === OSM);
  return {
    ...data,
    campuses: data.campuses
      .filter((c) => c.campus_id !== OSM)
      .map((c) =>
        c.campus_id === DEMO
          ? { ...c, latitude: osmCampus.latitude, longitude: osmCampus.longitude, verification_status: "unverified_osm" }
          : c
      ),
    buildings,
    navigation_nodes: nodes,
    navigation_edges: edges,
  };
}

module.exports = { applyRealOutdoor };
