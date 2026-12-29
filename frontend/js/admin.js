const campus = localStorage.getItem("scn_campus_id") || "rnsit-bengaluru";
const status = document.getElementById("status");
const map = L.map("map");
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap contributors" }).addTo(map);
const layer = L.layerGroup().addTo(map);
let graph;

async function call(path, method, body) {
  const res = await fetch(path, {
    method,
    headers: { "Content-Type": "application/json", "X-Admin-Token": document.getElementById("token").value },
    body: body && JSON.stringify(body),
  });
  if (res.status === 401) throw new Error("Wrong token, or ADMIN_API_TOKEN is not set on the server.");
  if (!res.ok) throw new Error(`Request failed (${res.status}).`);
}

async function draw() {
  const { closures } = await (await fetch("/api/closures")).json();
  const closed = new Map();
  for (const c of closures) {
    if (!c.active) continue;
    if (!closed.has(c.edge_id)) closed.set(c.edge_id, []);
    closed.get(c.edge_id).push(c.closure_id);
  }
  const points = new Map(graph.outdoorNodes.map((n) => [n.node_id, [n.latitude, n.longitude]]));
  layer.clearLayers();
  for (const e of graph.outdoorEdges) {
    const line = [points.get(e.source_node_id), points.get(e.destination_node_id)];
    if (!line[0] || !line[1]) continue;
    const ids = closed.get(e.edge_id);
    L.polyline(line, { color: ids ? "#dc2626" : "#64748b", weight: ids ? 8 : 5 }).addTo(layer).on("click", async () => {
      if (!confirm(ids ? "Reopen this path?" : "Close this path?")) return;
      try {
        if (ids) for (const id of ids) await call(`/api/closures/${encodeURIComponent(id)}`, "DELETE");
        else await call("/api/closures", "POST", { edge_id: e.edge_id, reason: "Closed by admin" });
        status.textContent = ids ? "Path reopened." : "Path closed.";
        await draw();
      } catch (error) {
        status.textContent = error.message;
      }
    });
  }
}

fetch(`/api/graph?campusId=${encodeURIComponent(campus)}`)
  .then((r) => r.json())
  .then((data) => {
    graph = data;
    map.setView([data.campus.latitude, data.campus.longitude], 17);
    return draw();
  })
  .catch(() => { status.textContent = "Could not load the campus."; });
