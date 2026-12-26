const SELECTED_KEY = "scn_campus_id";
export const campusId = localStorage.getItem(SELECTED_KEY) || "rnsit-bengaluru";
const CACHE_KEY = `scn_campus_cache_v1_${campusId}`;

export function selectCampus(id) {
  localStorage.setItem(SELECTED_KEY, id);
  location.reload();
}

function getSessionId() {
  let id = localStorage.getItem("scn_session_id");
  if (!id) {
    id = `sess-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem("scn_session_id", id);
  }
  return id;
}

async function apiFetch(path, options = {}) {
  const headers = {
    "Content-Type": "application/json",
    "X-Session-Id": `${getSessionId()}-${campusId}`.slice(0, 64),
    ...(options.headers || {}),
  };

  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export async function loadCampusBundle() {
  try {
    const [campus, graph, checkpoints, canteen] = await Promise.all([
      apiFetch(`/api/campus?campusId=${encodeURIComponent(campusId)}`),
      apiFetch(`/api/graph?campusId=${encodeURIComponent(campusId)}`),
      apiFetch(`/api/checkpoints?campusId=${encodeURIComponent(campusId)}`),
      apiFetch("/api/canteen/status"),
    ]);
    const bundle = {
      campus,
      graph,
      checkpoints: checkpoints.checkpoints || [],
      canteen,
      cachedAt: new Date().toISOString(),
      fromCache: false,
    };
    localStorage.setItem(CACHE_KEY, JSON.stringify(bundle));
    return bundle;
  } catch (err) {
    const cached = localStorage.getItem(CACHE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      return { ...parsed, fromCache: true };
    }
    throw err;
  }
}

export function getCacheMeta() {
  const raw = localStorage.getItem(CACHE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed.cachedAt || null;
  } catch {
    return null;
  }
}

export function searchDestinations(q, category = "", limit = 20) {
  const params = new URLSearchParams({ campusId });
  if (q) params.set("q", q);
  if (category) params.set("category", category);
  params.set("limit", String(limit));
  return apiFetch(`/api/search?${params.toString()}`);
}

export function getBuildingDetails(buildingId) {
  return apiFetch(`/api/buildings/${encodeURIComponent(buildingId)}`);
}

export function getFloorDetails(floorId) {
  return apiFetch(`/api/floors/${encodeURIComponent(floorId)}/rooms`);
}

export function calculateRoute(payload) {
  return apiFetch("/api/navigation/route", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function postPosition(payload) {
  return apiFetch("/api/position", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getPositioningStatus() {
  return apiFetch("/api/positioning/status");
}

export function validateQrCheckpoint(code, expectedFloorId = null) {
  return apiFetch("/api/checkpoints/validate", {
    method: "POST",
    body: JSON.stringify({ code, expectedFloorId }),
  });
}

export function queryAssistant(query, startNodeId = null) {
  return apiFetch("/api/assistant/query", {
    method: "POST",
    body: JSON.stringify({ query, startNodeId, campusId }),
  });
}

