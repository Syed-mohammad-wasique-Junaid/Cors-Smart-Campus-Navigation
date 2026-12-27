const KEY = "accuracy_runs";
const $ = (id) => document.getElementById(id);
let runs = [];
try { runs = JSON.parse(localStorage.getItem(KEY)) || []; } catch { runs = []; }

// Haversine distance in metres.
function metres(aLat, aLon, bLat, bLon) {
  const r = Math.PI / 180;
  const h = Math.sin(((bLat - aLat) * r) / 2) ** 2 +
    Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(((bLon - aLon) * r) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
}

function stats(run) {
  const errors = run.samples.map((s) => metres(run.lat, run.lon, s.lat, s.lon)).sort((a, b) => a - b);
  return {
    mean: errors.reduce((a, b) => a + b, 0) / errors.length,
    p95: errors[Math.ceil(errors.length * 0.95) - 1],
  };
}

function render() {
  $("rows").replaceChildren(...runs.map((run) => {
    const { mean, p95 } = stats(run);
    const tr = document.createElement("tr");
    for (const value of [run.name, run.method, run.samples.length, mean.toFixed(2), p95.toFixed(2)]) {
      tr.insertCell().textContent = value;
    }
    return tr;
  }));
}

$("record").addEventListener("click", () => {
  const lat = Number($("lat").value.trim() || NaN);
  const lon = Number($("lon").value.trim() || NaN);
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) {
    $("status").textContent = "Enter the true latitude and longitude first.";
    return;
  }
  if (!navigator.geolocation) {
    $("status").textContent = "Location needs HTTPS or localhost.";
    return;
  }
  const run = { name: $("name").value || "Point", method: $("method").value, lat, lon, samples: [] };
  $("record").disabled = true;
  const finish = (message) => {
    navigator.geolocation.clearWatch(watch);
    clearTimeout(timer);
    $("record").disabled = false;
    if (run.samples.length) {
      runs.push(run);
      try { localStorage.setItem(KEY, JSON.stringify(runs)); } catch { message += " Could not save; download the CSV now."; }
      render();
    }
    $("status").textContent = message;
  };
  const watch = navigator.geolocation.watchPosition(
    (p) => {
      if (run.samples.length >= 20) return;
      run.samples.push({ lat: p.coords.latitude, lon: p.coords.longitude, reported: p.coords.accuracy, time: new Date(p.timestamp).toISOString() });
      $("status").textContent = `${run.samples.length} of 20 readings`;
      if (run.samples.length === 20) setTimeout(() => finish("Saved."), 0);
    },
    (e) => {
      // Only a refused permission is final; a brief loss of signal can recover.
      if (e.code === 1) finish("Allow location access, then try again.");
      else $("status").textContent = `Waiting for location (${run.samples.length} of 20 readings)`;
    },
    { enableHighAccuracy: true, maximumAge: 0 }
  );
  // Some devices report only when the position changes.
  const timer = setTimeout(() => finish(`Stopped after 60 seconds with ${run.samples.length} readings.`), 60000);
});

$("export").addEventListener("click", () => {
  const quote = (v) => `"${String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
  const lines = ["point,method,true_lat,true_lon,lat,lon,error_m,reported_accuracy_m,time"];
  for (const run of runs) {
    for (const s of run.samples) {
      lines.push([quote(run.name), quote(run.method), run.lat, run.lon, s.lat, s.lon,
        metres(run.lat, run.lon, s.lat, s.lon).toFixed(3), s.reported, s.time].join(","));
    }
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
  link.download = "accuracy-results.csv";
  link.click();
});

$("clear").addEventListener("click", () => {
  if (!confirm("Delete all saved results?")) return;
  runs = [];
  localStorage.removeItem(KEY);
  render();
});

render();
