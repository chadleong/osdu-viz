import { describe, it, expect } from "vitest"
import { searchNodes } from "./graphSearch"

const nodes = [
  { id: "a", data: { label: "Wellbore", properties: [{ name: "data.WellID" }, { name: "data.TrajectoryTypeID" }] } },
  { id: "b", data: { label: "Well", filePath: "/data/Generated/master-data/Well.1.5.0.min.json" } },
  { id: "c", data: { label: "AbstractFacility", properties: [{ name: "data.FacilityName" }] } },
  { id: "d", data: { label: "Rig", erdRelationships: [{ sourceProperty: "OperatorID", targetEntity: "Organisation" }] } },
]

describe("searchNodes", () => {
  it("needs at least two characters", () => {
    expect(searchNodes(nodes, "w")).toEqual([])
    expect(searchNodes(nodes, "  ")).toEqual([])
  })
  it("matches names first, then properties, case-insensitively", () => {
    const r = searchNodes(nodes, "WELL")
    expect(r.map((m) => m.id)).toEqual(["a", "b"])
    expect(r[0]).toMatchObject({ byName: true, props: ["WellID"] })
    expect(searchNodes(nodes, "trajectory")).toEqual([{ id: "a", byName: false, props: ["TrajectoryTypeID"] }])
  })
  it("matches relationships and their target entities", () => {
    expect(searchNodes(nodes, "operator")[0]).toMatchObject({ id: "d", props: ["OperatorID"] })
    expect(searchNodes(nodes, "organisation").map((m) => m.id)).toEqual(["d"])
  })
  it("orders name hits ahead of property-only hits", () => {
    expect(searchNodes(nodes, "facility").map((m) => [m.id, m.byName])).toEqual([["c", true]])
    const props = [{ id: "x", data: { label: "X", properties: [{ name: "data.RigID" }] } }, ...nodes]
    expect(searchNodes(props, "rig").map((m) => m.id)).toEqual(["d", "x"])
  })
})
