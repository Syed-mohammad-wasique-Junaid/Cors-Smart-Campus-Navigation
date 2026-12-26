const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { loadCampuses } = require("../backend/src/data/loadCampuses");

function folderWith(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "campus-"));
  for (const [name, data] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  }
  return dir;
}

describe("Campus data loader", () => {
  it("merges one file per college", () => {
    const dir = folderWith({
      "a.json": { campuses: [{ campus_id: "a" }] },
      "b.json": { campuses: [{ campus_id: "b" }] },
    });
    assert.deepEqual(loadCampuses(dir).campuses.map((c) => c.campus_id), ["a", "b"]);
  });

  it("rejects an ID used by two colleges", () => {
    const dir = folderWith({
      "a.json": { buildings: [{ building_id: "bldg-admin" }] },
      "b.json": { buildings: [{ building_id: "bldg-admin" }] },
    });
    assert.throws(() => loadCampuses(dir), /Duplicate building_id/);
  });
});
