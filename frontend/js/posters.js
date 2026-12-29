const campus = localStorage.getItem("scn_campus_id") || "rnsit-bengaluru";
const base = document.getElementById("base");
const list = document.getElementById("posters");
const status = document.getElementById("status");
base.value = location.origin;
let nodes = [];

function el(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function render() {
  status.textContent = /localhost|127\.0\.0\.1/.test(base.value)
    ? "Phones cannot open a localhost address. Enter your public HTTPS address before printing."
    : `${nodes.length} posters`;
  list.replaceChildren(...nodes.map((n) => {
    const qr = qrcode(0, "M");
    qr.addData(`${base.value.replace(/\/$/, "")}/?campus=${encodeURIComponent(campus)}&from=${encodeURIComponent(n.node_id)}`);
    qr.make();
    const card = el("section", "");
    card.className = "poster";
    const img = document.createElement("img");
    img.src = qr.createDataURL(8);
    img.alt = `QR code for ${n.label}`;
    card.append(el("h2", "You are here"), el("p", n.label), img, el("p", "Scan to get directions"));
    return card;
  }));
}

base.addEventListener("input", render);
document.getElementById("print").addEventListener("click", () => window.print());
fetch(`/api/graph?campusId=${encodeURIComponent(campus)}`)
  .then((r) => r.json())
  .then((graph) => {
    nodes = graph.outdoorNodes.filter((n) => ["campus_gate", "building_entrance"].includes(n.node_type));
    render();
  })
  .catch(() => { status.textContent = "Could not load the campus."; });
