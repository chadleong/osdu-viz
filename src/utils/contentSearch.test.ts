import { describe, it, expect } from "vitest"
import { buildContentIndex, searchContent } from "./contentSearch"

const index = {
  "/data/abstract/AbstractFacility.1.0.0.min.json": { properties: { FacilityName: { type: "string", description: "Name of the facility." } } },
  "/data/master-data/Well.1.0.0.min.json": {
    description: "The origin of a set of wellbores.",
    properties: {
      acl: { description: "Access control for mud." },
      data: { allOf: [{ $ref: "../abstract/AbstractFacility.1.0.0.json" }] },
    },
  },
  "/data/work-product-component/MudLog.1.0.0.min.json": {
    description: "A log of cuttings.",
    properties: {
      data: {
        properties: {
          Intervals: { type: "array", items: { properties: { MudWeight: { description: "Density of the drilling fluid." } } } },
          RigID: { description: "The unit used.", "x-osdu-relationship": [{ EntityType: "DrillingRig" }] },
        },
      },
    },
  },
}
const entries = buildContentIndex(
  [
    { path: "/data/master-data/Well.1.0.0.min.json", title: "Well" },
    { path: "/data/work-product-component/MudLog.1.0.0.min.json", title: "MudLog" },
  ],
  index
)
const titles = (term: string) => searchContent(entries, term).map((h) => h.path.split("/").pop()!.split(".")[0])

describe("searchContent", () => {
  it("finds nested property names, in either spelling", () => {
    expect(titles("mud weight")).toEqual(["MudLog"])
    expect(searchContent(entries, "MudWeight")[0].property).toBe("data.Intervals[].MudWeight")
  })
  it("searches descriptions and relationship targets", () => {
    expect(titles("drilling fluid")).toEqual(["MudLog"])
    expect(titles("drilling rig")).toEqual(["MudLog"])
    expect(titles("wellbores")).toEqual(["Well"])
  })
  it("includes inherited properties but not the record envelope", () => {
    expect(searchContent(entries, "facility name")[0].inherited).toBe(true)
    expect(titles("access control")).toEqual([])
  })
  it("requires every word and a minimum length", () => {
    expect(titles("mud facility")).toEqual([])
    expect(titles("mu")).toEqual([])
  })
})
