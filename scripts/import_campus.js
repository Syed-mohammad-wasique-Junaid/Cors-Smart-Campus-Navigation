#!/usr/bin/env node
/**
 * Creates a college data file from OpenStreetMap (outdoor buildings and paths only).
 * Usage: node scripts/import_campus.js --name "IIT Tirupati" [--lat 0 --lon 0] [--radius 600]
 */
const fs = require("fs");
const path = require("path");
const { haversineMeters } = require("../backend/src/utils/geo");

const UA = { "User-Agent": "campus-wayfinder-import/1.0 (student hackathon project)" };
const SKIP_HIGHWAYS = new Set(["motorway", "motorway_link", "trunk", "trunk_link", "construction", "proposed"]);
const SOURCE = "Imported from OpenStreetMap; not surveyed";

const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function buildCampus(osm, { name, lat, lon, radius }) {
  const id = slugify(name);
  const points = new Map();
  for (const el of osm.elements) if (el.type === "node") points.set(el.id, el);
  const ways = osm.elements.filter((el) => el.type === "way" && el.tags);
  const meta = { verification_status: "unverified_osm" };
  const metres = (a, b) => Math.max(1, Math.round(haversineMeters(a.lat, a.lon, b.lat, b.lon)));

  // Path segments between consecutive OSM nodes.
  const links = new Map();
  const segments = [];
  for (const way of ways) {
    const { highway, foot } = way.tags;
    if (!highway || SKIP_HIGHWAYS.has(highway) || foot === "no") continue;
    for (let i = 1; i < way.nodes.length; i += 1) {
      const [a, b] = [way.nodes[i - 1], way.nodes[i]];
      if (!points.has(a) || !points.has(b)) continue;
      segments.push({ a, b, steps: highway === "steps" });
      if (!links.has(a)) links.set(a, []);
      if (!links.has(b)) links.set(b, []);
      links.get(a).push(b);
      links.get(b).push(a);
    }
  }

  // Keep only the largest connected network, so every kept point is reachable.
  let main = new Set();
  const visited = new Set();
  for (const start of links.keys()) {
    if (visited.has(start)) continue;
    const group = new Set([start]);
    const queue = [start];
    visited.add(start);
    while (queue.length) {
      for (const next of links.get(queue.pop())) {
        if (visited.has(next)) continue;
        visited.add(next);
        group.add(next);
        queue.push(next);
      }
    }
    if (group.size > main.size) main = group;
  }
  if (!main.size) throw new Error("No walkable paths found. Try a larger --radius or check the location.");

  const nodeId = (n) => `${id}-n${n}`;
  const node = (nid, type, p, label, buildingId = null) => ({
    node_id: nid, campus_id: id, node_type: type, building_id: buildingId, floor_id: null,
    latitude: p.lat, longitude: p.lon, indoor_x: null, indoor_y: null, label, ...meta,
  });
  const edge = (eid, from, to, distance, steps = false) => ({
    edge_id: eid, campus_id: id, source_node_id: from, destination_node_id: to, distance,
    movement_type: steps ? "staircase" : "outdoor_pathway",
    accessibility_status: steps ? "stairs_only" : "unknown",
    restricted_status: "public", estimated_travel_time: Math.round(distance / 1.3),
    bidirectional: true, ...meta,
  });

  let gates = 0;
  const nodes = [...main].map((n) => {
    const p = points.get(n);
    if (p.tags?.barrier === "gate") {
      gates += 1;
      return node(nodeId(n), "campus_gate", p, p.tags.name || `Gate ${gates}`);
    }
    return node(nodeId(n), "outdoor_junction", p, "Path junction");
  });
  const edges = segments
    .filter((s) => main.has(s.a))
    .map((s, i) => edge(`${id}-e${i}`, nodeId(s.a), nodeId(s.b), metres(points.get(s.a), points.get(s.b)), s.steps));

  const buildings = [];
  for (const way of ways) {
    if (!way.tags.building || !way.tags.name) continue;
    const corners = [...new Set(way.nodes)].map((n) => points.get(n)).filter(Boolean);
    if (!corners.length) continue;
    const centre = {
      lat: corners.reduce((s, p) => s + p.lat, 0) / corners.length,
      lon: corners.reduce((s, p) => s + p.lon, 0) / corners.length,
    };
    let nearest = null;
    for (const n of main) {
      const d = metres(centre, points.get(n));
      if (!nearest || d < nearest.d) nearest = { n, d };
    }
    if (nearest.d > 150) continue;

    const bid = `${id}-b${way.id}`;
    const entrance = `${bid}-entrance`;
    nodes.push(node(entrance, "building_entrance", centre, way.tags.name, bid));
    edges.push(edge(`${bid}-link`, entrance, nodeId(nearest.n), nearest.d));
    buildings.push({
      building_id: bid, campus_id: id, building_name: way.tags.name,
      building_code: way.tags.ref || way.tags.short_name || "OSM", category: "building",
      latitude: centre.lat, longitude: centre.lon,
      entrance_location: { latitude: centre.lat, longitude: centre.lon, node_id: entrance },
      number_of_floors: 0, description: "Outdoor navigation only.", source_info: SOURCE, ...meta,
    });
  }
  if (!buildings.length) throw new Error("No named buildings found near the paths. Try a larger --radius.");

  return {
    campuses: [{
      campus_id: id, campus_name: name, latitude: lat, longitude: lon,
      address: `${name} (within ${radius} m of ${lat.toFixed(4)}, ${lon.toFixed(4)})`,
      source_info: `${SOURCE}. © OpenStreetMap contributors (ODbL).`, ...meta,
    }],
    buildings, floors: [], rooms: [], navigation_nodes: nodes, navigation_edges: edges,
    qr_checkpoints: [], route_closures: [],
  };
}

async function getJson(url, options = {}) {
  const res = await fetch(url, { ...options, headers: { ...UA, ...options.headers } });
  if (!res.ok) throw new Error(`Map service returned ${res.status}. Wait a minute and try again.`);
  return res.json();
}

async function main() {
  const args = {};
  for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, "")] = process.argv[i + 1];
  if (!args.name) throw new Error('Usage: node scripts/import_campus.js --name "College Name" [--lat .. --lon ..] [--radius 600]');

  const radius = Number(args.radius) || 600;
  let lat = Number(args.lat);
  let lon = Number(args.lon);
  if (!args.lat || !args.lon) {
    const found = await getJson(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(args.name)}`);
    if (!found.length) throw new Error("College not found. Pass --lat and --lon instead.");
    lat = Number(found[0].lat);
    lon = Number(found[0].lon);
    console.log(`Found: ${found[0].display_name}`);
  }

  const around = `(around:${radius},${lat},${lon})`;
  const query = `[out:json][timeout:90];(way["highway"]${around};way["building"]["name"]${around};);out body;>;out body qt;`;
  const osm = await getJson("https://overpass-api.de/api/interpreter", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `data=${encodeURIComponent(query)}`,
  });

  const data = buildCampus(osm, { name: args.name, lat, lon, radius });
  const file = path.join(__dirname, "..", "backend", "src", "data", "campuses", `${data.campuses[0].campus_id}.json`);
  fs.writeFileSync(file, `${JSON.stringify(data, null, 1)}\n`);
  console.log(`Saved ${data.buildings.length} buildings and ${data.navigation_edges.length} path segments to ${file}`);
  console.log("Restart the server, then choose the college in the app.");
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}

module.exports = { buildCampus };
