/**
 * Build the compact files the Reference Values viewer reads, from the OSDU reference-data manifests in
 * public/data/reference-data/{FIXED,OPEN,LOCAL}. Output goes to public/reference-values/ (generated, not committed):
 *
 *   index.json           one entry per reference list (type, governance, counts, authorities, description)
 *   <SCOPE>/<Type>.json  the list's values as compact rows
 *   search.json          code + name of every value, for searching across all lists
 *   crs.json, ct.json    coordinate reference systems / transformations with the fields the CRS finder needs
 *   crs-detail.json      WKT and persistable reference per CRS / transformation (loaded when one is opened)
 *
 * Merged manifests (files without a ".<version>." in their name, e.g. CRS_CT.json) repeat other lists and are skipped.
 */
const fs = require("fs")
const path = require("path")

const root = path.join(__dirname, "..")
const srcDir = path.join(root, "public", "data", "reference-data")
const schemaDir = path.join(root, "public", "data", "Generated", "reference-data")
const outDir = path.join(root, "public", "reference-values")
const SCOPES = ["FIXED", "OPEN", "LOCAL"]
const CRS_TYPE = "CoordinateReferenceSystem"
const CT_TYPE = "CoordinateTransformation"

if (!fs.existsSync(srcDir)) {
  console.warn("[reference-values] no reference data found, skipping")
  return
}

// Description of each reference type, from the latest version of its schema
const descriptions = {}
if (fs.existsSync(schemaDir)) {
  const latest = {}
  for (const f of fs.readdirSync(schemaDir)) {
    const m = /^(.+?)\.(\d+)\.(\d+)\.(\d+)\.json$/.exec(f)
    if (!m) continue
    const ver = [m[2], m[3], m[4]].map(Number)
    const cur = latest[m[1]]
    if (!cur || ver[0] * 1e6 + ver[1] * 1e3 + ver[2] > cur.v) latest[m[1]] = { f, v: ver[0] * 1e6 + ver[1] * 1e3 + ver[2] }
  }
  for (const [type, { f }] of Object.entries(latest)) {
    try {
      descriptions[type] = JSON.parse(fs.readFileSync(path.join(schemaDir, f), "utf8")).description || ""
    } catch {
      /* ignore */
    }
  }
}

const str = (v) => (v === undefined || v === null ? "" : String(v)).trim()
const authCode = (o) => (o?.AuthorityCode ? `${o.AuthorityCode.Authority}:${o.AuthorityCode.Code}` : "")
const bbox = (ext) => {
  if (!ext || ext.BoundingBoxWestBoundLongitude === undefined) return 0
  return [
    ext.BoundingBoxWestBoundLongitude,
    ext.BoundingBoxSouthBoundLatitude,
    ext.BoundingBoxEastBoundLongitude,
    ext.BoundingBoxNorthBoundLatitude,
  ]
}

fs.rmSync(outDir, { recursive: true, force: true })
fs.mkdirSync(outDir, { recursive: true })

/** type key "SCOPE/Type" -> { scope, type, files, entries } */
const lists = new Map()
for (const scope of SCOPES) {
  const dir = path.join(srcDir, scope)
  if (!fs.existsSync(dir)) continue
  for (const f of fs.readdirSync(dir).sort()) {
    const m = /^(.+?)\.\d+(?:\.[^.]+)?\.json$/.exec(f)
    if (!m) continue // merged manifest
    let json
    try {
      json = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"))
    } catch {
      console.warn(`[reference-values] unreadable ${scope}/${f}`)
      continue
    }
    if (!Array.isArray(json.ReferenceData)) continue
    const key = `${scope}/${m[1]}`
    const list = lists.get(key) || { scope, type: m[1], files: [], entries: [] }
    list.files.push(`data/reference-data/${scope}/${f}`)
    list.entries.push(...json.ReferenceData)
    lists.set(key, list)
  }
}

const index = []
const searchTypes = []
const searchRows = []
const crsRows = []
const ctRows = []
const detail = {}

for (const [key, list] of [...lists].sort((a, b) => a[1].type.localeCompare(b[1].type))) {
  const prefix = `reference-data--${list.type}:`
  const authorities = new Map()
  let inactive = 0
  const rows = list.entries.map((e) => {
    const d = e.data || {}
    const code = str(d.Code ?? d.ID ?? d.Name)
    const name = str(d.Name ?? d.Code)
    const auth = str(d.AttributionAuthority)
    if (auth) authorities.set(auth, (authorities.get(auth) || 0) + 1)
    const off = d.InactiveIndicator === true || /^\s*[\[(]?\s*deprecated(?![a-z])/i.test(str(d.Description))
    if (off) inactive++
    const aliases = Array.isArray(d.NameAlias) ? d.NameAlias.map((a) => str(a?.AliasName)).filter(Boolean).join("; ") : ""
    const idAt = String(e.id || "").indexOf(prefix)
    const idSuffix = idAt === -1 ? "" : String(e.id).slice(idAt + prefix.length).replace(/:$/, "")
    // [code, name (0 = same as code), description, aliases, inactive, authority, id suffix (0 = same as code)]
    return [code, name === code ? 0 : name, str(d.Description) || 0, aliases || 0, off ? 1 : 0, auth || 0, idSuffix && idSuffix !== code ? idSuffix : 0]
  })

  const file = `${key}.json`
  fs.mkdirSync(path.join(outDir, list.scope), { recursive: true })
  fs.writeFileSync(path.join(outDir, file), JSON.stringify({ type: list.type, scope: list.scope, rows }))

  const t = searchTypes.push(key) - 1
  for (const r of rows) searchRows.push(r[1] ? [t, r[0], r[1]] : [t, r[0]])

  index.push({
    t: list.type,
    s: list.scope,
    n: rows.length,
    x: inactive,
    a: [...authorities].sort((a, b) => b[1] - a[1]).map(([a]) => a),
    d: descriptions[list.type] || "",
    f: file,
    src: list.files,
  })

  if (list.type === CRS_TYPE) {
    for (const e of list.entries) {
      const d = e.data || {}
      const u = d.PreferredUsage || {}
      const cs = d.CoordinateSystem || {}
      const unit = str(cs.HorizontalAxisUnitID || cs.VerticalAxisUnitID).replace(/^.*UnitOfMeasure:/, "").replace(/:$/, "")
      const id = str(d.ID)
      crsRows.push({
        id,
        c: str(d.Code),
        cs: str(d.CodeSpace),
        n: str(d.Name),
        k: str(d.Kind),
        ty: str(d.CoordinateReferenceSystemType),
        b: str(d.BaseCRS?.Name) || 0,
        bid: str(d.BaseCRS?.BaseCRSID).replace(/^.*CoordinateReferenceSystem:/, "").replace(/:$/, "") || 0,
        dt: str(d.Datum?.Name) || 0,
        p: str(d.Projection?.Name) || 0,
        sys: str(cs.Name) || 0,
        un: unit || 0,
        an: str(u.Extent?.Name) || 0,
        ad: str(u.Extent?.Description) || 0,
        bb: bbox(u.Extent),
        sc: str(u.Scope?.Name) || 0,
        src: str(d.SourceCRS?.Name) || 0,
        srcid: str(d.SourceCRS?.SourceCRSID).replace(/^.*CoordinateReferenceSystem:/, "").replace(/:$/, "") || 0,
        tf: str(d.Transformation?.Name) || 0,
        tfc: authCode(d.Transformation) || 0,
        ds: str(d.Description) || 0,
        x: d.InactiveIndicator === true ? 1 : 0,
        r: str(d.RevisionDate).slice(0, 10) || 0,
      })
      detail[`crs:${id}`] = [str(d.OGCWellKnownText2), str(d.PersistableReference)]
    }
  }
  if (list.type === CT_TYPE) {
    for (const e of list.entries) {
      const d = e.data || {}
      const u = d.PreferredUsage || {}
      const id = str(d.ID)
      ctRows.push({
        id,
        c: str(d.Code),
        cs: str(d.CodeSpace),
        n: str(d.Name),
        k: str(d.Kind),
        m: str(d.Method?.Name) || 0,
        ac: d.Accuracy ?? 0,
        s: str(d.SourceCRS?.Name) || 0,
        sc: authCode(d.SourceCRS) || 0,
        t: str(d.TargetCRS?.Name) || 0,
        tc: authCode(d.TargetCRS) || 0,
        an: str(u.Extent?.Name) || 0,
        ad: str(u.Extent?.Description) || 0,
        bb: bbox(u.Extent),
        ds: str(d.Description) || 0,
        x: d.InactiveIndicator === true ? 1 : 0,
      })
      detail[`ct:${id}`] = [str(d.OGCWellKnownText2), str(d.PersistableReference)]
    }
  }
}

fs.writeFileSync(path.join(outDir, "index.json"), JSON.stringify(index))
fs.writeFileSync(path.join(outDir, "search.json"), JSON.stringify({ types: searchTypes, rows: searchRows }))
fs.writeFileSync(path.join(outDir, "crs.json"), JSON.stringify(crsRows))
fs.writeFileSync(path.join(outDir, "ct.json"), JSON.stringify(ctRows))
fs.writeFileSync(path.join(outDir, "crs-detail.json"), JSON.stringify(detail))

const total = index.reduce((n, l) => n + l.n, 0)
console.log(
  `[reference-values] ${index.length} lists, ${total} values, ${crsRows.length} CRSs, ${ctRows.length} transformations -> public/reference-values/`
)
