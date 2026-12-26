const { describe, it, after } = require("node:test");
const assert = require("node:assert/strict");

const { createAppServer } = require("../backend/server");

describe("Backend REST API Integration", () => {
  const { server } = createAppServer({
    env: { ...process.env, ADMIN_API_TOKEN: "test-token" },
  });
  let baseUrl = "";

  const ready = new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });

  after(() => {
    server.close();
  });

  it("serves /health and preserves /scan enter/exit behavior with input validation", async () => {
    await ready;
    const h = await fetch(`${baseUrl}/health`);
    assert.equal(h.status, 200);
    const hJson = await h.json();
    assert.equal(hJson.status, "ok");
    assert.equal(hJson.campusLoaded, true);

    const badScan = await fetch(`${baseUrl}/scan`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: "   " }),
    });
    assert.equal(badScan.status, 400);

    const enter = await fetch(`${baseUrl}/scan`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: "STU-101" }),
    });
    assert.equal(enter.status, 200);
    const eJson = await enter.json();
    assert.equal(eJson.payload.action, "enter");
    assert.equal(eJson.payload.occupancy, 1);

    const exit = await fetch(`${baseUrl}/scan`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: "STU-101" }),
    });
    const xJson = await exit.json();
    assert.equal(xJson.payload.action, "exit");
    assert.equal(xJson.payload.occupancy, 0);
  });

  it("exposes campus, buildings, floors, search, route, QR, and assistant endpoints", async () => {
    await ready;

    const campus = await (await fetch(`${baseUrl}/api/campus`)).json();
    assert.equal(campus.activeCampus.campus_id, "rnsit-bengaluru");

    const search = await (await fetch(`${baseUrl}/api/search?q=301`)).json();
    assert.ok(search.results.length >= 1);
    assert.equal(search.results[0].roomId, "room-cse-301");

    const routeRes = await fetch(`${baseUrl}/api/navigation/route`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        startNodeId: "node-main-gate",
        roomId: "room-cse-301",
        includeAlternatives: true,
      }),
    });
    assert.equal(routeRes.status, 200);
    const routeJson = await routeRes.json();
    assert.equal(routeJson.ok, true);
    assert.equal(routeJson.route.floor, 2);

    const qrRes = await fetch(`${baseUrl}/api/checkpoints/validate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Session-Id": "api-test" },
      body: JSON.stringify({ code: "QR-CSE-F2-001" }),
    });
    assert.equal(qrRes.status, 200);
    const qrJson = await qrRes.json();
    assert.equal(qrJson.position.state, "INDOOR_QR");

    const assistantRes = await fetch(`${baseUrl}/api/assistant/query`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Session-Id": "api-test" },
      body: JSON.stringify({ query: "Find the closest accessible route to the library" }),
    });
    assert.equal(assistantRes.status, 200);
    const assistantJson = await assistantRes.json();
    assert.equal(assistantJson.ok, true);
    assert.equal(assistantJson.routeResult.route.accessibleOnly, true);
  });

  it("serves frontend navigation & preserved canteen assets and handles position, graph, CORS, and closure endpoints", async () => {
    await ready;

    for (const asset of [
      "/",
      "/canteen.html",
      "/css/nav.css",
      "/js/navApp.js",
      "/js/api.js",
      "/js/mapRenderer.js",
      "/js/positioningClient.js",
    ]) {
      const r = await fetch(`${baseUrl}${asset}`);
      assert.equal(r.status, 200, `Expected 200 for ${asset}`);
    }

    const graphRes = await (await fetch(`${baseUrl}/api/graph`)).json();
    assert.ok(graphRes.buildings.length >= 4);
    assert.ok(graphRes.outdoorNodes.length >= 5);

    const floorRes = await (await fetch(`${baseUrl}/api/floors/floor-cse-2/rooms`)).json();
    assert.ok(floorRes.rooms.some((r) => r.room_id === "room-cse-301"));

    const corsRes = await (await fetch(`${baseUrl}/api/cors/status`)).json();
    assert.equal(corsRes.rtkCapableRightNow, false);
    assert.equal(corsRes.ntrip.status, "NOT_CONFIGURED");

    const posBad = await fetch(`${baseUrl}/api/position`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Session-Id": "pos-test" },
      body: JSON.stringify({ latitude: 999, longitude: 77.5 }),
    });
    assert.equal(posBad.status, 400);

    const posOk = await fetch(`${baseUrl}/api/position`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Session-Id": "pos-test" },
      body: JSON.stringify({
        latitude: 12.90015,
        longitude: 77.51735,
        horizontal_accuracy: 7,
        source: "smartphone_gnss",
      }),
    });
    assert.equal(posOk.status, 200);
    const posJson = await posOk.json();
    assert.equal(posJson.position.state, "OUTDOOR_GNSS");

    const denied = await fetch(`${baseUrl}/api/closures`, { method: "POST" });
    assert.equal(denied.status, 401);

    const closureRes = await fetch(`${baseUrl}/api/closures`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-admin-token": "test-token" },
      body: JSON.stringify({ edge_id: "edge-plaza-admin", reason: "Test closure" }),
    });
    assert.equal(closureRes.status, 201);
    const closureJson = await closureRes.json();

    const delClosure = await fetch(
      `${baseUrl}/api/closures/${closureJson.closure.closure_id}`,
      { method: "DELETE", headers: { "x-admin-token": "test-token" } }
    );
    assert.equal(delClosure.status, 200);
  });
});

