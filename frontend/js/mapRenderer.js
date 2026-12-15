/**
 * Outdoor MapLibre GL JS renderer with automatic interactive Canvas fallback,
 * plus SVG Indoor Floorplan renderer.
 */

export class OutdoorMapController {
  constructor({ maplibreEl, fallbackCanvas, badgeEl, onBuildingSelect }) {
    this.maplibreEl = maplibreEl;
    this.fallbackCanvas = fallbackCanvas;
    this.badgeEl = badgeEl;
    this.onBuildingSelect = onBuildingSelect;

    this.map = null;
    this.usingFallback = false;
    this.graph = null;
    this.route = null;
    this.userPosition = null;
    this.canvasHitBoxes = [];

    this.fallbackCanvas.addEventListener("click", (e) => this.handleCanvasClick(e));
  }

  setGraph(graph) {
    this.graph = graph;
    this.initOrUpdate();
  }

  setRoute(route) {
    this.route = route;
    this.renderOverlay();
  }

  setUserPosition(pos) {
    this.userPosition = pos;
    this.renderOverlay();
  }

  centerCampus() {
    if (!this.graph?.campus) return;
    if (this.map && !this.usingFallback) {
      this.map.flyTo({
        center: [this.graph.campus.longitude, this.graph.campus.latitude],
        zoom: 17.2,
      });
    } else {
      this.drawFallbackCanvas();
    }
  }

  initOrUpdate() {
    if (!this.graph) return;
    if (this.map || this.usingFallback) {
      this.renderOverlay();
      return;
    }

    const canTryMapLibre =
      typeof window.maplibregl !== "undefined" && navigator.onLine !== false;

    if (!canTryMapLibre) {
      this.activateFallback("Offline Interactive Campus Map");
      return;
    }

    try {
      this.map = new window.maplibregl.Map({
        container: this.maplibreEl,
        center: [this.graph.campus.longitude, this.graph.campus.latitude],
        zoom: 17.2,
        style: {
          version: 8,
          sources: {
            osm: {
              type: "raster",
              tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
              tileSize: 256,
              attribution: "&copy; OpenStreetMap contributors",
            },
          },
          layers: [
            {
              id: "osm-tiles",
              type: "raster",
              source: "osm",
            },
          ],
        },
      });

      this.map.on("load", () => {
        this.badgeEl.textContent = "MapLibre GL • Outdoor Campus";
        this.setupMapLibreLayers();
        this.renderOverlay();
      });

      this.map.on("error", () => {
        if (!this.usingFallback) {
          this.activateFallback("Interactive Campus Map (Local Vector Fallback)");
        }
      });
    } catch {
      this.activateFallback("Interactive Campus Map (Local Vector Fallback)");
    }
  }

  activateFallback(label) {
    this.usingFallback = true;
    if (this.map) {
      try { this.map.remove(); } catch {}
      this.map = null;
    }
    this.maplibreEl.classList.add("hidden");
    this.fallbackCanvas.classList.remove("hidden");
    this.badgeEl.textContent = label;
    this.drawFallbackCanvas();
  }

  setupMapLibreLayers() {
    const emptyFc = { type: "FeatureCollection", features: [] };

    this.map.addSource("campus-boundary", { type: "geojson", data: emptyFc });
    this.map.addSource("outdoor-edges", { type: "geojson", data: emptyFc });
    this.map.addSource("active-route", { type: "geojson", data: emptyFc });
    this.map.addSource("buildings", { type: "geojson", data: emptyFc });
    this.map.addSource("user-point", { type: "geojson", data: emptyFc });

    this.map.addLayer({
      id: "campus-boundary-line",
      type: "line",
      source: "campus-boundary",
      paint: { "line-color": "#6366f1", "line-width": 2, "line-dasharray": [2, 2] },
    });

    this.map.addLayer({
      id: "outdoor-edges-line",
      type: "line",
      source: "outdoor-edges",
      paint: { "line-color": "#94a3b8", "line-width": 3, "line-opacity": 0.7 },
    });

    this.map.addLayer({
      id: "active-route-line",
      type: "line",
      source: "active-route",
      paint: { "line-color": "#22c55e", "line-width": 5 },
    });

    this.map.addLayer({
      id: "buildings-circle",
      type: "circle",
      source: "buildings",
      paint: {
        "circle-radius": 10,
        "circle-color": "#6366f1",
        "circle-stroke-width": 2,
        "circle-stroke-color": "#ffffff",
      },
    });

    this.map.addLayer({
      id: "user-circle",
      type: "circle",
      source: "user-point",
      paint: {
        "circle-radius": 8,
        "circle-color": "#06b6d4",
        "circle-stroke-width": 3,
        "circle-stroke-color": "#ffffff",
      },
    });

    this.map.on("click", "buildings-circle", (e) => {
      const props = e.features?.[0]?.properties;
      if (props?.building_id && this.onBuildingSelect) {
        this.onBuildingSelect(props.building_id);
      }
    });
  }

  renderOverlay() {
    if (!this.graph) return;
    if (this.usingFallback) {
      this.drawFallbackCanvas();
      return;
    }
    if (!this.map || !this.map.isStyleLoaded()) return;

    const nodeMap = new Map(this.graph.outdoorNodes.map((n) => [n.node_id, n]));

    if (this.graph.campus?.boundary) {
      this.map.getSource("campus-boundary")?.setData({
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            geometry: { type: "Polygon", coordinates: [this.graph.campus.boundary] },
          },
        ],
      });
    }

    const edgeFeatures = this.graph.outdoorEdges
      .map((e) => {
        const a = nodeMap.get(e.source_node_id);
        const b = nodeMap.get(e.destination_node_id);
        if (!a || !b) return null;
        return {
          type: "Feature",
          geometry: {
            type: "LineString",
            coordinates: [
              [a.longitude, a.latitude],
              [b.longitude, b.latitude],
            ],
          },
        };
      })
      .filter(Boolean);
    this.map.getSource("outdoor-edges")?.setData({ type: "FeatureCollection", features: edgeFeatures });

    const bldgFeatures = this.graph.buildings.map((b) => ({
      type: "Feature",
      properties: { building_id: b.building_id, name: b.building_name },
      geometry: { type: "Point", coordinates: [b.longitude, b.latitude] },
    }));
    this.map.getSource("buildings")?.setData({ type: "FeatureCollection", features: bldgFeatures });

    const routeFeatures =
      this.route?.outdoorCoordinates?.length >= 2
        ? [
            {
              type: "Feature",
              geometry: { type: "LineString", coordinates: this.route.outdoorCoordinates },
            },
          ]
        : [];
    this.map.getSource("active-route")?.setData({ type: "FeatureCollection", features: routeFeatures });

    const userFeatures =
      this.userPosition?.latitude && this.userPosition?.longitude
        ? [
            {
              type: "Feature",
              geometry: {
                type: "Point",
                coordinates: [this.userPosition.longitude, this.userPosition.latitude],
              },
            },
          ]
        : [];
    this.map.getSource("user-point")?.setData({ type: "FeatureCollection", features: userFeatures });
  }

  drawFallbackCanvas() {
    if (!this.graph) return;
    const canvas = this.fallbackCanvas;
    const rect = canvas.parentElement.getBoundingClientRect();
    const w = Math.max(320, Math.floor(rect.width || 640));
    const h = 430;
    canvas.width = w;
    canvas.height = h;

    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#f2f6f2";
    ctx.fillRect(0, 0, w, h);

    const nodes = this.graph.outdoorNodes;
    const lons = nodes.map((n) => n.longitude).concat(this.graph.buildings.map((b) => b.longitude));
    const lats = nodes.map((n) => n.latitude).concat(this.graph.buildings.map((b) => b.latitude));
    const minLon = Math.min(...lons) - 0.0003;
    const maxLon = Math.max(...lons) + 0.0003;
    const minLat = Math.min(...lats) - 0.0003;
    const maxLat = Math.max(...lats) + 0.0003;

    const project = (lon, lat) => {
      const pad = 42;
      const x = pad + ((lon - minLon) / (maxLon - minLon)) * (w - pad * 2);
      const y = h - pad - ((lat - minLat) / (maxLat - minLat)) * (h - pad * 2);
      return [x, y];
    };

    // Grid
    ctx.strokeStyle = "rgba(37,75,50,0.07)";
    ctx.lineWidth = 1;
    for (let gx = 40; gx < w; gx += 48) {
      ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, h); ctx.stroke();
    }
    for (let gy = 40; gy < h; gy += 48) {
      ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(w, gy); ctx.stroke();
    }

    const nodeMap = new Map(nodes.map((n) => [n.node_id, n]));

    // Outdoor edges
    ctx.strokeStyle = "rgba(112,132,117,0.55)";
    ctx.lineWidth = 3;
    for (const e of this.graph.outdoorEdges) {
      const a = nodeMap.get(e.source_node_id);
      const b = nodeMap.get(e.destination_node_id);
      if (!a || !b) continue;
      const [x1, y1] = project(a.longitude, a.latitude);
      const [x2, y2] = project(b.longitude, b.latitude);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    // Active Route
    if (this.route?.outdoorCoordinates?.length >= 2) {
      ctx.strokeStyle = "#238454";
      ctx.lineWidth = 5;
      ctx.beginPath();
      this.route.outdoorCoordinates.forEach(([lon, lat], idx) => {
        const [x, y] = project(lon, lat);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }

    // Entrances & Gates
    for (const n of nodes) {
      if (n.node_type !== "building_entrance" && n.node_type !== "campus_gate" && n.node_type !== "parking_area") {
        continue;
      }
      const [x, y] = project(n.longitude, n.latitude);
      ctx.fillStyle = n.node_type === "campus_gate" ? "#238454" : "#bd8837";
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fill();
      if (n.node_type === "campus_gate" || n.node_type === "parking_area") {
        ctx.fillStyle = "#4d6254";
        ctx.font = "11px Inter, sans-serif";
        ctx.fillText(n.label, x + 8, y + 4);
      }
    }

    // Buildings
    this.canvasHitBoxes = [];
    for (const b of this.graph.buildings) {
      const [x, y] = project(b.longitude, b.latitude);
      ctx.fillStyle = "rgba(35, 107, 73, 0.13)";
      ctx.strokeStyle = "#4f8c65";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(x - 28, y - 16, 56, 32, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#294333";
      ctx.font = "700 11px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(b.building_code, x, y + 4);
      ctx.textAlign = "left";

      this.canvasHitBoxes.push({ x: x - 28, y: y - 16, w: 56, h: 32, buildingId: b.building_id });
    }

    // User location
    if (this.userPosition?.latitude && this.userPosition?.longitude) {
      const [ux, uy] = project(this.userPosition.longitude, this.userPosition.latitude);
      ctx.fillStyle = "rgba(49, 112, 126, 0.19)";
      ctx.beginPath();
      ctx.arc(ux, uy, 16, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#397b89";
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ux, uy, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  handleCanvasClick(e) {
    const rect = this.fallbackCanvas.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    for (const box of this.canvasHitBoxes) {
      if (cx >= box.x && cx <= box.x + box.w && cy >= box.y && cy <= box.y + box.h) {
        if (this.onBuildingSelect) {
          this.onBuildingSelect(box.buildingId);
        }
        return;
      }
    }
  }
}

export function renderIndoorFloorSvg(container, floorData, activeRoute = null, onNodeClick = null) {
  container.innerHTML = "";
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 100 100");

  // Floor boundary
  const border = document.createElementNS(ns, "rect");
  border.setAttribute("x", "4");
  border.setAttribute("y", "8");
  border.setAttribute("width", "92");
  border.setAttribute("height", "84");
  border.setAttribute("rx", "4");
  border.setAttribute("fill", "#f8fbf8");
  border.setAttribute("stroke", "#cbd8ce");
  border.setAttribute("stroke-width", "0.8");
  svg.appendChild(border);

  const nodeMap = new Map(
    (floorData.nodes || []).map((n) => [n.node_id, n])
  );

  // Floor edges (corridors/ramps)
  for (const edge of floorData.edges || []) {
    const a = nodeMap.get(edge.source_node_id);
    const b = nodeMap.get(edge.destination_node_id);
    if (!a || !b) continue;
    const line = document.createElementNS(ns, "line");
    line.setAttribute("x1", a.indoor_x);
    line.setAttribute("y1", a.indoor_y);
    line.setAttribute("x2", b.indoor_x);
    line.setAttribute("y2", b.indoor_y);
    line.setAttribute("stroke", edge.restricted_status === "emergency_only" ? "#b4443d" : "#aab9ad");
    line.setAttribute("stroke-width", "2.2");
    line.setAttribute("stroke-linecap", "round");
    svg.appendChild(line);
  }

  // Highlight active route on this floor
  const floorSeg = activeRoute?.indoorSegmentsByFloor?.[floorData.floor.floor_id] || [];
  if (floorSeg.length >= 2) {
    const poly = document.createElementNS(ns, "polyline");
    poly.setAttribute(
      "points",
      floorSeg.map((p) => `${p.x},${p.y}`).join(" ")
    );
    poly.setAttribute("fill", "none");
    poly.setAttribute("stroke", "#238454");
    poly.setAttribute("stroke-width", "3");
    poly.setAttribute("stroke-linecap", "round");
    poly.setAttribute("stroke-linejoin", "round");
    svg.appendChild(poly);
  }

  // Nodes
  const colorByType = {
    room_entrance: "#6366f1",
    qr_checkpoint: "#06b6d4",
    staircase: "#f59e0b",
    elevator: "#a855f7",
    ramp: "#22c55e",
    building_entrance: "#10b981",
    emergency_exit: "#ef4444",
    corridor_junction: "#94a3b8",
  };

  for (const n of floorData.nodes || []) {
    if (!Number.isFinite(n.indoor_x) || !Number.isFinite(n.indoor_y)) continue;
    const g = document.createElementNS(ns, "g");
    if (onNodeClick) {
      g.style.cursor = "pointer";
      g.addEventListener("click", () => onNodeClick(n));
    }

    const circle = document.createElementNS(ns, "circle");
    circle.setAttribute("cx", n.indoor_x);
    circle.setAttribute("cy", n.indoor_y);
    circle.setAttribute("r", n.node_type === "corridor_junction" ? "2" : "3.2");
    circle.setAttribute("fill", colorByType[n.node_type] || "#cbd5e1");
    circle.setAttribute("stroke", "#ffffff");
    circle.setAttribute("stroke-width", "0.6");
    g.appendChild(circle);

    if (n.node_type !== "corridor_junction") {
      const text = document.createElementNS(ns, "text");
      text.setAttribute("x", n.indoor_x);
      text.setAttribute("y", n.indoor_y - 5);
      text.setAttribute("text-anchor", "middle");
      text.setAttribute("fill", "#334b3a");
      text.setAttribute("font-size", "3.1");
      text.setAttribute("font-family", "Inter, sans-serif");
      text.textContent = n.label.replace(/\s*\([^)]*\)/g, "").slice(0, 22);
      g.appendChild(text);
    }

    svg.appendChild(g);
  }

  container.appendChild(svg);
}

