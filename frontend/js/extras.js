// A scanned QR poster opens /?campus=..&from=.. and sets the start point.
const params = new URLSearchParams(location.search);
const from = params.get("from");
if (from) {
  const campus = params.get("campus");
  if (campus && campus !== (localStorage.getItem("scn_campus_id") || "rnsit-bengaluru")) {
    localStorage.setItem("scn_campus_id", campus);
    location.reload();
  } else {
    let tries = 0;
    const timer = setInterval(() => {
      const select = document.getElementById("route-origin-select");
      const found = [...select.options].some((o) => o.value === from);
      const screen = document.getElementById("screen-navigation");
      // The menu buttons only work once the app has finished starting.
      if (found) document.querySelector('[data-nav="screen-navigation"]').click();
      if ((!found || !screen.classList.contains("active")) && (tries += 1) < 50) return;
      clearInterval(timer);
      if (!found) return;
      document.querySelector(".splash-overlay")?.classList.add("hidden");
      select.value = from;
      select.dispatchEvent(new Event("change"));
      history.replaceState(null, "", location.pathname);
    }, 200);
  }
}

// Voice guidance: speak one step, then the next only after its checkpoint is reached.
const steps = document.getElementById("nav-steps-list");
if (steps && "speechSynthesis" in window) {
  const ARRIVE_METRES = 12;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn btn-go";
  steps.before(button);
  let watch = null;
  let spoken = "";
  let points = new Map();

  const current = () => steps.querySelector(".active-step");
  const speak = () => {
    const li = current();
    if (watch === null || !li || li.firstChild.textContent === spoken) return;
    spoken = li.firstChild.textContent;
    let text = spoken.replace(/^\d+\.\s*/, "");
    const distance = li.lastChild.textContent.match(/^(\d+)m$/);
    if (distance && !/\d+ ?m\b/.test(text)) text += `. ${distance[1]} metres`;
    speechSynthesis.cancel();
    speechSynthesis.speak(new SpeechSynthesisUtterance(text.replace(/(\d) ?m\b/g, "$1 metres")));
  };

  // Move on when the phone is close to where the current step ends (outdoors only).
  const onPosition = ({ coords }) => {
    const point = points.get(current()?.dataset.nodeId);
    if (!point || coords.accuracy > 25) return;
    const north = (point[0] - coords.latitude) * 111320;
    const east = (point[1] - coords.longitude) * 111320 * Math.cos((coords.latitude * Math.PI) / 180);
    if (Math.hypot(north, east) <= ARRIVE_METRES && current().nextElementSibling) {
      document.getElementById("btn-nav-next-step").click();
    }
  };

  const stop = () => {
    if (watch !== null) navigator.geolocation.clearWatch(watch);
    watch = null;
    speechSynthesis.cancel();
    button.textContent = "Start voice guidance";
  };

  button.addEventListener("click", () => {
    if (watch !== null) return stop();
    button.textContent = "Stop voice guidance";
    spoken = "";
    watch = navigator.geolocation.watchPosition(onPosition, () => {}, { enableHighAccuracy: true });
    speak();
    const campus = encodeURIComponent(localStorage.getItem("scn_campus_id") || "rnsit-bengaluru");
    fetch(`/api/graph?campusId=${campus}`)
      .then((r) => r.json())
      .then((g) => { points = new Map(g.outdoorNodes.map((n) => [n.node_id, [n.latitude, n.longitude]])); })
      .catch(() => {});
  });
  new MutationObserver(speak).observe(steps, { childList: true });
  stop();
}
