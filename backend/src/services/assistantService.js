/**
 * Deterministic Campus Assistant.
 *
 * Parses natural-language queries into structured backend SearchService and
 * NavigationEngine operations. Never invents rooms, coordinates, or routes.
 */
class AssistantService {
  constructor({ searchService, navigationEngine, positioningEngine, getCanteenStats }) {
    this.searchService = searchService;
    this.navigationEngine = navigationEngine;
    this.positioningEngine = positioningEngine;
    this.getCanteenStats = getCanteenStats;
  }

  extractSearchPhrase(query) {
    let cleaned = String(query || "")
      .toLowerCase()
      .replace(/[?!.,]/g, " ")
      .replace(
        /\b(how do i reach|how to get to|take me to|navigate to|route to|find the closest|find closest|find|where is|closest|nearest|accessible route to|accessible|the|a|an|please|my|current|location)\b/g,
        " "
      )
      .replace(/\s+/g, " ")
      .trim();

    if (cleaned.includes("cse department")) cleaned = "cse";
    if (cleaned.includes("computer laboratory")) cleaned = "computer lab";
    if (cleaned.includes("administrative office") || cleaned.includes("admin office")) {
      cleaned = "administrative office";
    }
    return cleaned || String(query || "").trim();
  }

  defaultStartNodeId(campusId) {
    const nodes = this.navigationEngine.repo.getNodes(campusId);
    const start =
      nodes.find((n) => n.node_type === "campus_gate") ||
      nodes.find((n) => n.node_type === "building_entrance");
    return start ? start.node_id : null;
  }

  handleQuery({ query, sessionId = "default", startNodeId = null, campusId = "rnsit-bengaluru" }) {
    const raw = String(query || "").trim();
    if (!raw) {
      return {
        ok: false,
        code: 400,
        error: "Query text is required.",
      };
    }

    const lower = raw.toLowerCase();
    const accessibleOnly = /\b(accessible|wheelchair|ramp|elevator|lift|no stairs)\b/.test(lower);
    const wantsRoute = /\b(reach|take me|navigate|route|directions|get to|way to|go to)\b/.test(lower);
    const asksCanteenCrowd = /\b(canteen|cafeteria)\b/.test(lower) && /\b(crowd|busy|occupancy|people|full)\b/.test(lower);

    if (asksCanteenCrowd && this.getCanteenStats) {
      const stats = this.getCanteenStats();
      return {
        ok: true,
        mode: "deterministic_tool_call",
        intent: "canteen_occupancy",
        reply: `Smart Canteen currently has ${stats.occupancy} people inside (peak ${stats.peakOccupancy}, total scans ${stats.totalScans}).`,
        canteenStats: stats,
        routeResult: null,
        matches: [],
      };
    }

    if (/\b(emergency|fire exit|evacuate)\b/.test(lower)) {
      const pos = this.positioningEngine.getInitialState(sessionId);
      const originNodeId = startNodeId || pos.node_id || "node-cse-f0-qr";
      const routeRes = this.navigationEngine.calculateRoute({
        startNodeId: originNodeId,
        destination: { nodeId: "node-cse-f0-exit-e" },
        options: { emergencyMode: true, accessibleOnly },
      });
      return {
        ok: true,
        mode: "deterministic_tool_call",
        intent: "emergency_exit",
        reply: routeRes.ok
          ? `Emergency route calculated from ${routeRes.startNode.label} to ${routeRes.route.destination} (${routeRes.route.distance} m).`
          : "Could not calculate an emergency exit route from the current location.",
        routeResult: routeRes.ok ? routeRes : null,
        matches: [],
      };
    }

    const phrase = this.extractSearchPhrase(raw);
    const matches = this.searchService.search(phrase, { limit: 5, campusId });

    if (matches.length === 0) {
      return {
        ok: true,
        mode: "deterministic_tool_call",
        intent: "not_found",
        reply: `No verified or placeholder campus location matched "${raw}". Try searching for CSE Block, Room 301, Computer Lab 1, Central Library, Administrative Office, or Canteen.`,
        matches: [],
        routeResult: null,
      };
    }

    const topMatch = matches[0];
    const pos = this.positioningEngine.getInitialState(sessionId);
    let routeResult = null;

    if (wantsRoute || accessibleOnly || matches.length > 0) {
      const startCoords =
        pos.latitude && pos.longitude
          ? { latitude: pos.latitude, longitude: pos.longitude }
          : null;

      const resolvedStartNodeId =
        startNodeId || pos.node_id || (!startCoords ? this.defaultStartNodeId(campusId) : null);

      const destPayload =
        topMatch.type === "room"
          ? { roomId: topMatch.roomId }
          : topMatch.type === "building"
            ? { buildingId: topMatch.buildingId }
            : { nodeId: topMatch.nodeId };

      const calc = this.navigationEngine.calculateRoute({
        startNodeId: resolvedStartNodeId,
        startCoordinates: resolvedStartNodeId ? null : startCoords,
        destination: destPayload,
        options: {
          accessibleOnly,
          includeAlternatives: true,
        },
      });

      if (calc.ok) {
        routeResult = calc;
      }
    }

    const startLabel = routeResult
      ? routeResult.startNode.label
      : "the campus entrance";
    const reply = routeResult
      ? `Found ${topMatch.title} (${topMatch.subtitle}). ${
          accessibleOnly ? "Accessible route" : "Route"
        } from ${startLabel}: ${routeResult.route.distance} m (~${
          routeResult.route.estimatedTime
        } min).`
      : `Found ${topMatch.title} (${topMatch.subtitle}).`;

    return {
      ok: true,
      mode: "deterministic_tool_call",
      intent: accessibleOnly
        ? "accessible_navigation"
        : wantsRoute
          ? "navigate"
          : "search",
      parsedQuery: phrase,
      reply,
      matches,
      routeResult,
    };
  }
}

module.exports = { AssistantService };

