if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").then(async () => {
  await navigator.serviceWorker.ready;
  // Save the selected college's data for offline use.
  const id = encodeURIComponent(localStorage.getItem("scn_campus_id") || "rnsit-bengaluru");
  for (const path of ["campus", "graph", "checkpoints"]) fetch(`/api/${path}?campusId=${id}`).catch(() => {});
});
