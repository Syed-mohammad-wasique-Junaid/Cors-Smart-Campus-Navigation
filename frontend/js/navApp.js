import {
  loadCampusBundle,
  campusId,
  selectCampus,
  getCacheMeta,
  searchDestinations,
  getBuildingDetails,
  getFloorDetails,
  calculateRoute,
  validateQrCheckpoint,
  queryAssistant,
} from "./api.js";
import {
  requestBrowserGps,
  fetchStatusBundle,
  connectCanteenSocket,
} from "./positioningClient.js";
import { renderIndoorFloorSvg } from "./mapRenderer.js";
import { LeafletCampusMap } from "./leafletCampusMap.js";

const RECENT_KEY = `scn_recent_dests_v1_${localStorage.getItem("scn_campus_id") || "rnsit-bengaluru"}`;
const PREFS_KEY = "scn_prefs_v1";

const state = {
  bundle: null,
  activeScreen: "screen-map",
  activeRoutePayload: null, // { startNode, snapInfo, route, alternatives }
  currentStepIdx: 0,
  positionStatus: null,
  selectedBuildingId: null,
  selectedFloorId: null,
  routeMode: "outdoor",
  searchCategory: "",
  destinationOptions: new Map(),
  destinationSearchTimer: null,
  qrStream: null,
  qrScanTimer: null,
  prefs: {
    accessibleOnly: false,
    algorithm: "astar",
  },
};

try {
  const savedPrefs = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}");
  state.prefs = { ...state.prefs, ...savedPrefs };
} catch {}

let mapController = null;

function applyTheme() {
  document.body.classList.remove("theme-dark", "theme-neon", "theme-sunset");
  document.body.classList.add("theme-light");
}

function showScreen(screenId) {
  if (screenId !== "screen-navigation") {
    stopQrCamera();
  }
  state.activeScreen = screenId;
  document.querySelectorAll(".screen").forEach((el) => {
    el.classList.toggle("active", el.id === screenId);
  });
  document.querySelectorAll(".nav-tab").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.nav === screenId);
  });
  document.querySelectorAll(".top-link").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.nav === screenId);
  });
  if (screenId === "screen-map" && mapController) {
    setTimeout(() => mapController.initOrUpdate(), 50);
  }
  if (screenId === "screen-positioning") {
    refreshPositionStatus();
  }
}

function saveRecentDestination(item) {
  let list = [];
  try {
    list = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
  } catch {}
  list = [item, ...list.filter((x) => x.id !== item.id)].slice(0, 6);
  localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  renderRecentDestinations();
}

function renderDestinationCards(container, items) {
  container.innerHTML = "";
  if (!items || items.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-msg";
    empty.textContent = "No destinations yet.";
    container.appendChild(empty);
    return;
  }

  for (const item of items) {
    const card = document.createElement("div");
    card.className = "dest-card";

    const title = document.createElement("strong");
    title.textContent = item.title;
    const sub = document.createElement("div");
    sub.className = "muted small";
    sub.textContent = item.subtitle;

    const btn = document.createElement("button");
    btn.className = "btn btn-primary btn-sm mt-sm";
    btn.textContent = "Navigate";
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      startNavigationTo(item);
    });

    card.appendChild(title);
    card.appendChild(sub);
    card.appendChild(btn);
    card.addEventListener("click", () => startNavigationTo(item));
    container.appendChild(card);
  }
}

function renderRecentDestinations() {
  const container = document.getElementById("recent-destinations");
  let list = [];
  try {
    list = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
  } catch {}
  renderDestinationCards(container, list);
}

function renderRouteDestinations(items) {
  const list = document.getElementById("route-destination-options");
  if (!list) return;
  list.innerHTML = "";
  state.destinationOptions = new Map();
  for (const item of items || []) {
    state.destinationOptions.set(item.title, item);
    const option = document.createElement("option");
    option.value = item.title;
    list.appendChild(option);
  }
}

function populateRouteOrigins(graph) {
  const select = document.getElementById("route-origin-select");
  if (!select) return;
  select.innerHTML = "<option value=\"\">Choose a starting point</option><option value=\"current\">My current location</option>";
  const options = (graph?.outdoorNodes || []).filter((node) =>
    ["campus_gate", "building_entrance", "parking_area"].includes(node.node_type)
  );
  for (const node of options) {
    const option = document.createElement("option");
    option.value = node.node_id;
    option.textContent = node.label;
    select.appendChild(option);
  }
}

async function planRouteFromForm() {
  const input = document.getElementById("route-destination-input");
  const title = input.value.trim();
  let destination = state.destinationOptions.get(title);
  if (!destination && title) {
    const status = document.getElementById("route-planner-status");
    status.textContent = "Looking up that campus destination…";
    try {
      const result = await searchDestinations(title, "", 50);
      renderRouteDestinations(result.results || []);
      destination = (result.results || []).find((item) => item.title.toLowerCase() === title.toLowerCase());
    } catch (err) {
      status.textContent = `Destination search failed: ${err.message}`;
      return;
    }
  }
  if (!destination) {
    document.getElementById("route-planner-status").textContent = "Choose one of the suggested destinations so I can route to the correct place.";
    return;
  }
  startNavigationTo(destination);
}

function updateCanteenWidget(stats) {
  if (!stats) return;
  document.getElementById("home-canteen-occ").textContent = String(stats.occupancy ?? 0);
  document.getElementById("home-canteen-scans").textContent = `Total scans: ${stats.totalScans ?? 0}`;
  const crowd = document.getElementById("home-canteen-crowd");
  if ((stats.occupancy || 0) > 3) {
    crowd.textContent = "Highly Crowded";
  } else if ((stats.occupancy || 0) > 2) {
    crowd.textContent = "Moderately Crowded";
  } else {
    crowd.textContent = "Less Crowded";
  }
}

function renderPositioningUI(statusBundle) {
  state.positionStatus = statusBundle;
  const pos = statusBundle?.position;
  const cors = statusBundle?.cors;
  if (!pos) return;

  const originSelect = document.getElementById("route-origin-select");
  if (originSelect && !originSelect.value && (pos.node_id || (pos.latitude != null && pos.longitude != null))) {
    originSelect.value = "current";
  }

  const pill = document.getElementById("pos-status-pill");
  const pillText = document.getElementById("pos-pill-text");
  pillText.textContent = pos.fix_status || "Location Uncertain";
  pill.classList.remove("status-ok", "status-warn", "status-uncertain");

  if (pos.state === "INDOOR_QR" || pos.state === "OUTDOOR_CORS") {
    pill.classList.add("status-ok");
  } else if (pos.state === "OUTDOOR_GNSS" || pos.state === "BUILDING_TRANSITION") {
    pill.classList.add("status-warn");
  } else {
    pill.classList.add("status-uncertain");
  }

  document.getElementById("home-pos-state").textContent = `${pos.fix_status} (${pos.state})`;
  const detailParts = [];
  if (pos.building_name) detailParts.push(pos.building_name);
  if (pos.floor_name) detailParts.push(pos.floor_name);
  if (pos.horizontal_accuracy != null) detailParts.push(`±${Math.round(pos.horizontal_accuracy)}m`);
  if (pos.confidence != null) detailParts.push(`Conf: ${Math.round(pos.confidence * 100)}%`);
  document.getElementById("home-pos-detail").textContent =
    detailParts.join(" • ") || pos.warnings?.[0] || "Awaiting GPS or QR checkpoint.";

  // Telemetry screen
  const posDl = document.getElementById("pos-telemetry-dl");
  if (posDl) {
    posDl.innerHTML = "";
    const pairs = [
      ["State Machine", pos.state],
      ["Fix Status", pos.fix_status],
      ["Source", pos.source || "--"],
      ["Coordinates", pos.latitude != null ? `${pos.latitude.toFixed(6)}, ${pos.longitude.toFixed(6)}` : "--"],
      ["Accuracy", pos.horizontal_accuracy != null ? `±${pos.horizontal_accuracy} m` : "--"],
      ["Confidence", `${Math.round((pos.confidence || 0) * 100)}%`],
      ["Correction", pos.correction_status],
      ["Building / Floor", pos.building_name ? `${pos.building_name} — ${pos.floor_name || ""}` : "--"],
      ["Timestamp", pos.timestamp || "--"],
    ];
    for (const [k, v] of pairs) {
      const dt = document.createElement("dt"); dt.textContent = k;
      const dd = document.createElement("dd"); dd.textContent = String(v);
      posDl.appendChild(dt); posDl.appendChild(dd);
    }
  }

  const warnBox = document.getElementById("pos-warnings-box");
  if (warnBox) {
    if (pos.warnings && pos.warnings.length > 0) {
      warnBox.textContent = pos.warnings.join(" ");
      warnBox.classList.remove("hidden");
    } else {
      warnBox.classList.add("hidden");
    }
  }

  const corsDl = document.getElementById("cors-telemetry-dl");
  if (corsDl && cors?.ntrip) {
    corsDl.innerHTML = "";
    const cPairs = [
      ["NTRIP Status", cors.ntrip.status],
      ["Configured", cors.ntrip.configured ? "Yes" : "No (.env not configured)"],
      ["Caster Host", cors.ntrip.host || "--"],
      ["Mountpoint", cors.ntrip.mountpoint || "--"],
      ["RTCM Frames", String(cors.ntrip.rtcmFramesReceived || 0)],
      ["Rover Bridge", cors.roverBridge?.connected ? "Connected" : "Not Connected"],
      ["RTK Capable Now", cors.rtkCapableRightNow ? "Yes" : "No (Fallback active)"],
    ];
    for (const [k, v] of cPairs) {
      const dt = document.createElement("dt"); dt.textContent = k;
      const dd = document.createElement("dd"); dd.textContent = v;
      corsDl.appendChild(dt); corsDl.appendChild(dd);
    }
  }

  if (mapController) {
    mapController.setUserPosition(pos);
  }
}

async function refreshPositionStatus() {
  try {
    const status = await fetchStatusBundle();
    renderPositioningUI(status);
  } catch {}
}

function getStartPayloadFromPosition({ preferLivePosition = false } = {}) {
  const pos = state.positionStatus?.position;
  const origin = document.getElementById("route-origin-select")?.value || "";
  if (!preferLivePosition && origin && origin !== "current") {
    return { startNodeId: origin };
  }
  if (pos?.node_id) return { startNodeId: pos.node_id };
  if (pos?.latitude != null && pos?.longitude != null && (origin === "current" || preferLivePosition)) {
    return { startCoordinates: { latitude: pos.latitude, longitude: pos.longitude } };
  }
  if (origin && origin !== "current") return { startNodeId: origin };
  return null;
}

async function startNavigationTo(target) {
  if (!target) {
    document.getElementById("route-planner-status").textContent = "Choose a destination from the suggestions.";
    showScreen("screen-navigation");
    return;
  }
  if (target.title) {
    document.getElementById("route-destination-input").value = target.title;
    state.destinationOptions.set(target.title, target);
  }
  const start = getStartPayloadFromPosition();
  const status = document.getElementById("route-planner-status");
  if (!start) {
    status.textContent = "Choose a starting point or allow location access before finding a route.";
    showScreen("screen-navigation");
    return;
  }
  status.textContent = "Calculating a route across mapped campus paths…";
  saveRecentDestination({
    id: target.id || target.roomId || target.buildingId || target.nodeId,
    type: target.type || (target.roomId ? "room" : target.buildingId ? "building" : "landmark"),
    roomId: target.roomId || null,
    buildingId: target.buildingId || null,
    nodeId: target.nodeId || null,
    title: target.title,
    subtitle: target.subtitle || "",
  });

  const payload = {
    ...start,
    roomId: target.roomId || null,
    buildingId: !target.roomId ? target.buildingId || null : null,
    destinationNodeId: !target.roomId && !target.buildingId ? target.nodeId : null,
    accessibleOnly: state.prefs.accessibleOnly,
    algorithm: state.prefs.algorithm,
    includeAlternatives: true,
  };

  try {
    const res = await calculateRoute(payload);
    applyRoutePayload(res);
    status.textContent = "Route ready. Follow the steps and scan a checkpoint when you enter a building.";
    showScreen("screen-navigation");
  } catch (err) {
    status.textContent = `Could not find a route: ${err.message}`;
    showScreen("screen-navigation");
  }
}

function applyRoutePayload(payload) {
  state.activeRoutePayload = payload;
  document.getElementById("route-planner").open = false;
  state.currentStepIdx = 0;
  const startsIndoors = Boolean(payload.startNode?.floor_id || state.positionStatus?.position?.state === "INDOOR_QR");
  state.routeMode = startsIndoors ? "indoor" : "outdoor";
  if (mapController) {
    mapController.setRoute(payload.route);
  }
  renderRouteContext();
  renderActiveNavigation();
  renderAlternativesScreen();
}

async function renderRouteContext() {
  const payload = state.activeRoutePayload;
  const route = payload?.route;
  const mode = state.routeMode;
  document.querySelectorAll("[data-route-mode]").forEach((button) => {
    button.classList.toggle("active", button.dataset.routeMode === mode);
  });
  document.getElementById("nav-outdoor-view").classList.toggle("hidden", mode !== "outdoor");
  document.getElementById("nav-indoor-view").classList.toggle("hidden", mode !== "indoor");

  const caption = document.getElementById("nav-mode-caption");
  const indoorNodes = route?.nodes?.filter((node) => node.floor_id) || [];
  const floorId = state.positionStatus?.position?.state === "INDOOR_QR"
    ? state.positionStatus.position.floor_id
    : indoorNodes.find((node) => node.floor_id)?.floor_id;
  if (mode === "outdoor") {
    caption.textContent = "Follow the mapped campus paths to the correct building entrance.";
    return;
  }
  if (!floorId) {
    document.getElementById("nav-indoor-title").textContent = "Indoor floor guide";
    document.getElementById("nav-indoor-note").textContent = "This route has no mapped indoor leg yet. Scan a building checkpoint to confirm your floor.";
    document.getElementById("nav-indoor-svg").innerHTML = "";
    caption.textContent = "Indoor position is confirmed with a QR checkpoint; route guidance updates from that floor.";
    return;
  }
  caption.textContent = "Floor-aware guidance continues inside the building. Scan a checkpoint to confirm your position.";
  try {
    const data = await getFloorDetails(floorId);
    document.getElementById("nav-indoor-title").textContent = `${data.building?.building_name || "Building"} · ${data.floor.floor_name}`;
    document.getElementById("nav-indoor-note").textContent = `${data.floor.verification_status || "Campus floor plan"}. Scan a checkpoint to verify your exact floor and recalculate.`;
    renderIndoorFloorSvg(document.getElementById("nav-indoor-svg"), data, route);
  } catch (err) {
    document.getElementById("nav-indoor-note").textContent = `Floor guide unavailable: ${err.message}`;
  }
}

function renderActiveNavigation() {
  const emptyEl = document.getElementById("nav-empty-state");
  const activeEl = document.getElementById("nav-active-container");
  const payload = state.activeRoutePayload;

  if (!payload?.route) {
    emptyEl.classList.remove("hidden");
    activeEl.classList.add("hidden");
    return;
  }

  emptyEl.classList.add("hidden");
  activeEl.classList.remove("hidden");

  const route = payload.route;
  const steps = route.instructions || [];
  const stepIdx = Math.min(state.currentStepIdx, Math.max(0, steps.length - 1));
  state.currentStepIdx = stepIdx;

  document.getElementById("nav-dest-title").textContent = route.destination;
  document.getElementById("nav-dest-subtitle").textContent =
    `From ${payload.startNode?.label || "Start"} • ${route.building || "Campus"} ${
      route.floorName ? `• ${route.floorName}` : ""
    } (${route.algorithm.toUpperCase()})`;

  document.getElementById("nav-current-instruction").textContent =
    steps[stepIdx]?.instruction || "Follow route";
  document.getElementById("nav-total-dist").textContent = `${route.distance} m`;
  document.getElementById("nav-total-time").textContent = `${route.estimatedTime} min`;
  document.getElementById("nav-step-progress").textContent = `${stepIdx + 1} / ${steps.length}`;
  document.getElementById("nav-accessible-toggle").checked = Boolean(route.accessibleOnly);

  const posAlert = document.getElementById("nav-pos-alert");
  const posState = state.positionStatus?.position?.state;
  if (posState === "BUILDING_TRANSITION") {
    posAlert.textContent =
      "You are near a building entrance. Scan an indoor QR checkpoint after entering to verify your floor.";
    posAlert.classList.remove("hidden");
  } else if (route.verificationNotice) {
    posAlert.textContent = route.verificationNotice;
    posAlert.classList.remove("hidden");
  } else {
    posAlert.classList.add("hidden");
  }

  const list = document.getElementById("nav-steps-list");
  list.innerHTML = "";
  steps.forEach((s, idx) => {
    const li = document.createElement("li");
    li.className = `step-row${idx === stepIdx ? " active-step" : ""}`;
    li.dataset.nodeId = s.nodeId || "";
    const left = document.createElement("div");
    left.textContent = `${s.step}. ${s.instruction}`;
    const right = document.createElement("span");
    right.className = "muted small";
    right.textContent = s.distance ? `${s.distance}m` : s.type;
    li.appendChild(left);
    li.appendChild(right);
    li.addEventListener("click", () => {
      state.currentStepIdx = idx;
      renderActiveNavigation();
    });
    list.appendChild(li);
  });
}

function renderAlternativesScreen() {
  const container = document.getElementById("alternatives-list");
  container.innerHTML = "";
  const payload = state.activeRoutePayload;
  if (!payload?.route) return;

  const variants = [{ label: "Current Primary Route", ...payload.route }, ...(payload.alternatives || [])];
  variants.forEach((variant) => {
    const row = document.createElement("div");
    row.className = "result-item";

    const info = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = variant.label;
    const sub = document.createElement("div");
    sub.className = "muted small";
    sub.textContent = `${variant.distance} m • ~${variant.estimatedTime} min • ${variant.instructions.length} steps ${
      variant.accessibleOnly ? "• Accessible (No Stairs)" : ""
    }`;
    info.appendChild(title);
    info.appendChild(sub);

    const btn = document.createElement("button");
    btn.className = "btn btn-primary btn-sm";
    btn.textContent = "Use Route";
    btn.addEventListener("click", () => {
      state.activeRoutePayload = { ...state.activeRoutePayload, route: variant };
      state.currentStepIdx = 0;
      if (mapController) mapController.setRoute(variant);
      renderActiveNavigation();
      showScreen("screen-navigation");
    });

    row.appendChild(info);
    row.appendChild(btn);
    container.appendChild(row);
  });
}

async function openBuildingDetails(buildingId) {
  state.selectedBuildingId = buildingId;
  const target = document.getElementById("bldg-detail-content");
  target.innerHTML = "<p class='muted'>Loading building...</p>";
  showScreen("screen-building");

  try {
    const data = await getBuildingDetails(buildingId);
    const { building, floors, rooms } = data;
    document.getElementById("bldg-detail-title").textContent = building.building_name;
    target.innerHTML = "";

    const meta = document.createElement("p");
    meta.className = "muted";
    meta.textContent = `${building.building_code} • ${building.number_of_floors} floors • ${building.verification_status} — ${building.description}`;
    target.appendChild(meta);

    const actions = document.createElement("div");
    actions.className = "btn-group-wrap mt-md";
    const navBtn = document.createElement("button");
    navBtn.className = "btn btn-primary btn-sm";
    navBtn.textContent = "Navigate to Entrance";
    navBtn.addEventListener("click", () =>
      startNavigationTo({
        type: "building",
        buildingId: building.building_id,
        title: building.building_name,
        subtitle: building.building_code,
      })
    );
    const floorBtn = document.createElement("button");
    floorBtn.className = "btn btn-secondary btn-sm";
    floorBtn.textContent = "Open Indoor Floors";
    floorBtn.addEventListener("click", () => {
      document.getElementById("floor-building-select").value = building.building_id;
      loadBuildingFloors(building.building_id);
      showScreen("screen-floors");
    });
    actions.appendChild(navBtn);
    actions.appendChild(floorBtn);
    target.appendChild(actions);

    const h3 = document.createElement("h3");
    h3.className = "mt-md";
    h3.textContent = `Rooms (${rooms.length})`;
    target.appendChild(h3);

    const list = document.createElement("div");
    list.className = "results-list mt-sm";
    rooms.forEach((r) => {
      const floor = floors.find((f) => f.floor_id === r.floor_id);
      const row = document.createElement("div");
      row.className = "result-item";
      const left = document.createElement("div");
      left.innerHTML = "";
      const t = document.createElement("strong");
      t.textContent = `${r.room_name} (${r.room_number})`;
      const s = document.createElement("div");
      s.className = "muted small";
      s.textContent = `${floor ? floor.floor_name : ""} • ${r.room_type.replace(/_/g, " ")}`;
      left.appendChild(t); left.appendChild(s);

      const b = document.createElement("button");
      b.className = "btn btn-primary btn-sm";
      b.textContent = "Route";
      b.addEventListener("click", () =>
        startNavigationTo({
          type: "room",
          roomId: r.room_id,
          buildingId: r.building_id,
          title: `${r.room_name} (${r.room_number})`,
          subtitle: `${building.building_name} • ${floor ? floor.floor_name : ""}`,
        })
      );
      row.appendChild(left); row.appendChild(b);
      list.appendChild(row);
    });
    target.appendChild(list);
  } catch (err) {
    target.textContent = err.message;
  }
}

async function loadBuildingFloors(buildingId) {
  state.selectedBuildingId = buildingId;
  const data = await getBuildingDetails(buildingId);
  const tabs = document.getElementById("floor-tabs");
  tabs.innerHTML = "";

  data.floors.forEach((f, idx) => {
    const btn = document.createElement("button");
    btn.className = `filter-chip${idx === 0 ? " active" : ""}`;
    btn.textContent = f.floor_name;
    btn.dataset.floorId = f.floor_id;
    btn.addEventListener("click", () => selectFloor(f.floor_id));
    tabs.appendChild(btn);
  });

  if (data.floors[0]) {
    await selectFloor(data.floors[0].floor_id);
  }
}

async function selectFloor(floorId) {
  state.selectedFloorId = floorId;
  document.querySelectorAll("#floor-tabs .filter-chip").forEach((el) => {
    el.classList.toggle("active", el.dataset.floorId === floorId);
  });

  const data = await getFloorDetails(floorId);
  document.getElementById("floor-plan-title").textContent =
    `${data.building?.building_name || ""} — ${data.floor.floor_name}`;

  renderIndoorFloorSvg(
    document.getElementById("indoor-svg-container"),
    data,
    state.activeRoutePayload?.route || null,
    (node) => {
      const matchingRoom = data.rooms.find((r) => r.location_node_id === node.node_id);
      if (matchingRoom) {
        startNavigationTo({
          type: "room",
          roomId: matchingRoom.room_id,
          buildingId: matchingRoom.building_id,
          title: `${matchingRoom.room_name} (${matchingRoom.room_number})`,
          subtitle: `${data.building?.building_name} • ${data.floor.floor_name}`,
        });
      }
    }
  );

  const list = document.getElementById("floor-rooms-list");
  list.innerHTML = "";
  if (data.rooms.length === 0) {
    list.innerHTML = "<div class='empty-msg'>No mapped rooms on this floor.</div>";
    return;
  }
  data.rooms.forEach((r) => {
    const row = document.createElement("div");
    row.className = "result-item";
    const left = document.createElement("div");
    const t = document.createElement("strong");
    t.textContent = `${r.room_name} (${r.room_number})`;
    const s = document.createElement("div");
    s.className = "muted small";
    s.textContent = r.room_type.replace(/_/g, " ");
    left.appendChild(t); left.appendChild(s);

    const b = document.createElement("button");
    b.className = "btn btn-primary btn-sm";
    b.textContent = "Navigate";
    b.addEventListener("click", () =>
      startNavigationTo({
        type: "room",
        roomId: r.room_id,
        buildingId: r.building_id,
        title: `${r.room_name} (${r.room_number})`,
        subtitle: `${data.building?.building_name} • ${data.floor.floor_name}`,
      })
    );
    row.appendChild(left); row.appendChild(b);
    list.appendChild(row);
  });
}

async function runSearch() {
  const q = document.getElementById("search-input").value.trim();
  const container = document.getElementById("search-results");
  container.innerHTML = "<div class='muted'>Searching...</div>";

  try {
    const data = await searchDestinations(q, state.searchCategory);
    container.innerHTML = "";
    if (!data.results || data.results.length === 0) {
      container.innerHTML = "<div class='empty-msg'>No matching buildings, rooms, or facilities found.</div>";
      return;
    }

    for (const item of data.results) {
      const row = document.createElement("div");
      row.className = "result-item";

      const left = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = item.title;
      const sub = document.createElement("div");
      sub.className = "muted small";
      sub.textContent = `${item.subtitle} • ${item.verification_status}`;
      left.appendChild(title); left.appendChild(sub);

      const btns = document.createElement("div");
      btns.className = "btn-group-wrap";
      if (item.type === "building") {
        const detBtn = document.createElement("button");
        detBtn.className = "btn btn-secondary btn-sm";
        detBtn.textContent = "Details";
        detBtn.addEventListener("click", () => openBuildingDetails(item.buildingId));
        btns.appendChild(detBtn);
      }
      const navBtn = document.createElement("button");
      navBtn.className = "btn btn-primary btn-sm";
      navBtn.textContent = "Navigate";
      navBtn.addEventListener("click", () => startNavigationTo(item));
      btns.appendChild(navBtn);

      row.appendChild(left);
      row.appendChild(btns);
      container.appendChild(row);
    }
  } catch (err) {
    container.textContent = `Search failed: ${err.message}`;
  }
}

// QR CAMERA & VALIDATION
async function startQrCamera() {
  const video = document.getElementById("qr-video");
  const placeholder = document.getElementById("qr-camera-placeholder");
  const statusEl = document.getElementById("qr-cam-status");

  if (!navigator.mediaDevices?.getUserMedia) {
    statusEl.textContent = "Camera access is unavailable in this browser/context. Use manual entry.";
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment" },
    });
    state.qrStream = stream;
    video.srcObject = stream;
    await video.play();
    video.classList.remove("hidden");
    placeholder.classList.add("hidden");

    if ("BarcodeDetector" in window) {
      const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
      statusEl.textContent = "Scanning for QR checkpoint...";
      state.qrScanTimer = setInterval(async () => {
        if (!state.qrStream) return;
        try {
          const codes = await detector.detect(video);
          if (codes.length > 0 && codes[0].rawValue) {
            stopQrCamera();
            document.getElementById("qr-manual-input").value = codes[0].rawValue;
            await submitQrCode(codes[0].rawValue);
          }
        } catch {}
      }, 450);
    } else {
      statusEl.textContent =
        "Camera preview active, but BarcodeDetector API is unsupported in this browser. Enter checkpoint ID manually.";
    }
  } catch (err) {
    statusEl.textContent = `Camera error: ${err.message}`;
  }
}

function stopQrCamera() {
  if (state.qrScanTimer) {
    clearInterval(state.qrScanTimer);
    state.qrScanTimer = null;
  }
  if (state.qrStream) {
    state.qrStream.getTracks().forEach((t) => t.stop());
    state.qrStream = null;
  }
  const video = document.getElementById("qr-video");
  const placeholder = document.getElementById("qr-camera-placeholder");
  if (video) video.classList.add("hidden");
  if (placeholder) placeholder.classList.remove("hidden");
}

async function submitQrCode(code) {
  const box = document.getElementById("qr-validate-result");
  box.classList.remove("hidden");
  box.textContent = "Validating checkpoint...";

  const expectedFloorId = state.activeRoutePayload?.route?.nodes?.find((n) => n.floor_id)?.floor_id || null;

  try {
    const res = await validateQrCheckpoint(code, expectedFloorId);
    renderPositioningUI({ position: res.position, cors: state.positionStatus?.cors });
    if (res.position.state === "INDOOR_QR") state.routeMode = "indoor";
    else state.routeMode = "outdoor";
    renderRouteContext();

    box.innerHTML = "";
    const title = document.createElement("strong");
    title.textContent = `Verified: ${res.checkpoint.label} (${res.checkpoint.checkpoint_id})`;
    const info = document.createElement("div");
    info.className = "small mt-sm";
    info.textContent = res.checkpoint.building_name
      ? `${res.checkpoint.building_name} • ${res.checkpoint.floor_name}`
      : "Outdoor Gate Checkpoint";
    box.appendChild(title);
    box.appendChild(info);

    if (res.position.warnings?.length) {
      const w = document.createElement("div");
      w.className = "small mt-sm";
      w.textContent = res.position.warnings.join(" ");
      box.appendChild(w);
    }

    if (state.activeRoutePayload?.route) {
      box.appendChild(Object.assign(document.createElement("div"), {
        className: "small mt-sm",
        textContent: "Position confirmed. Updating directions from this checkpoint…",
      }));
      try {
        await recalculateActiveRoute();
      } catch (err) {
        box.lastElementChild.textContent = `Position confirmed, but route update failed: ${err.message}`;
      }
    }
  } catch (err) {
    box.textContent = `QR validation failed: ${err.message}`;
  }
}

async function recalculateActiveRoute() {
  const active = state.activeRoutePayload?.route;
  if (!active) return;
  const lastNode = active.nodes[active.nodes.length - 1];
  const res = await calculateRoute({
    ...(getStartPayloadFromPosition({ preferLivePosition: true }) || getStartPayloadFromPosition() || {}),
    destinationNodeId: lastNode.node_id,
    accessibleOnly: document.getElementById("nav-accessible-toggle").checked,
    algorithm: state.prefs.algorithm,
    includeAlternatives: true,
  });
  applyRoutePayload(res);
  showScreen("screen-navigation");
}

async function sendAssistantMessage(rawText) {
  const text = rawText.trim();
  if (!text) return;
  const log = document.getElementById("assistant-messages");
  const userDiv = document.createElement("div");
  userDiv.className = "assistant-msg user";
  userDiv.textContent = text;
  log.appendChild(userDiv);

  try {
    const startNodeId = state.positionStatus?.position?.node_id || null;
    const res = await queryAssistant(text, startNodeId);

    const botDiv = document.createElement("div");
    botDiv.className = "assistant-msg bot";
    const msgP = document.createElement("div");
    msgP.textContent = res.reply;
    botDiv.appendChild(msgP);

    if (res.routeResult?.ok) {
      const goBtn = document.createElement("button");
      goBtn.className = "btn btn-primary btn-sm mt-sm";
      goBtn.textContent = "Start Route";
      goBtn.addEventListener("click", () => {
        applyRoutePayload(res.routeResult);
        document.getElementById("assistant-drawer").classList.add("hidden");
        showScreen("screen-navigation");
      });
      botDiv.appendChild(goBtn);
    }
    log.appendChild(botDiv);
  } catch (err) {
    const errDiv = document.createElement("div");
    errDiv.className = "assistant-msg bot";
    errDiv.textContent = `Error: ${err.message}`;
    log.appendChild(errDiv);
  }
  log.scrollTop = log.scrollHeight;
}

function populateCampusPicker(info) {
  const select = document.getElementById("campus-select");
  select.replaceChildren(
    ...(info?.campuses || []).map((c) => new Option(c.campus_name, c.campus_id, false, c.campus_id === campusId))
  );
  select.addEventListener("change", () => selectCampus(select.value));
  // Emergency exits are mapped only inside surveyed buildings.
  document.getElementById("btn-emergency-exit").hidden = info?.activeCampus?.campus_id !== "rnsit-bengaluru";
  const status = info?.activeCampus?.verification_status;
  document.getElementById("campus-data-label").textContent =
    status === "verified" ? "Verified data" : status === "unverified_osm" ? "Unverified map data" : "Sample data";
}

async function bootstrap() {
  applyTheme();

  if (!localStorage.getItem("scn_onboarded")) {
    document.getElementById("screen-splash").classList.remove("hidden");
  }

  document.getElementById("setting-accessible").checked = state.prefs.accessibleOnly;
  document.getElementById("setting-algorithm").value = state.prefs.algorithm;

  mapController = new LeafletCampusMap({
    mapEl: document.getElementById("campus-map"),
    badgeEl: document.getElementById("map-mode-badge"),
    titleEl: document.getElementById("map-campus-title"),
    subtitleEl: document.getElementById("map-campus-subtitle"),
    routeTitleEl: document.getElementById("google-route-title"),
    routeSummaryEl: document.getElementById("google-route-summary"),
    stepsEl: document.getElementById("google-route-steps"),
    resultsEl: document.getElementById("college-search-results"),
  });
  try { mapController.initialize(); }
  catch (error) {
    document.getElementById("map-mode-badge").textContent = "Map failed to load";
    document.getElementById("google-route-summary").textContent = error.message;
  }

  try {
    const bundle = await loadCampusBundle();
    state.bundle = bundle;

    if (bundle.fromCache) {
      document.getElementById("offline-badge").classList.remove("hidden");
    }

    document.getElementById("info-campus-address").textContent =
      bundle.campus?.activeCampus?.address || "RNSIT Bengaluru";

    const cacheMeta = getCacheMeta();
    document.getElementById("setting-cache-status").textContent = cacheMeta
      ? `Cached at ${new Date(cacheMeta).toLocaleString()}`
      : "Not cached yet";

    populateCampusPicker(bundle.campus);
    mapController.setGraph(bundle.graph);
    populateRouteOrigins(bundle.graph);
    updateCanteenWidget(bundle.canteen);

    // Populate building dropdown in Floors screen
    const bldgSelect = document.getElementById("floor-building-select");
    bldgSelect.innerHTML = "";
    (bundle.graph?.buildings || []).forEach((b) => {
      const opt = document.createElement("option");
      opt.value = b.building_id;
      opt.textContent = b.building_name;
      bldgSelect.appendChild(opt);
    });
    if (bundle.graph?.buildings?.[0]?.number_of_floors > 0) {
      await loadBuildingFloors(bundle.graph.buildings[0].building_id);
    }

    // Populate QR sample buttons
    const qrSamples = document.getElementById("qr-sample-buttons");
    qrSamples.innerHTML = "";
    bundle.checkpoints.forEach((cp) => {
      const btn = document.createElement("button");
      btn.className = "filter-chip";
      btn.textContent = cp.checkpoint_id;
      btn.addEventListener("click", () => {
        document.getElementById("qr-manual-input").value = cp.checkpoint_id;
        submitQrCode(cp.checkpoint_id);
      });
      qrSamples.appendChild(btn);
    });

    // Populate Popular RNSIT Destinations
    const popularRes = await searchDestinations("", "", 50);
    renderRouteDestinations(popularRes.results || []);
    renderDestinationCards(
      document.getElementById("popular-destinations"),
      (popularRes.results || []).slice(0, 6)
    );
    renderRecentDestinations();
    await runSearch();
  } catch (err) {
    console.error("Bootstrap error:", err);
  }

  await refreshPositionStatus();
  connectCanteenSocket(updateCanteenWidget);

  // Navigation event bindings
  document.querySelectorAll("[data-nav]").forEach((el) => {
    el.addEventListener("click", () => showScreen(el.dataset.nav));
  });

  document.getElementById("brand-home-trigger").addEventListener("click", () => showScreen("screen-home"));
  document.getElementById("pos-status-pill").addEventListener("click", () => showScreen("screen-positioning"));
  document.getElementById("btn-open-settings").addEventListener("click", () => showScreen("screen-settings"));

  document.getElementById("btn-splash-start").addEventListener("click", () => {
    localStorage.setItem("scn_onboarded", "1");
    document.getElementById("screen-splash").classList.add("hidden");
  });
  document.getElementById("btn-splash-info").addEventListener("click", () => {
    localStorage.setItem("scn_onboarded", "1");
    document.getElementById("screen-splash").classList.add("hidden");
    showScreen("screen-info");
  });
  document.getElementById("btn-replay-splash").addEventListener("click", () => {
    document.getElementById("screen-splash").classList.remove("hidden");
  });

  // Home actions
  document.getElementById("btn-home-search").addEventListener("click", () => {
    document.getElementById("search-input").value =
      document.getElementById("home-search-input").value;
    showScreen("screen-search");
    runSearch();
  });
  document.getElementById("home-search-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter") document.getElementById("btn-home-search").click();
  });

  document.getElementById("btn-nav-canteen").addEventListener("click", () =>
    startNavigationTo({
      type: "building",
      buildingId: "bldg-canteen",
      title: "Campus Canteen & Cafeteria",
      subtitle: "CANT",
    })
  );

  document.getElementById("btn-clear-recent").addEventListener("click", () => {
    localStorage.removeItem(RECENT_KEY);
    renderRecentDestinations();
  });

  const handleGpsRequest = async () => {
    try {
      const res = await requestBrowserGps();
      renderPositioningUI({ position: res.position, cors: state.positionStatus?.cors });
      const originSelect = document.getElementById("route-origin-select");
      if (originSelect) originSelect.value = "current";
      document.getElementById("route-planner-status").textContent = "Current location ready as your starting point.";
      return res;
    } catch (err) {
      document.getElementById("route-planner-status").textContent = `Location unavailable: ${err.message}. Choose a campus starting point instead.`;
      return null;
    }
  };
  document.getElementById("btn-home-gps").addEventListener("click", handleGpsRequest);
  document.getElementById("btn-pos-refresh-gps").addEventListener("click", handleGpsRequest);
  document.getElementById("btn-pos-refresh-status").addEventListener("click", refreshPositionStatus);

  document.getElementById("btn-route-current-location").addEventListener("click", handleGpsRequest);
  document.getElementById("route-origin-select").addEventListener("change", () => {
    document.getElementById("route-planner-status").textContent = "";
  });
  document.getElementById("btn-route-plan").addEventListener("click", planRouteFromForm);
  document.getElementById("route-destination-input").addEventListener("input", (event) => {
    clearTimeout(state.destinationSearchTimer);
    const query = event.target.value.trim();
    if (!query) return;
    state.destinationSearchTimer = setTimeout(async () => {
      try {
        const result = await searchDestinations(query, "", 50);
        renderRouteDestinations(result.results || []);
      } catch (err) {
        document.getElementById("route-planner-status").textContent = `Search unavailable: ${err.message}`;
      }
    }, 220);
  });
  document.getElementById("route-destination-input").addEventListener("keydown", (event) => {
    if (event.key === "Enter") planRouteFromForm();
  });

  // Map actions
  document.getElementById("btn-map-center").addEventListener("click", () => mapController?.centerCampus());
  document.getElementById("btn-map-indoor").addEventListener("click", () => showScreen("screen-floors"));
  document.getElementById("btn-map-location").addEventListener("click", () => mapController?.startLocationWatch());
  document.getElementById("btn-route-google").addEventListener("click", () => mapController?.startNavigation());

  // Search actions
  document.getElementById("btn-exec-search").addEventListener("click", runSearch);
  document.getElementById("search-input").addEventListener("input", runSearch);
  document.querySelectorAll("#search-category-chips .filter-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      document.querySelectorAll("#search-category-chips .filter-chip").forEach((c) => c.classList.remove("active"));
      chip.classList.add("active");
      state.searchCategory = chip.dataset.cat || "";
      runSearch();
    });
  });

  // Floor selector
  document.getElementById("floor-building-select").addEventListener("change", (e) => {
    loadBuildingFloors(e.target.value);
  });

  // Active Navigation actions
  document.getElementById("btn-nav-prev-step").addEventListener("click", () => {
    state.currentStepIdx = Math.max(0, state.currentStepIdx - 1);
    const step = state.activeRoutePayload?.route?.instructions?.[state.currentStepIdx];
    state.routeMode = step?.floorId ? "indoor" : "outdoor";
    renderActiveNavigation();
    renderRouteContext();
  });
  document.getElementById("btn-nav-next-step").addEventListener("click", () => {
    const maxIdx = (state.activeRoutePayload?.route?.instructions?.length || 1) - 1;
    state.currentStepIdx = Math.min(maxIdx, state.currentStepIdx + 1);
    const step = state.activeRoutePayload?.route?.instructions?.[state.currentStepIdx];
    state.routeMode = step?.floorId ? "indoor" : "outdoor";
    renderActiveNavigation();
    renderRouteContext();
  });
  document.getElementById("btn-nav-recalc").addEventListener("click", recalculateActiveRoute);
  document.getElementById("nav-accessible-toggle").addEventListener("change", recalculateActiveRoute);
  document.getElementById("btn-nav-alternatives").addEventListener("click", () => showScreen("screen-alternatives"));
  document.getElementById("btn-nav-qr").addEventListener("click", () => showScreen("screen-qr"));

  document.querySelectorAll("[data-route-mode]").forEach((button) => {
    button.addEventListener("click", () => {
      state.routeMode = button.dataset.routeMode;
      renderRouteContext();
    });
  });
  document.getElementById("btn-route-open-map").addEventListener("click", () => showScreen("screen-map"));

  // QR actions
  document.getElementById("btn-qr-start-cam").addEventListener("click", startQrCamera);
  document.getElementById("btn-qr-stop-cam").addEventListener("click", stopQrCamera);
  document.getElementById("btn-qr-validate").addEventListener("click", () => {
    submitQrCode(document.getElementById("qr-manual-input").value);
  });

  // Settings
  document.getElementById("setting-accessible").addEventListener("change", (e) => {
    state.prefs.accessibleOnly = e.target.checked;
    localStorage.setItem(PREFS_KEY, JSON.stringify(state.prefs));
  });
  document.getElementById("setting-algorithm").addEventListener("change", (e) => {
    state.prefs.algorithm = e.target.value;
    localStorage.setItem(PREFS_KEY, JSON.stringify(state.prefs));
  });
  document.getElementById("btn-refresh-cache").addEventListener("click", async () => {
    const b = await loadCampusBundle();
    document.getElementById("setting-cache-status").textContent = `Cached at ${new Date(b.cachedAt).toLocaleString()}`;
  });

  // Emergency exit
  document.getElementById("btn-emergency-exit").addEventListener("click", async () => {
    const res = await queryAssistant("Show emergency exit", state.positionStatus?.position?.node_id || "node-cse-f0-qr");
    if (res.routeResult?.ok) {
      applyRoutePayload(res.routeResult);
      showScreen("screen-navigation");
    }
  });

  // Assistant drawer
  document.getElementById("btn-open-assistant").addEventListener("click", () => {
    document.getElementById("assistant-drawer").classList.remove("hidden");
  });
  document.getElementById("btn-close-assistant").addEventListener("click", () => {
    document.getElementById("assistant-drawer").classList.add("hidden");
  });
  document.getElementById("btn-assistant-send").addEventListener("click", () => {
    const inp = document.getElementById("assistant-input");
    const val = inp.value;
    inp.value = "";
    sendAssistantMessage(val);
  });
  document.getElementById("assistant-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter") document.getElementById("btn-assistant-send").click();
  });
  document.querySelectorAll(".assistant-prompt").forEach((btn) => {
    btn.addEventListener("click", () => sendAssistantMessage(btn.dataset.q));
  });
}

bootstrap();

