import { describe, it, expect } from "vitest"
import { allContainerPaths, deployedDataPath, joinPath, jsonHash, pathsToDepth, resolveRefFile, searchJson, type Json } from "./jsonTree"
import { parseRoute } from "./guides"

const doc: Json = {
  title: "Well",
  properties: { data: { allOf: [{ $ref: "../abstract/AbstractFacility.1.0.0.json" }, { properties: { Depth: { type: "number" } } }] } },
  "x-osdu": { "my key": true },
}

describe("paths", () => {
  it("builds jq-style paths", () => {
    expect(joinPath("", "properties", false)).toBe("properties")
    expect(joinPath("properties.data", "allOf", false)).toBe("properties.data.allOf")
    expect(joinPath("a.allOf", "0", true)).toBe("a.allOf[0]")
    expect(joinPath("x-osdu", "my key", false)).toBe('x-osdu["my key"]')
  })
})

describe("expand", () => {
  it("opens containers to a depth", () => {
    expect([...pathsToDepth(doc, 1)]).toEqual([""])
    expect(pathsToDepth(doc, 2).has("properties")).toBe(true)
    expect(pathsToDepth(doc, 2).has("properties.data")).toBe(false)
    expect(allContainerPaths(doc).has("properties.data.allOf[1].properties")).toBe(true)
  })
})

describe("searchJson", () => {
  it("matches keys and values, opens ancestors, ignores short terms", () => {
    const r = searchJson(doc, "depth")
    expect(r.order).toEqual(["properties.data.allOf[1].properties.Depth"])
    expect(r.open.has("properties.data.allOf[1]")).toBe(true)
    expect(r.open.has("")).toBe(true)
    expect(searchJson(doc, "d").order).toEqual([])
    expect(searchJson(doc, "abstractfacility").order).toEqual(["properties.data.allOf[0].$ref"])
    expect(searchJson(doc, "my key").order).toEqual(['x-osdu["my key"]'])
  })
})

describe("refs and routes", () => {
  it("resolves relative $refs against the file's folder", () => {
    expect(resolveRefFile("../abstract/AbstractFacility.1.0.0.json", "data/Generated/master-data/Well.1.5.0.json")).toBe(
      "data/Generated/abstract/AbstractFacility.1.0.0.json"
    )
    expect(resolveRefFile("#/definitions/x", "data/a/b.json")).toBeNull()
    expect(resolveRefFile("https://example.com/x.json", "data/a/b.json")).toBeNull()
    expect(resolveRefFile("Other.1.0.0.json#/definitions/y", "data/a/b.json")).toBe("data/a/Other.1.0.0.json")
  })
  it("maps deployed schema paths and round-trips the route", () => {
    expect(deployedDataPath("/data/Generated/master-data/Well.1.5.0.min.json")).toBe("data/Generated/master-data/Well.1.5.0.min.json")
    expect(deployedDataPath("C:/local/Well.json")).toBeNull()
    const h = jsonHash("data/Examples/master-data/My File.json", "well")
    expect(parseRoute(h)).toEqual({ view: "json", path: "data/Examples/master-data/My File.json", query: "well" })
  })
  it("only serves json files under data/", () => {
    expect(parseRoute("#/json/etc/passwd")).toBeNull()
    expect(parseRoute("#/json/data/../secret.json")).toBeNull()
    expect(parseRoute("#/json/data/x.txt")).toBeNull()
  })
})
