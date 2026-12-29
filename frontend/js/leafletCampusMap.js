let CENTER = [12.9716, 77.5946];
let AREA = { south: 12.72, west: 77.36, north: 13.20, east: 77.86 };
const PHOTON = "https://photon.komoot.io/api/";
const VALHALLA = "https://valhalla1.openstreetmap.de/route";

export class LeafletCampusMap {
  constructor({ mapEl, badgeEl, titleEl, subtitleEl, routeTitleEl, routeSummaryEl, stepsEl, resultsEl }) {
    Object.assign(this, { mapEl, badgeEl, titleEl, subtitleEl, routeTitleEl, routeSummaryEl, stepsEl, resultsEl });
    this.selectedPlace = null;
    this.position = null;
    this.watchId = null;
    this.routeCoords = [];
    this.lastReroute = 0;
    this.routeLayer = null;
    this.positionMarker = null;
    this.accuracyLayer = null;
    this.destinationMarker = null;
    this.searchAbort = null;
  }

  initialize() {
    if (!window.L) throw new Error("Map library did not load. Check your internet connection and reload.");
    this.map = L.map(this.mapEl, { zoomControl: true, preferCanvas: true }).setView(CENTER, 12);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>',
    }).addTo(this.map);
    this.badgeEl.textContent = "Live map";
    document.getElementById("btn-map-center").disabled = false;
    this.bindSearch();
    setTimeout(() => this.map.invalidateSize(), 100);
    return true;
  }

  bindSearch() {
    document.getElementById("college-search-form").addEventListener("submit", (event) => {
      event.preventDefault();
      this.searchColleges(document.getElementById("college-search-input").value.trim());
    });
    this.resultsEl.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-index]");
      if (button) this.selectCollege(this.searchResults[Number(button.dataset.index)]);
    });
  }

  async searchColleges(query) {
    if (!query) return;
    this.searchAbort?.abort();
    this.searchAbort = new AbortController();
    const submit = document.getElementById("college-search-submit");
    submit.disabled = true;
    this.badgeEl.textContent = "Searching nearby…";
    try {
      const params = new URLSearchParams({ q: query, lat: String(CENTER[0]), lon: String(CENTER[1]), limit: "12", lang: "en" });
      const response = await fetch(`${PHOTON}?${params}`, { signal: this.searchAbort.signal, headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error("College search is temporarily unavailable. Please try again.");
      const data = await response.json();
      const results = (data.features || []).filter((feature) => {
        const [lon, lat] = feature.geometry?.coordinates || [];
        return Number.isFinite(lat) && Number.isFinite(lon) && lat >= AREA.south && lat <= AREA.north && lon >= AREA.west && lon <= AREA.east;
      });
      this.searchResults = results;
      this.resultsEl.replaceChildren();
      if (!results.length) {
        this.renderSearchMessage("No results found near this campus. Try the full name.");
      } else {
        results.forEach((feature, index) => {
          const p = feature.properties || {};
          const name = p.name || p.street || "College or place";
          const locality = [p.suburb, p.city || p.district, p.state].filter(Boolean).join(", ");
          const button = document.createElement("button");
          button.type = "button"; button.dataset.index = String(index); button.setAttribute("role", "option");
          const strong = document.createElement("strong"); strong.textContent = name;
          const small = document.createElement("small"); small.textContent = locality || p.osm_value || "Nearby";
          button.append(strong, small); this.resultsEl.append(button);
        });
      }
      this.resultsEl.classList.remove("hidden");
      this.badgeEl.textContent = `${results.length} result${results.length === 1 ? "" : "s"} nearby`;
    } catch (error) {
      if (error.name !== "AbortError") { this.renderSearchMessage(error.message); this.resultsEl.classList.remove("hidden"); this.badgeEl.textContent = "Search unavailable"; }
    } finally { submit.disabled = false; }
  }

  renderSearchMessage(message) {
    const item = document.createElement("div"); item.className = "college-search-message"; item.textContent = message;
    this.resultsEl.replaceChildren(item);
  }

  selectCollege(feature) {
    if (!feature?.geometry?.coordinates) return;
    this.selectedPlace = feature;
    this.routeLayer?.remove(); this.routeLayer = null; this.routeCoords = [];
    this.destinationMarker?.remove();
    const [lon, lat] = feature.geometry.coordinates;
    const p = feature.properties || {};
    const name = p.name || "Selected college";
    this.destination = L.latLng(lat, lon);
    this.destinationMarker = L.marker(this.destination).addTo(this.map).bindPopup(name);
    this.map.setView(this.destination, 16);
    this.resultsEl.classList.add("hidden");
    this.titleEl.textContent = name;
    this.subtitleEl.textContent = [p.street, p.suburb, p.city || p.district, p.state].filter(Boolean).join(", ") || "On this campus";
    this.routeTitleEl.textContent = `Directions to ${name}`;
    this.routeSummaryEl.textContent = this.position ? "Destination selected. Start walking to get a live route." : "Destination selected. Turn on your location, then start walking directions.";
    document.getElementById("btn-route-google").disabled = false;
  }

  startLocationWatch() {
    if (!navigator.geolocation) { this.routeSummaryEl.textContent = "This browser does not support live location."; return; }
    if (this.watchId !== null) { this.map.setView(this.position || CENTER, 16); return; }
    this.routeSummaryEl.textContent = "Waiting for location permission and GPS…";
    this.watchId = navigator.geolocation.watchPosition(
      (fix) => this.onPosition(fix),
      (error) => { this.watchId = null; this.routeSummaryEl.textContent = error.code === 1 ? "Location permission is off. Allow location access in your browser and try again." : "Could not get a GPS fix. Check location services and try again."; },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 20000 },
    );
    document.getElementById("btn-map-location").textContent = "Center my location";
  }

  onPosition(fix) {
    const { latitude: lat, longitude: lon, accuracy } = fix.coords;
    this.position = L.latLng(lat, lon);
    if (!this.positionMarker) this.positionMarker = L.circleMarker(this.position, { radius: 8, color: "#fff", weight: 3, fillColor: "#1479ff", fillOpacity: 1 }).addTo(this.map);
    this.positionMarker.setLatLng(this.position);
    if (!this.accuracyLayer) this.accuracyLayer = L.circle(this.position, { radius: accuracy, color: "#1479ff", weight: 1, fillOpacity: .08 }).addTo(this.map);
    this.accuracyLayer.setLatLng(this.position).setRadius(accuracy);
    if (this.selectedPlace && this.routeCoords.length && Date.now() - this.lastReroute > 20000 && this.distanceToRoute(this.position) > Math.max(45, accuracy)) {
      this.calculateWalkingRoute(true).catch((error) => { this.routeSummaryEl.textContent = `${error.message} Your location is still updating.`; });
    }
    if (!this.routeCoords.length && !this.selectedPlace) this.map.setView(this.position, 16);
    this.badgeEl.textContent = `Live location · ±${Math.round(accuracy)} m`;
  }

  async startNavigation() {
    if (!this.selectedPlace) return;
    if (!this.position) this.startLocationWatch();
    const button = document.getElementById("btn-route-google");
    button.disabled = true;
    this.routeSummaryEl.textContent = "Getting a live GPS fix…";
    try {
      if (!this.position) await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error("Still waiting for GPS. Allow location access and try again.")), 22000);
        const check = setInterval(() => { if (this.position) { clearInterval(check); clearTimeout(timeout); resolve(); } }, 300);
      });
      await this.calculateWalkingRoute(false);
    } catch (error) { this.routeSummaryEl.textContent = error.message; }
    finally { button.disabled = false; }
  }

  async calculateWalkingRoute(reroute) {
    if (!this.position || !this.destination) return;
    this.lastReroute = Date.now();
    this.routeSummaryEl.textContent = reroute ? "You moved off route. Updating your walk…" : "Finding a walking route…";
    const json = {
      locations: [{ lat: this.position.lat, lon: this.position.lng, type: "break" }, { lat: this.destination.lat, lon: this.destination.lng, type: "break" }],
      costing: "pedestrian", units: "kilometers", shape_format: "geojson",
      directions_options: { units: "kilometers", language: "en-US" },
    };
    const response = await fetch(`${VALHALLA}?json=${encodeURIComponent(JSON.stringify(json))}`, { headers: { Accept: "application/json", "X-Client-Id": "rnsit-campus-wayfinder" } });
    if (!response.ok) throw new Error("Walking directions are temporarily unavailable. Try again shortly.");
    const data = await response.json();
    if (data.error || !data.trip?.legs?.length) throw new Error(data.error || "No pedestrian route was found for this place.");
    const leg = data.trip.legs[0];
    const shape = leg.shape;
    const coordinates = Array.isArray(shape?.coordinates) ? shape.coordinates : this.decodePolyline(shape, 6).map(([lat, lon]) => [lon, lat]);
    this.routeCoords = coordinates.map(([lon, lat]) => L.latLng(lat, lon));
    this.routeLayer?.remove();
    this.routeLayer = L.polyline(this.routeCoords, { color: "#1677ff", weight: 6, opacity: .9, lineCap: "round", lineJoin: "round" }).addTo(this.map);
    this.map.fitBounds(this.routeLayer.getBounds().pad(.12));
    const lengthKm = data.trip.summary?.length ?? leg.summary?.length ?? 0;
    const seconds = data.trip.summary?.time ?? leg.summary?.time ?? 0;
    const minutes = Math.max(1, Math.round(seconds / 60));
    this.routeSummaryEl.textContent = `${lengthKm < 1 ? `${Math.round(lengthKm * 1000)} m` : `${lengthKm.toFixed(1)} km`} · about ${minutes} min · live walking route${reroute ? " updated" : ""}`;
    this.stepsEl.replaceChildren(...(leg.maneuvers || []).map((maneuver) => {
      const li = document.createElement("li");
      li.textContent = `${maneuver.instruction || "Continue"}${Number.isFinite(maneuver.length) && maneuver.length > 0 ? ` · ${maneuver.length < 1 ? `${Math.round(maneuver.length * 1000)} m` : `${maneuver.length.toFixed(1)} km`}` : ""}`;
      return li;
    }));
    if (!leg.maneuvers?.length) this.stepsEl.innerHTML = "<li>Follow the blue walking route on the map.</li>";
  }

  distanceToRoute(point) {
    let best = Infinity;
    for (let i = 0; i < this.routeCoords.length - 1; i += 1) {
      const a = this.routeCoords[i], b = this.routeCoords[i + 1];
      const scale = Math.cos(point.lat * Math.PI / 180);
      const ax = (a.lng - point.lng) * scale, ay = a.lat - point.lat;
      const bx = (b.lng - point.lng) * scale, by = b.lat - point.lat;
      const dx = bx - ax, dy = by - ay;
      const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
      const nearest = L.latLng(point.lat + (ay + t * dy), point.lng + (ax + t * dx) / scale);
      best = Math.min(best, point.distanceTo(nearest));
    }
    if (this.routeCoords.length === 1) best = point.distanceTo(this.routeCoords[0]);
    return best;
  }

  decodePolyline(encoded, precision = 6) {
    if (typeof encoded !== "string") throw new Error("The router returned an invalid route line.");
    let index = 0, lat = 0, lon = 0; const factor = 10 ** precision, points = [];
    while (index < encoded.length) {
      let result = 0, shift = 0, byte;
      do { byte = encoded.charCodeAt(index++) - 63; result |= (byte & 0x1f) << shift; shift += 5; } while (byte >= 0x20 && index < encoded.length);
      lat += result & 1 ? ~(result >> 1) : result >> 1;
      result = 0; shift = 0;
      do { byte = encoded.charCodeAt(index++) - 63; result |= (byte & 0x1f) << shift; shift += 5; } while (byte >= 0x20 && index < encoded.length);
      lon += result & 1 ? ~(result >> 1) : result >> 1;
      points.push([lat / factor, lon / factor]);
    }
    return points;
  }

  centerCampus() { this.map?.setView(this.destination || this.position || CENTER, this.destination || this.position ? 16 : 12); }
  initOrUpdate() { if (this.map) setTimeout(() => { this.map.invalidateSize(); this.fitRoute(); }, 50); }
  setGraph(graph) {
    const campus = graph?.campus;
    if (!this.map || !campus) return;
    this.graph = graph;
    this.drawClosures();
    CENTER = [campus.latitude, campus.longitude];
    AREA = { south: campus.latitude - 0.25, north: campus.latitude + 0.25, west: campus.longitude - 0.25, east: campus.longitude + 0.25 };
    this.map.setView(CENTER, 16);
    this.titleEl.textContent = campus.campus_name;
    this.subtitleEl.textContent = campus.address;
    const nodes = new Map(graph.outdoorNodes.map((n) => [n.node_id, [n.latitude, n.longitude]]));
    for (const e of graph.outdoorEdges.filter((edge) => edge.verification_status !== "sample_placeholder")) {
      const line = [nodes.get(e.source_node_id), nodes.get(e.destination_node_id)];
      if (line[0] && line[1]) L.polyline(line, { color: "#64748b", weight: 2 }).addTo(this.map);
    }
    for (const b of graph.buildings) {
      const label = document.createElement("span");
      label.textContent = b.verification_status === "verified" ? b.building_name : `${b.building_name} (unverified)`;
      L.circleMarker([b.latitude, b.longitude], { radius: 7, color: "#0f766e", fillOpacity: 0.8 })
        .addTo(this.map)
        .bindTooltip(label)
        .on("click", () => this.selectCollege({ geometry: { coordinates: [b.longitude, b.latitude] }, properties: { name: b.building_name } }));
    }
  }
  // Draws closed paths in red over the campus map.
  async drawClosures() {
    if (!this.map || !this.graph) return;
    try {
      const { closures } = await (await fetch("/api/closures")).json();
      this.closureLayer?.remove();
      this.closureLayer = L.layerGroup().addTo(this.map);
      const closed = new Set(closures.filter((c) => c.active).map((c) => c.edge_id));
      const nodes = new Map(this.graph.outdoorNodes.map((n) => [n.node_id, [n.latitude, n.longitude]]));
      for (const e of this.graph.outdoorEdges) {
        const line = [nodes.get(e.source_node_id), nodes.get(e.destination_node_id)];
        if (closed.has(e.edge_id) && line[0] && line[1]) {
          L.polyline(line, { color: "#dc2626", weight: 8 }).bindTooltip("Path closed").addTo(this.closureLayer);
        }
      }
    } catch {
      // Offline: keep whatever is already drawn.
    }
  }

  setRoute(route) {
    if (!this.map) return;
    this.drawClosures();
    this.campusRoute?.remove();
    this.campusRoute = null;
    const points = (route?.outdoorCoordinates || []).map(([lon, lat]) => [lat, lon]);
    if (points.length < 2) return;
    const end = (at, color, text) => L.circleMarker(at, { radius: 9, color: "#fff", weight: 3, fillColor: color, fillOpacity: 1 }).bindTooltip(text, { permanent: true });
    this.campusRoute = L.layerGroup([
      L.polyline(points, { color: "#fff", weight: 10 }),
      L.polyline(points, { color: "#1677ff", weight: 6 }),
      end(points[0], "#16a34a", "Start"),
      end(points[points.length - 1], "#dc2626", "Destination"),
    ]).addTo(this.map);
    this.pendingBounds = L.latLngBounds(points).pad(0.2);
    this.fitRoute();
  }

  // The map can only zoom to a route while it is visible.
  fitRoute() {
    if (!this.pendingBounds || !this.mapEl.offsetWidth) return;
    this.map.invalidateSize();
    this.map.fitBounds(this.pendingBounds);
    this.pendingBounds = null;
  }
  setUserPosition(position) {
    const lat = Number(position?.latitude ?? position?.lat), lon = Number(position?.longitude ?? position?.lng);
    if (Number.isFinite(lat) && Number.isFinite(lon)) this.onPosition({ coords: { latitude: lat, longitude: lon, accuracy: Number(position.accuracy) || 30 } });
  }
}

