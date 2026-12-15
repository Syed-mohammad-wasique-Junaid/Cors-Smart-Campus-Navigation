const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const { CampusRepository } = require("../backend/src/repositories/campusRepository");
const { NavigationEngine } = require("../backend/src/services/navigationEngine");
const { SearchService } = require("../backend/src/services/searchService");

describe("Deterministic NavigationEngine & SearchService", () => {
  it("calculates same-floor indoor route to Room 301", () => {
    const repo = new CampusRepository();
    const nav = new NavigationEngine(repo);

    const res = nav.calculateRoute({
      startNodeId: "node-cse-f2-qr",
      destination: { roomId: "room-cse-301" },
    });

    assert.equal(res.ok, true);
    assert.equal(res.route.destination, "Room 301");
    assert.equal(res.route.floor, 2);
    assert.equal(res.route.distance, 22);
    assert.equal(res.route.instructions.at(-1).type, "arrive");
  });

  it("calculates full outdoor-to-indoor multi-floor route from Main Gate to Room 301", () => {
    const repo = new CampusRepository();
    const nav = new NavigationEngine(repo);

    const res = nav.calculateRoute({
      startNodeId: "node-main-gate",
      destination: { roomId: "room-cse-301" },
      options: { includeAlternatives: true },
    });

    assert.equal(res.ok, true);
    const types = res.route.instructions.map((s) => s.type);
    assert.ok(types.includes("enter_building"), "should include building entrance step");
    assert.ok(
      types.includes("stairs") || types.includes("elevator"),
      "should include vertical transition"
    );
    assert.equal(types.at(-1), "arrive");
    assert.ok(res.alternatives.length >= 1, "should generate at least one alternative route");
  });

  it("avoids stairs and uses ramp/elevator when accessibleOnly=true", () => {
    const repo = new CampusRepository();
    const nav = new NavigationEngine(repo);

    const res = nav.calculateRoute({
      startNodeId: "node-main-gate",
      destination: { roomId: "room-cse-301" },
      options: { accessibleOnly: true },
    });

    assert.equal(res.ok, true);
    const hasStairs = res.route.instructions.some(
      (s) => s.type === "stairs" || s.movementType === "staircase"
    );
    assert.equal(hasStairs, false);
    assert.ok(
      res.route.instructions.some((s) => s.type === "elevator"),
      "accessible route to 2nd floor must use elevator"
    );
  });

  it("matches Dijkstra and A* total distance", () => {
    const repo = new CampusRepository();
    const nav = new NavigationEngine(repo);

    const astar = nav.calculateRoute({
      startNodeId: "node-main-gate",
      destination: { roomId: "room-lib-digital" },
      options: { algorithm: "astar" },
    });
    const dijkstra = nav.calculateRoute({
      startNodeId: "node-main-gate",
      destination: { roomId: "room-lib-digital" },
      options: { algorithm: "dijkstra" },
    });

    assert.equal(astar.ok, true);
    assert.equal(dijkstra.ok, true);
    assert.equal(astar.route.distance, dijkstra.route.distance);
  });

  it("respects temporary route closures and restricted emergency edges", () => {
    const repo = new CampusRepository();
    const nav = new NavigationEngine(repo);

    // Emergency exit is unreachable without emergencyMode
    const denied = nav.calculateRoute({
      startNodeId: "node-cse-f0-elev",
      destination: { nodeId: "node-cse-f0-exit-e" },
      options: { emergencyMode: false },
    });
    assert.equal(denied.ok, false);

    // Allowed with emergencyMode=true
    const allowed = nav.calculateRoute({
      startNodeId: "node-cse-f0-elev",
      destination: { nodeId: "node-cse-f0-exit-e" },
      options: { emergencyMode: true },
    });
    assert.equal(allowed.ok, true);

    // Closing gate-plaza forces route to fail from main-gate to admin since no other exit from gate
    repo.addClosure({ edge_id: "edge-gate-plaza", reason: "Maintenance" });
    const blocked = nav.calculateRoute({
      startNodeId: "node-main-gate",
      destination: { roomId: "room-admin-office" },
    });
    assert.equal(blocked.ok, false);
  });

  it("supports alias and partial search across rooms and buildings", () => {
    const repo = new CampusRepository();
    const search = new SearchService(repo);

    const res301 = search.search("301");
    assert.equal(res301[0].roomId, "room-cse-301");

    const resAlias = search.search("admissions");
    assert.equal(resAlias[0].roomId, "room-admin-office");

    const resLab = search.search("computer laboratory");
    assert.ok(resLab.some((r) => r.category === "computer_lab"));
  });
});

