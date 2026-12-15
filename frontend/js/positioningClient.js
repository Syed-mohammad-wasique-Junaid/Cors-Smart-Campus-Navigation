import { postPosition, getPositioningStatus } from "./api.js";

export function requestBrowserGps() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("Browser Geolocation API is not supported."));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (geo) => {
        try {
          const payload = {
            latitude: geo.coords.latitude,
            longitude: geo.coords.longitude,
            altitude: geo.coords.altitude,
            horizontal_accuracy: geo.coords.accuracy,
            source: "smartphone_gnss",
            timestamp: new Date(geo.timestamp || Date.now()).toISOString(),
          };
          const res = await postPosition(payload);
          resolve(res);
        } catch (err) {
          reject(err);
        }
      },
      (err) => {
        reject(new Error(err.message || "Geolocation permission denied or unavailable."));
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 15000,
      }
    );
  });
}

export async function fetchStatusBundle() {
  return getPositioningStatus();
}

export function connectCanteenSocket(onStats) {
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  try {
    const ws = new WebSocket(`${proto}//${window.location.host}`);
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if ((msg.type === "init" || msg.type === "stats") && msg.payload) {
          onStats(msg.payload);
        }
      } catch {
        // Ignore malformed messages
      }
    };
    return ws;
  } catch {
    return null;
  }
}

