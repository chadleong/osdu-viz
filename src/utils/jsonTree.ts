/** Helpers for the JSON viewer: paths, search and $ref resolution. */

export type Json = null | boolean | number | string | Json[] | { [k: string]: Json }

export const isContainer = (v: unknown): v is Json[] | { [k: string]: Json } => typeof v === "object" && v !== null

export const childKeys = (v: Json[] | { [k: string]: Json }): string[] =>
  Array.isArray(v) ? v.map((_, i) => String(i)) : Object.keys(v)

/** jq-style path: `properties.data.allOf[0].$ref`; keys that aren't plain identifiers use `["key"]`. */
export function joinPath(parent: string, key: string, parentIsArray: boolean): string {
  if (parentIsArray) return `${parent}[${key}]`
  if (/^[A-Za-z_$][\w$-]*$/.test(key)) return parent ? `${parent}.${key}` : key
  return `${parent}[${JSON.stringify(key)}]`
}

export type SearchResult = {
  /** paths whose key or value matches */
  matches: Set<string>
  /** paths that must be open so every match is visible (all ancestors of a match) */
  open: Set<string>
  /** matches in document order, for next/previous */
  order: string[]
  /** true when the match limit was hit */
  truncated: boolean
}

export const MAX_MATCHES = 1000

/** Case-insensitive search of keys and primitive values. */
export function searchJson(root: Json, term: string): SearchResult {
  const q = term.trim().toLowerCase()
  const res: SearchResult = { matches: new Set(), open: new Set(), order: [], truncated: false }
  if (q.length < 2) return res

  const walk = (v: Json, path: string, key: string | null, ancestors: string[]) => {
    if (res.truncated) return
    const hit =
      (key !== null && key.toLowerCase().includes(q)) || (!isContainer(v) && String(v).toLowerCase().includes(q))
    if (hit && path) {
      if (res.order.length >= MAX_MATCHES) {
        res.truncated = true
        return
      }
      res.matches.add(path)
      res.order.push(path)
      for (const a of ancestors) res.open.add(a)
    }
    if (isContainer(v)) {
      const isArr = Array.isArray(v)
      for (const k of childKeys(v)) {
        const child = isArr ? v[Number(k)] : (v as { [k: string]: Json })[k]
        walk(child, joinPath(path, k, isArr), isArr ? null : k, [...ancestors, path])
      }
    }
  }
  walk(root, "", null, [])
  return res
}

/** Paths of every container at depth < `depth` (root = 0), for "expand to level N". */
export function pathsToDepth(root: Json, depth: number): Set<string> {
  const out = new Set<string>()
  const walk = (v: Json, path: string, d: number) => {
    if (!isContainer(v) || d >= depth) return
    out.add(path)
    const isArr = Array.isArray(v)
    for (const k of childKeys(v)) walk(isArr ? v[Number(k)] : (v as { [k: string]: Json })[k], joinPath(path, k, isArr), d + 1)
  }
  walk(root, "", 0)
  return out
}

/** Every container path (for "expand all"). */
export const allContainerPaths = (root: Json) => pathsToDepth(root, Infinity)

/**
 * Resolve a JSON-schema `$ref` found in the file at `fromPath` (relative to the public root, e.g.
 * "data/Generated/master-data/Well.1.5.0.json") to another file under the public root, or null for refs
 * that aren't to a separate file ("#/definitions/x", absolute URLs).
 */
export function resolveRefFile(ref: string, fromPath: string): string | null {
  if (!ref || ref.startsWith("#") || /^[a-z][a-z0-9+.-]*:/i.test(ref)) return null
  const file = ref.split("#")[0]
  if (!/\.json$/i.test(file)) return null
  const parts = fromPath.split("/").slice(0, -1)
  for (const seg of file.split("/")) {
    if (seg === "..") parts.pop()
    else if (seg !== "." && seg !== "") parts.push(seg)
  }
  return parts.join("/")
}

/** "#/json/<path>" route for a file under the public root. */
export const jsonHash = (path: string, query?: string) =>
  `#/json/${path.split("/").map(encodeURIComponent).join("/")}${query ? `?q=${encodeURIComponent(query)}` : ""}`

/** Deployed file path ("/data/Generated/x/Y.1.0.0.min.json") -> path under the public root, or null if it isn't one. */
export function deployedDataPath(filePath: string): string | null {
  const m = /^\/?(data\/.+\.json)$/i.exec(filePath || "")
  return m ? m[1] : null
}
