import { describe, it, expect } from "vitest"
import { matchPropertyEdges } from "./propHighlight"

const edges = [
  { id: "a", source: "well", target: "rig", data: { sourceProperty: "data.RigID" } },
  { id: "b", source: "well", target: "alias", data: { sourceProperty: "data.NameAliases[].AliasNameTypeID" } },
  { id: "c", source: "well", target: "acl", data: { type: "inheritance" } },
]
const nodes = [{ id: "acl", data: { filePath: "/data/Generated/abstract/AbstractAccessControlList.1.0.0.min.json" } }]
const hit = (h: { name?: string; ref?: string }, node = "well") => [...matchPropertyEdges(edges, h, node, nodes)]

describe("matchPropertyEdges", () => {
  it("matches whole property path segments", () => {
    expect(hit({ name: "RigID" })).toEqual(["a"])
    expect(hit({ name: "ID" })).toEqual([])
    expect(hit({ name: "NameAliases" })).toEqual(["b"])
  })
  it("matches a $ref property to the referenced schema node", () => {
    expect(hit({ name: "acl", ref: "../abstract/AbstractAccessControlList.1.0.0.json" })).toEqual(["c"])
  })
  it("ignores connectors that do not belong to the inspected node", () => {
    expect(hit({ name: "RigID" }, "rig")).toEqual([])
    expect(matchPropertyEdges(edges, null).size).toBe(0)
  })
})
