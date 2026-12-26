const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const { buildCampus } = require("../scripts/import_campus");
const { loadCampuses } = require("../backend/src/data/loadCampuses");
const { CampusRepository } = require("../backend/src/repositories/campusRepository");
const { NavigationEngine } = require("../backend/src/services/navigationEngine");
const { SearchService } = require("../backend/src/services/searchService");

const point = (id, lat, lon, tags) => ({ type: "node", id, lat, lon, tags });
const osm = {
  elements: [
    point(1, 13.0, 77.0, { barrier: "gate" }),
    point(2, 13.0005, 77.0),
    point(3, 13.001, 77.0),
    point(4, 13.001, 77.0003),
    point(5, 13.0012, 77.0003),
    { type: "way", id: 10, nodes: [1, 2, 3], tags: { highway: "footway" } },
    { type: "way", id: 11, nodes: [4, 5], tags: { building: "yes", name: "Test Library" } },
  ],
};

describe("Multiple colleges", () => {
  const other = buildCampus(osm, { name: "Test College", lat: 13.0, lon: 77.0, radius: 300 });
  const data = loadCampuses();
  for (const key of Object.keys(data)) data[key] = data[key].concat(other[key]);
  const repo = new CampusRepository(data);

  it("imports outdoor data and marks it unverified", () => {
    assert.equal(other.buildings.length, 1);
    assert.equal(other.buildings[0].verification_status, "unverified_osm");
    assert.equal(other.rooms.length, 0);
  });

  it("keeps search results within the chosen college", () => {
    const search = new SearchService(repo);
    const titles = search.search("library", { campusId: "test-college" }).map((r) => r.title);
    assert.deepEqual(titles, ["Test Library"]);
    assert.ok(!search.search("library").some((r) => r.title === "Test Library"));
  });

  it("routes from GPS coordinates on the destination's own campus", () => {
    const result = new NavigationEngine(repo).calculateRoute({
      startCoordinates: { latitude: 13.0, longitude: 77.0 },
      destination: { buildingId: other.buildings[0].building_id },
    });
    assert.equal(result.ok, true);
    assert.equal(result.startNode.label, "Gate 1");
  });
});
