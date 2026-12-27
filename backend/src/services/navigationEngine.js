const { haversineMeters, isValidCoordinate } = require("../utils/geo");

const MAX_TRAVERSAL_SPEED_MPS = 2.0; // Upper bound for admissible time heuristic

class NavigationEngine {
  constructor(repository) {
    this.repo = repository;
  }

  /**
   * Resolves a target descriptor (roomId, buildingId, or nodeId) to a destination node and metadata.
   */
  resolveDestination({ roomId, buildingId, nodeId }) {
    if (roomId) {
      const room = this.repo.getRoom(roomId);
      if (!room) return null;
      const node = this.repo.getNode(room.location_node_id);
      const building = this.repo.getBuilding(room.building_id);
      const floor = this.repo.getFloor(room.floor_id);
      return {
        kind: "room",
        room,
        building,
        floor,
        node,
        displayName: `${room.room_name} (${room.room_number})`,
      };
    }

    if (buildingId) {
      const building = this.repo.getBuilding(buildingId);
      if (!building || !building.entrance_location?.node_id) return null;
      const node = this.repo.getNode(building.entrance_location.node_id);
      const floor = node?.floor_id ? this.repo.getFloor(node.floor_id) : null;
      return {
        kind: "building",
        room: null,
        building,
        floor,
        node,
        displayName: building.building_name,
      };
    }

    if (nodeId) {
      const node = this.repo.getNode(nodeId);
      if (!node) return null;
      const building = node.building_id ? this.repo.getBuilding(node.building_id) : null;
      const floor = node.floor_id ? this.repo.getFloor(node.floor_id) : null;
      return {
        kind: "node",
        room: null,
        building,
        floor,
        node,
        displayName: node.label,
      };
    }

    return null;
  }

  /**
   * Finds the closest outdoor navigable node to a WGS84 coordinate.
   */
  findNearestOutdoorNode(latitude, longitude, maxSnapMeters = 1500, campusId = null) {
    if (!isValidCoordinate(latitude, longitude)) return null;
    const outdoorTypes = new Set([
      "campus_gate",
      "outdoor_junction",
      "parking_area",
      "building_entrance",
      "ramp",
    ]);

    let best = null;
    let bestDist = Infinity;

    for (const node of this.repo.getNodes(campusId)) {
      if (!outdoorTypes.has(node.node_type)) continue;
      if (!isValidCoordinate(node.latitude, node.longitude)) continue;
      const dist = haversineMeters(latitude, longitude, node.latitude, node.longitude);
      if (dist < bestDist) {
        bestDist = dist;
        best = node;
      }
    }

    if (!best) return null;
    return {
      node: best,
      snapDistanceMeters: Math.round(bestDist * 10) / 10,
      withinCampusRange: bestDist <= maxSnapMeters,
    };
  }

  /**
   * Builds adjacency list filtering out closed/restricted/non-accessible edges.
   */
  buildAdjacency(options = {}, penalizedEdgeWeights = new Map()) {
    const {
      accessibleOnly = false,
      allowRestricted = false,
      emergencyMode = false,
      optimizeBy = "distance", // "distance" | "time"
    } = options;

    const closedEdges = this.repo.getActiveClosedEdgeIds();
    const adj = new Map();

    const addDirected = (fromId, toId, edge, baseWeight) => {
      const multiplier = penalizedEdgeWeights.get(edge.edge_id) || 1;
      if (!adj.has(fromId)) adj.set(fromId, []);
      adj.get(fromId).push({
        to: toId,
        edge,
        weight: baseWeight * multiplier,
      });
    };

    for (const edge of this.repo.getEdges()) {
      if (closedEdges.has(edge.edge_id)) continue;
      if (edge.restricted_status === "closed") continue;
      if (edge.restricted_status === "staff_only" && !allowRestricted) continue;
      if (edge.restricted_status === "emergency_only" && !emergencyMode) continue;

      if (
        accessibleOnly &&
        (edge.accessibility_status === "stairs_only" || edge.movement_type === "staircase")
      ) {
        continue;
      }

      const baseWeight =
        optimizeBy === "time" ? edge.estimated_travel_time : edge.distance;

      addDirected(edge.source_node_id, edge.destination_node_id, edge, baseWeight);
      if (edge.bidirectional !== false) {
        addDirected(edge.destination_node_id, edge.source_node_id, edge, baseWeight);
      }
    }

    return adj;
  }

  /**
   * Admissible heuristic between nodeA and nodeB.
   * For distance: Haversine meters (straight-line <= graph path length, assuming indoor nodes carry valid lat/lon or 0).
   * For time: Haversine meters / MAX_TRAVERSAL_SPEED_MPS.
   */
  heuristic(nodeA, nodeB, optimizeBy = "distance") {
    if (
      !nodeA ||
      !nodeB ||
      !isValidCoordinate(nodeA.latitude, nodeA.longitude) ||
      !isValidCoordinate(nodeB.latitude, nodeB.longitude)
    ) {
      return 0;
    }
    const dist = haversineMeters(
      nodeA.latitude,
      nodeA.longitude,
      nodeB.latitude,
      nodeB.longitude
    );
    // Floor plans use approximate coordinates; apply 0.85 safety factor to guarantee admissibility even with coordinate rounding
    const safeDist = Math.max(0, dist * 0.85);
    return optimizeBy === "time" ? safeDist / MAX_TRAVERSAL_SPEED_MPS : safeDist;
  }

  /**
   * Runs A* or Dijkstra on the campus graph.
   */
  findShortestPath(startNodeId, endNodeId, options = {}, penalizedEdgeWeights = new Map()) {
    const startNode = this.repo.getNode(startNodeId);
    const endNode = this.repo.getNode(endNodeId);
    if (!startNode || !endNode) {
      return null;
    }

    if (startNodeId === endNodeId) {
      return {
        nodes: [startNode],
        edges: [],
        totalDistance: 0,
        totalTimeSeconds: 0,
      };
    }

    const algorithm = options.algorithm === "dijkstra" ? "dijkstra" : "astar";
    const optimizeBy = options.optimizeBy === "time" ? "time" : "distance";
    const adj = this.buildAdjacency(options, penalizedEdgeWeights);

    const gScore = new Map([[startNodeId, 0]]);
    const fScore = new Map([
      [
        startNodeId,
        algorithm === "astar" ? this.heuristic(startNode, endNode, optimizeBy) : 0,
      ],
    ]);
    const cameFrom = new Map(); // nodeId -> { prevNodeId, edge }
    const openSet = new Set([startNodeId]);
    const closedSet = new Set();

    while (openSet.size > 0) {
      let currentId = null;
      let bestF = Infinity;
      for (const candidate of openSet) {
        const f = fScore.get(candidate) ?? Infinity;
        if (f < bestF) {
          bestF = f;
          currentId = candidate;
        }
      }

      if (currentId === endNodeId) {
        return this.reconstructPath(startNodeId, endNodeId, cameFrom);
      }

      openSet.delete(currentId);
      closedSet.add(currentId);

      const neighbors = adj.get(currentId) || [];
      for (const { to, edge, weight } of neighbors) {
        if (closedSet.has(to)) continue;
        const tentativeG = (gScore.get(currentId) ?? Infinity) + weight;

        if (tentativeG < (gScore.get(to) ?? Infinity)) {
          cameFrom.set(to, { prevNodeId: currentId, edge });
          gScore.set(to, tentativeG);
          const h =
            algorithm === "astar"
              ? this.heuristic(this.repo.getNode(to), endNode, optimizeBy)
              : 0;
          fScore.set(to, tentativeG + h);
          openSet.add(to);
        }
      }
    }

    return null;
  }

  reconstructPath(startNodeId, endNodeId, cameFrom) {
    const nodeIds = [endNodeId];
    const edges = [];
    let cursor = endNodeId;

    while (cursor !== startNodeId) {
      const step = cameFrom.get(cursor);
      if (!step) return null;
      edges.unshift(step.edge);
      nodeIds.unshift(step.prevNodeId);
      cursor = step.prevNodeId;
    }

    const nodes = nodeIds.map((id) => this.repo.getNode(id));
    const totalDistance = Math.round(
      edges.reduce((sum, e) => sum + e.distance, 0)
    );
    const totalTimeSeconds = Math.round(
      edges.reduce((sum, e) => sum + e.estimated_travel_time, 0)
    );

    return {
      nodes,
      edges,
      totalDistance,
      totalTimeSeconds,
    };
  }

  /**
   * Formats raw graph path into structured turn-by-turn instructions & geometry.
   */
  formatRouteResponse(pathResult, destinationMeta, options = {}) {
    const { nodes, edges, totalDistance, totalTimeSeconds } = pathResult;
    const instructions = [];

    if (edges.length === 0 && nodes.length === 1) {
      instructions.push({
        step: 1,
        type: "arrive",
        instruction: `You are already at ${destinationMeta.displayName}.`,
        nodeId: nodes[0].node_id,
        buildingId: nodes[0].building_id,
        floorId: nodes[0].floor_id,
        distance: 0,
        estimatedTimeSeconds: 0,
      });
    } else {
      let stepCounter = 1;

      for (let i = 0; i < edges.length; i++) {
        const edge = edges[i];
        const fromNode = nodes[i];
        const toNode = nodes[i + 1];
        const toBuilding = toNode.building_id
          ? this.repo.getBuilding(toNode.building_id)
          : null;
        const toFloor = toNode.floor_id ? this.repo.getFloor(toNode.floor_id) : null;

        let type = "walk";
        let text = `Proceed to ${toNode.label}`;

        if (
          fromNode.building_id === null &&
          toNode.building_id !== null &&
          toNode.node_type === "building_entrance"
        ) {
          type = "enter_building";
          text = `Enter ${toBuilding ? toBuilding.building_name : "building"} via ${toNode.label}`;
        } else if (
          fromNode.building_id === null &&
          toNode.building_id !== null &&
          toNode.node_type === "ramp"
        ) {
          type = "ramp";
          text = `Enter ${toBuilding ? toBuilding.building_name : "building"} using ${toNode.label}`;
        } else if (fromNode.building_id !== null && toNode.building_id === null) {
          type = "exit_building";
          text = `Exit building toward ${toNode.label}`;
        } else if (edge.movement_type === "staircase") {
          type = "stairs";
          text = `Take stairs to ${toFloor ? toFloor.floor_name : "next floor"}`;
        } else if (edge.movement_type === "elevator") {
          type = "elevator";
          text = `Take elevator to ${toFloor ? toFloor.floor_name : "target floor"}`;
        } else if (edge.movement_type === "ramp") {
          type = "ramp";
          text = `Use accessible ramp to ${toNode.label}`;
        } else if (toNode.node_type === "qr_checkpoint") {
          type = "scan_qr";
          text = `Pass ${toNode.label} (scan QR to verify indoor floor)`;
        } else if (edge.movement_type === "corridor") {
          type = "walk";
          text = `Follow corridor to ${toNode.label}`;
        } else {
          type = "walk";
          text = `Walk along pathway toward ${toNode.label}`;
        }

        // Collapse consecutive stairs/elevator transitions along the same vertical shaft
        const prev = instructions[instructions.length - 1];
        if (
          prev &&
          (type === "stairs" || type === "elevator") &&
          prev.type === type &&
          prev.buildingId === toNode.building_id
        ) {
          prev.instruction =
            type === "stairs"
              ? `Proceed via stairs to ${toFloor ? toFloor.floor_name : "destination floor"}`
              : `Proceed via elevator to ${toFloor ? toFloor.floor_name : "destination floor"}`;
          prev.distance += edge.distance;
          prev.estimatedTimeSeconds += edge.estimated_travel_time;
          prev.floorId = toNode.floor_id;
          prev.nodeId = toNode.node_id;
          continue;
        }

        // Join the many short pieces of an imported path into one step.
        if (type === "walk" && toNode.label === "Path junction") {
          text = "Follow the path";
          const last = instructions[instructions.length - 1];
          if (last && last.instruction.startsWith("Follow the path")) {
            last.distance += edge.distance;
            last.estimatedTimeSeconds += edge.estimated_travel_time;
            last.nodeId = toNode.node_id;
            last.instruction = `Follow the path for ${Math.round(last.distance)} m`;
            continue;
          }
        }

        instructions.push({
          step: stepCounter++,
          type,
          instruction: text,
          edgeId: edge.edge_id,
          nodeId: toNode.node_id,
          buildingId: toNode.building_id,
          floorId: toNode.floor_id,
          movementType: edge.movement_type,
          accessibilityStatus: edge.accessibility_status,
          distance: edge.distance,
          estimatedTimeSeconds: edge.estimated_travel_time,
        });
      }

      const lastNode = nodes[nodes.length - 1];
      instructions.push({
        step: stepCounter,
        type: "arrive",
        instruction: `Arrive at ${destinationMeta.displayName}.`,
        nodeId: lastNode.node_id,
        buildingId: lastNode.building_id,
        floorId: lastNode.floor_id,
        distance: 0,
        estimatedTimeSeconds: 0,
      });
    }

    const outdoorCoordinates = nodes
      .filter((n) => n.floor_id === null || n.node_type === "building_entrance" || n.node_type === "ramp")
      .filter((n) => isValidCoordinate(n.latitude, n.longitude))
      .map((n) => [n.longitude, n.latitude]);

    const indoorSegmentsByFloor = {};
    for (const node of nodes) {
      if (node.floor_id && Number.isFinite(node.indoor_x) && Number.isFinite(node.indoor_y)) {
        if (!indoorSegmentsByFloor[node.floor_id]) {
          indoorSegmentsByFloor[node.floor_id] = [];
        }
        indoorSegmentsByFloor[node.floor_id].push({
          nodeId: node.node_id,
          label: node.label,
          nodeType: node.node_type,
          x: node.indoor_x,
          y: node.indoor_y,
        });
      }
    }

    const qrCheckpointsOnRoute = nodes
      .filter((n) => n.node_type === "qr_checkpoint")
      .map((n) => ({
        nodeId: n.node_id,
        label: n.label,
        floorId: n.floor_id,
        buildingId: n.building_id,
      }));

    return {
      destination: destinationMeta.room
        ? destinationMeta.room.room_name
        : destinationMeta.displayName,
      roomNumber: destinationMeta.room ? destinationMeta.room.room_number : null,
      building: destinationMeta.building
        ? destinationMeta.building.building_name
        : null,
      buildingId: destinationMeta.building
        ? destinationMeta.building.building_id
        : null,
      floor: destinationMeta.floor ? destinationMeta.floor.floor_number : null,
      floorName: destinationMeta.floor ? destinationMeta.floor.floor_name : null,
      distance: totalDistance,
      estimatedTimeSeconds: totalTimeSeconds,
      estimatedTime: Math.max(1, Math.ceil(totalTimeSeconds / 60)),
      algorithm: options.algorithm === "dijkstra" ? "dijkstra" : "astar",
      accessibleOnly: Boolean(options.accessibleOnly),
      verificationNotice:
        "Contains sample_placeholder campus geometry pending verified RNSIT survey.",
      nodes: nodes.map((n) => ({
        node_id: n.node_id,
        node_type: n.node_type,
        label: n.label,
        building_id: n.building_id,
        floor_id: n.floor_id,
        latitude: n.latitude,
        longitude: n.longitude,
        indoor_x: n.indoor_x,
        indoor_y: n.indoor_y,
      })),
      outdoorCoordinates,
      indoorSegmentsByFloor,
      qrCheckpointsOnRoute,
      instructions,
    };
  }

  /**
   * Computes primary route and optional alternative routes.
   */
  calculateRoute({
    startNodeId,
    startCoordinates,
    destination,
    options = {},
  }) {
    let resolvedStartId = startNodeId;
    let snapInfo = null;

    if (!resolvedStartId && startCoordinates) {
      const snapped = this.findNearestOutdoorNode(
        startCoordinates.latitude,
        startCoordinates.longitude,
        1500,
        this.resolveDestination(destination || {})?.node?.campus_id || null
      );
      if (!snapped) {
        return { ok: false, error: "Could not resolve start position to a campus node.", code: 400 };
      }
      resolvedStartId = snapped.node.node_id;
      snapInfo = {
        snappedNodeId: snapped.node.node_id,
        snappedNodeLabel: snapped.node.label,
        snapDistanceMeters: snapped.snapDistanceMeters,
        withinCampusRange: snapped.withinCampusRange,
      };
    }

    if (!resolvedStartId) {
      return { ok: false, error: "Either startNodeId or valid startCoordinates is required.", code: 400 };
    }

    const startNode = this.repo.getNode(resolvedStartId);
    if (!startNode) {
      return { ok: false, error: `Unknown start node: ${resolvedStartId}`, code: 404 };
    }

    const destinationMeta = this.resolveDestination(destination || {});
    if (!destinationMeta || !destinationMeta.node) {
      return { ok: false, error: "Destination not found.", code: 404 };
    }

    const primaryPath = this.findShortestPath(
      resolvedStartId,
      destinationMeta.node.node_id,
      options
    );

    if (!primaryPath) {
      return {
        ok: false,
        error: options.accessibleOnly
          ? "No accessible route found to the destination under current closures."
          : "No navigable route found to the destination under current closures.",
        code: 404,
      };
    }

    const primaryRoute = this.formatRouteResponse(primaryPath, destinationMeta, options);
    const alternatives = [];

    if (options.includeAlternatives) {
      const seenKeys = new Set([
        primaryPath.nodes.map((n) => n.node_id).join("->"),
      ]);

      // Variant 1: Accessible alternative (if primary wasn't already accessibleOnly)
      if (!options.accessibleOnly) {
        const accPath = this.findShortestPath(
          resolvedStartId,
          destinationMeta.node.node_id,
          { ...options, accessibleOnly: true }
        );
        if (accPath) {
          const key = accPath.nodes.map((n) => n.node_id).join("->");
          if (!seenKeys.has(key)) {
            seenKeys.add(key);
            alternatives.push({
              label: "Accessible Route (No Stairs)",
              ...this.formatRouteResponse(accPath, destinationMeta, {
                ...options,
                accessibleOnly: true,
              }),
            });
          }
        }
      }

      // Variant 2: Penalize outdoor/vertical edges of primary path to discover an alternate path
      if (primaryPath.edges.length > 2) {
        const penalties = new Map();
        for (const e of primaryPath.edges) {
          penalties.set(e.edge_id, 2.5);
        }
        const altPath = this.findShortestPath(
          resolvedStartId,
          destinationMeta.node.node_id,
          options,
          penalties
        );
        if (altPath) {
          const key = altPath.nodes.map((n) => n.node_id).join("->");
          if (!seenKeys.has(key)) {
            seenKeys.add(key);
            alternatives.push({
              label: "Alternative Pathway",
              ...this.formatRouteResponse(altPath, destinationMeta, options),
            });
          }
        }
      }
    }

    return {
      ok: true,
      startNode: {
        node_id: startNode.node_id,
        label: startNode.label,
        building_id: startNode.building_id,
        floor_id: startNode.floor_id,
      },
      snapInfo,
      route: primaryRoute,
      alternatives,
    };
  }
}

module.exports = { NavigationEngine };

