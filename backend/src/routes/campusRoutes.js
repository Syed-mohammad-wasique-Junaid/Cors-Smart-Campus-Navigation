const express = require("express");

function createCampusRouter({
  repo,
  navigationEngine,
  searchService,
  positioningEngine,
  qrService,
  corsService,
  assistantService,
  getCanteenStats,
  env = process.env,
}) {
  const router = express.Router();

  const getSessionId = (req) =>
    String(
      req.headers["x-session-id"] ||
        req.body?.sessionId ||
        req.query?.sessionId ||
        "default"
    ).slice(0, 64);

  // The college named in ?campusId=, or the default one.
  const pickCampus = (id) => repo.getCampus(String(id || "")) || repo.getCampus();

  router.get("/campus", (req, res) => {
    const campuses = repo.getCampuses();
    const primary = pickCampus(req.query.campusId);
    const id = primary.campus_id;
    const buildingIds = new Set(repo.getBuildings(id).map((b) => b.building_id));
    const inCampus = (item) => buildingIds.has(item.building_id);
    res.json({
      campuses,
      activeCampus: primary,
      counts: {
        buildings: buildingIds.size,
        floors: repo.data.floors.filter(inCampus).length,
        rooms: repo.getAllRooms().filter(inCampus).length,
        nodes: repo.getNodes(id).length,
        edges: repo.getEdges(id).length,
        qrCheckpoints: repo.getCheckpoints().filter((q) => q.campus_id === id).length,
      },
    });
  });

  router.get("/buildings", (req, res) => {
    const campusId = req.query.campusId ? String(req.query.campusId) : null;
    res.json({ buildings: repo.getBuildings(campusId) });
  });

  router.get("/buildings/:id", (req, res) => {
    const building = repo.getBuilding(req.params.id);
    if (!building) {
      return res.status(404).json({ error: "Building not found." });
    }
    const floors = repo.getFloorsByBuilding(building.building_id);
    const rooms = repo.getRoomsByBuilding(building.building_id);
    return res.json({ building, floors, rooms });
  });

  router.get("/buildings/:id/floors", (req, res) => {
    const building = repo.getBuilding(req.params.id);
    if (!building) {
      return res.status(404).json({ error: "Building not found." });
    }
    return res.json({
      building,
      floors: repo.getFloorsByBuilding(building.building_id),
    });
  });

  router.get("/floors/:id/rooms", (req, res) => {
    const floor = repo.getFloor(req.params.id);
    if (!floor) {
      return res.status(404).json({ error: "Floor not found." });
    }
    const building = repo.getBuilding(floor.building_id);
    return res.json({
      floor,
      building,
      rooms: repo.getRoomsByFloor(floor.floor_id),
      nodes: repo.getNodesByFloor(floor.floor_id),
      edges: repo.getEdgesByFloor(floor.floor_id),
    });
  });

  router.get("/graph", (req, res) => {
    const campus = pickCampus(req.query.campusId);
    const id = campus.campus_id;
    const outdoorNodes = repo
      .getNodes(id)
      .filter(
        (n) =>
          n.floor_id === null ||
          n.node_type === "building_entrance" ||
          n.node_type === "ramp"
      );
    const outdoorNodeIds = new Set(outdoorNodes.map((n) => n.node_id));
    const outdoorEdges = repo
      .getEdges(id)
      .filter(
        (e) =>
          outdoorNodeIds.has(e.source_node_id) &&
          outdoorNodeIds.has(e.destination_node_id)
      );

    res.json({
      campus,
      buildings: repo.getBuildings(id),
      outdoorNodes,
      outdoorEdges,
      closures: repo.getClosures().filter((c) => c.active),
    });
  });

  router.get("/search", (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q : "";
    const category =
      typeof req.query.category === "string" && req.query.category.trim()
        ? req.query.category.trim()
        : null;
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
    const results = searchService.search(q, {
      category,
      limit,
      campusId: pickCampus(req.query.campusId).campus_id,
    });
    res.json({ query: q, category, count: results.length, results });
  });

  router.post("/navigation/route", (req, res) => {
    const body = req.body || {};
    const {
      startNodeId,
      startCoordinates,
      roomId,
      buildingId,
      destinationNodeId,
      accessibleOnly,
      algorithm,
      optimizeBy,
      includeAlternatives,
      emergencyMode,
    } = body;

    if (!roomId && !buildingId && !destinationNodeId) {
      return res.status(400).json({
        error: "Specify one of roomId, buildingId, or destinationNodeId.",
      });
    }

    if (
      startCoordinates &&
      (typeof startCoordinates.latitude !== "number" ||
        typeof startCoordinates.longitude !== "number")
    ) {
      return res.status(400).json({
        error: "startCoordinates must include numeric latitude and longitude.",
      });
    }

    const result = navigationEngine.calculateRoute({
      startNodeId: startNodeId || null,
      startCoordinates: startCoordinates || null,
      destination: {
        roomId: roomId || null,
        buildingId: buildingId || null,
        nodeId: destinationNodeId || null,
      },
      options: {
        accessibleOnly: Boolean(accessibleOnly),
        algorithm: algorithm === "dijkstra" ? "dijkstra" : "astar",
        optimizeBy: optimizeBy === "time" ? "time" : "distance",
        includeAlternatives: Boolean(includeAlternatives),
        emergencyMode: Boolean(emergencyMode),
      },
    });

    if (!result.ok) {
      return res.status(result.code || 400).json({ error: result.error });
    }

    return res.json(result);
  });

  router.post("/position", (req, res) => {
    const sessionId = getSessionId(req);
    const result = positioningEngine.updatePosition(sessionId, req.body || {});
    if (!result.accepted) {
      return res.status(400).json({
        accepted: false,
        error: result.reason,
        position: result.position,
      });
    }
    return res.json(result);
  });

  router.get("/positioning/status", (req, res) => {
    const sessionId = getSessionId(req);
    res.json(positioningEngine.getStatus(sessionId));
  });

  router.get("/checkpoints", (req, res) => {
    const id = pickCampus(req.query.campusId).campus_id;
    res.json({ checkpoints: repo.getCheckpoints().filter((q) => q.campus_id === id) });
  });

  router.post("/checkpoints/validate", (req, res) => {
    const sessionId = getSessionId(req);
    const rawCode = req.body?.code || req.body?.checkpointId || "";
    const expectedFloorId = req.body?.expectedFloorId || null;

    const result = qrService.validateAndApply({
      rawCode: String(rawCode),
      sessionId,
      expectedFloorId,
    });

    if (!result.ok) {
      return res.status(result.code || 400).json({ error: result.error });
    }

    return res.json(result);
  });

  router.get("/closures", (req, res) => {
    res.json({ closures: repo.getClosures() });
  });

  router.post("/closures", (req, res) => {
    const requiredToken = env.ADMIN_API_TOKEN;
    if (!requiredToken || req.headers["x-admin-token"] !== requiredToken) {
      return res.status(401).json({ error: "Unauthorized admin token." });
    }
    const { edge_id, reason, ends_at } = req.body || {};
    if (!edge_id || typeof edge_id !== "string") {
      return res.status(400).json({ error: "edge_id is required." });
    }
    const created = repo.addClosure({ edge_id, reason, ends_at });
    if (!created) {
      return res.status(404).json({ error: `Unknown edge_id: ${edge_id}` });
    }
    return res.status(201).json({ closure: created });
  });

  router.delete("/closures/:id", (req, res) => {
    const requiredToken = env.ADMIN_API_TOKEN;
    if (!requiredToken || req.headers["x-admin-token"] !== requiredToken) {
      return res.status(401).json({ error: "Unauthorized admin token." });
    }
    const updated = repo.deactivateClosure(req.params.id);
    if (!updated) {
      return res.status(404).json({ error: "Closure not found." });
    }
    return res.json({ closure: updated });
  });

  router.post("/assistant/query", (req, res) => {
    const sessionId = getSessionId(req);
    const result = assistantService.handleQuery({
      query: req.body?.query,
      sessionId,
      startNodeId: req.body?.startNodeId || null,
      campusId: pickCampus(req.body?.campusId).campus_id,
    });
    if (!result.ok) {
      return res.status(result.code || 400).json({ error: result.error });
    }
    return res.json(result);
  });

  router.get("/canteen/status", (req, res) => {
    res.json(getCanteenStats());
  });

  router.get("/cors/status", (req, res) => {
    res.json(corsService.getStatus());
  });

  return router;
}

module.exports = { createCampusRouter };

