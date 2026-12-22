/** Find the schema to use from a keyword: searches descriptions, property names, property descriptions and relationships. */

type Field = { name: string; text: string; nameKey: string; textKey: string; inherited: boolean }

export type ContentEntry = { path: string; title: string; titleKey: string; description: string; descriptionKey: string; fields: Field[] }

export type ContentHit = {
  path: string
  score: number
  /** property that explains the match; absent when the schema's own title or description does */
  property?: string
  inherited?: boolean
  snippet: string
  /** number of properties that match on their own */
  matches: number
}

export const MIN_CONTENT_TERM = 3
const MAX_DEPTH = 8

/** "MudWeightID" -> "mudweightid mud weight id", so both spellings are found */
const keyOf = (name: string) =>
  `${name} ${name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")}`.toLowerCase()

const fileName = (p: string) => (p.split("#")[0].split("/").pop() || "").replace(/(\.min)?\.json$/i, "").toLowerCase()

/** Searchable text of a property; inherited properties share the same object across schemas, so it is computed once. */
function propertyText(child: any, nameKeys: Map<string, string>, texts: WeakMap<object, { text: string; textKey: string }>) {
  const cached = child && typeof child === "object" ? texts.get(child) : undefined
  if (cached) return cached
  const related: string[] = (child?.["x-osdu-relationship"] || child?.items?.["x-osdu-relationship"] || [])
    .map((r: any) => r?.EntityType)
    .filter(Boolean)
  const text = [child?.description, related.length ? `Links to ${related.join(", ")}.` : ""].filter(Boolean).join(" ")
  const out = { text, textKey: `${text} ${related.map((r) => cachedKeyOf(r, nameKeys)).join(" ")}`.toLowerCase() }
  if (child && typeof child === "object") texts.set(child, out)
  return out
}

function cachedKeyOf(name: string, cache: Map<string, string>) {
  let key = cache.get(name)
  if (key === undefined) cache.set(name, (key = keyOf(name)))
  return key
}

export function buildContentIndex(
  schemas: Array<{ path: string; title: string }>,
  index: Record<string, any>
): ContentEntry[] {
  const byName = new Map<string, any>()
  for (const [path, schema] of Object.entries(index)) byName.set(fileName(path), schema)
  const nameKeys = new Map<string, string>()
  const texts = new WeakMap<object, { text: string; textKey: string }>()

  return schemas.flatMap(({ path, title }) => {
    const schema = index[path]
    if (!schema) return []
    const fields = new Map<string, Field>()
    const seen = new Set<string>()

    const walk = (node: any, prefix: string, inherited: boolean, depth: number) => {
      if (!node || typeof node !== "object" || depth > MAX_DEPTH) return
      if (typeof node.$ref === "string") {
        const key = `${prefix}|${fileName(node.$ref)}`
        if (!seen.has(key)) {
          seen.add(key)
          walk(byName.get(fileName(node.$ref)), prefix, true, depth + 1)
        }
      }
      for (const part of [...(node.allOf || []), ...(node.anyOf || []), ...(node.oneOf || [])]) walk(part, prefix, inherited, depth + 1)
      if (node.items) walk(node.items, `${prefix}[]`, inherited, depth + 1)
      for (const [name, child] of Object.entries<any>(node.properties || {})) {
        const full = prefix ? `${prefix}.${name}` : name
        if (!fields.has(full)) {
          const { text, textKey } = propertyText(child, nameKeys, texts)
          fields.set(full, { name: full, text, nameKey: cachedKeyOf(name, nameKeys), textKey, inherited })
        }
        walk(child, full, inherited, depth + 1)
      }
    }
    // Records keep their content under "data"; the envelope (id, kind, acl...) is the same everywhere
    const data = schema.properties?.data
    walk(data || schema, data ? "data" : "", false, 0)

    const description = String(schema.description || "")
    return [
      { path, title, titleKey: keyOf(title), description, descriptionKey: description.toLowerCase(), fields: [...fields.values()] },
    ]
  })
}

function snippetAround(text: string, words: string[], length = 130): string {
  const lower = text.toLowerCase()
  const at = words.map((w) => lower.indexOf(w)).filter((i) => i >= 0)
  const start = at.length ? Math.max(0, Math.min(...at) - 40) : 0
  return `${start ? "…" : ""}${text.slice(start, start + length).trim()}${start + length < text.length ? "…" : ""}`
}

/** Every word of the term has to appear somewhere in the schema; best explanations rank first. */
export function searchContent(entries: ContentEntry[], term: string): ContentHit[] {
  if (term.trim().length < MIN_CONTENT_TERM) return []
  const words = term.toLowerCase().split(/\s+/).filter(Boolean)
  const all = (s: string) => words.every((w) => s.includes(w))
  // words never contain spaces, so this equals all(`${nameKey} ${textKey}`) without building the string
  const allInField = (f: Field) => words.every((w) => f.nameKey.includes(w) || f.textKey.includes(w))

  const hits: ContentHit[] = []
  for (const e of entries) {
    const found = words.every(
      (w) => e.titleKey.includes(w) || e.descriptionKey.includes(w) || e.fields.some((f) => f.nameKey.includes(w) || f.textKey.includes(w))
    )
    if (!found) continue

    let score = 0
    let best: Field | undefined
    let bestScore = 0
    let matches = 0
    for (const f of e.fields) {
      let s = all(f.nameKey) ? 60 : allInField(f) ? 25 : 0
      if (!s) continue
      matches++
      if (f.inherited) s /= 2
      if (s > bestScore) {
        best = f
        bestScore = s
      }
    }
    if (all(e.titleKey)) score += 100
    if (all(e.descriptionKey)) score += 50
    score += bestScore + Math.min(matches, 10)
    // abstract schemas are building blocks, not something you load records into
    if (/\/abstract\//i.test(e.path)) score *= 0.5

    const fromDescription = all(e.descriptionKey) || !best
    hits.push({
      path: e.path,
      score: score || 1,
      property: fromDescription ? undefined : best!.name,
      inherited: fromDescription ? undefined : best!.inherited,
      snippet: snippetAround(fromDescription ? e.description : best!.text, words),
      matches,
    })
  }
  return hits.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path))
}
