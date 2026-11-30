import { describe, it, expect } from "vitest"
import {
  bboxContains,
  decodeRows,
  filterCrs,
  filterValues,
  parseLatLon,
  searchValues,
  type CrsRow,
} from "./referenceCatalog"
import { parseRoute, refsHash } from "./guides"

const crs = (o: Partial<CrsRow>): CrsRow =>
  ({ id: "", c: "", cs: "EPSG", n: "", k: "projected", ty: "", b: 0, bid: 0, dt: 0, p: 0, sys: 0, un: 0, an: 0, ad: 0, bb: 0, sc: 0, src: 0, srcid: 0, tf: 0, tfc: 0, ds: 0, x: 0, r: 0, ...o }) as CrsRow

const rows = [
  crs({ id: "Projected:EPSG::23031", c: "23031", n: "ED50 / UTM zone 31N", an: "Europe - 0°E to 6°E", ad: "North Sea", bb: [0, 38.56, 6, 82.45] }),
  crs({ id: "Geographic2D:EPSG::4326", c: "4326", n: "WGS 84", k: "geographic 2D", an: "World", bb: [-180, -90, 180, 90] }),
  crs({ id: "Projected:EPSG::32660", c: "32660", n: "WGS 84 / UTM zone 60N", an: "Pacific", bb: [174, 0, 180, 84] }),
  crs({ id: "Projected:EPSG::3832", c: "3832", n: "WGS 84 / PDC Mercator", an: "Pacific", bb: [98.69, -60, -68, 66.67] }),
  crs({ id: "Projected:EPSG::2310", c: "2310", n: "Old CRS", x: 1 }),
]

describe("CRS search", () => {
  it("finds by EPSG code, with or without the EPSG prefix, exact code first", () => {
    expect(filterCrs(rows, { text: "23031", kinds: [], at: null, hideInactive: false })[0].c).toBe("23031")
    expect(filterCrs(rows, { text: "EPSG:4326", kinds: [], at: null, hideInactive: false }).map((r) => r.c)).toEqual(["4326"])
  })
  it("matches every word against name and area", () => {
    expect(filterCrs(rows, { text: "utm north sea", kinds: [], at: null, hideInactive: false }).map((r) => r.c)).toEqual(["23031"])
  })
  it("filters by kind and deprecation", () => {
    expect(filterCrs(rows, { text: "", kinds: ["geographic"], at: null, hideInactive: false }).map((r) => r.c)).toEqual(["4326"])
    expect(filterCrs(rows, { text: "old", kinds: [], at: null, hideInactive: true })).toEqual([])
  })
  it("finds CRSs covering a point, smallest area first, across the antimeridian", () => {
    expect(filterCrs(rows, { text: "", kinds: [], at: [60.5, 2.8], hideInactive: true }).map((r) => r.c)).toEqual(["23031", "4326"])
    expect(filterCrs(rows, { text: "", kinds: [], at: [10, 179], hideInactive: true }).map((r) => r.c)).toEqual(["32660", "3832", "4326"])
    // that area spans 98.69°E eastwards across 180° to 68°W
    expect(bboxContains([98.69, -60, -68, 66.67], 0, -100)).toBe(true)
    expect(bboxContains([98.69, -60, -68, 66.67], 0, -50)).toBe(false)
  })
  it("ranks the whole phrase ahead of scattered words", () => {
    const java = crs({ id: "j", c: "2308", n: "Batavia / TM 109 SE", an: "Indonesia - Java Sea - offshore northwest Java" })
    expect(filterCrs([java, ...rows], { text: "north sea", kinds: [], at: null, hideInactive: true }).map((r) => r.c)).toEqual(["23031", "2308"])
  })
})

describe("parseLatLon", () => {
  it("accepts common notations", () => {
    expect(parseLatLon("60.5, 2.8")).toEqual([60.5, 2.8])
    expect(parseLatLon("60.5 -2")).toEqual([60.5, -2])
    expect(parseLatLon("29.7N 95.4W")).toEqual([29.7, -95.4])
    expect(parseLatLon("lat 10 lon 20")).toEqual([10, 20])
    expect(parseLatLon("91, 0")).toBeNull()
    expect(parseLatLon("north sea")).toBeNull()
  })
})

describe("values", () => {
  const values = decodeRows([
    ["Vertical", 0, "Does not deviate", 0, 0, "PPDM", 0],
    ["Horizontal", 0, 0, "Lateral", 1, 0, "H"],
  ])
  it("decodes compact rows", () => {
    expect(values[0]).toMatchObject({ code: "Vertical", name: "Vertical", authority: "PPDM", idSuffix: "Vertical", inactive: false })
    expect(values[1]).toMatchObject({ aliases: "Lateral", inactive: true, idSuffix: "H" })
  })
  it("filters by code, name, alias or description and hides inactive", () => {
    expect(filterValues(values, "lateral", false).map((v) => v.code)).toEqual(["Horizontal"])
    expect(filterValues(values, "", true).map((v) => v.code)).toEqual(["Vertical"])
  })
  it("searches every list, exact and prefix matches first", () => {
    const idx = { types: ["OPEN/A", "OPEN/B"], rows: [[0, "Oververtical"], [1, "V", "Vertical"], [0, "Vert"]] as any }
    expect(searchValues(idx, "vert").hits.map((h) => h.code)).toEqual(["Vert", "V", "Oververtical"])
    expect(searchValues(idx, "v").total).toBe(0)
  })
  it("routes to a list and value", () => {
    expect(parseRoute(refsHash("CoordinateReferenceSystem", "Projected:EPSG::23031"))).toEqual({
      view: "refs",
      type: "CoordinateReferenceSystem",
      value: "Projected:EPSG::23031",
    })
    expect(parseRoute("#/refs")).toEqual({ view: "refs", type: undefined, value: undefined })
  })
})
