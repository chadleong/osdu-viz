/** Shortest term that triggers a search (one letter would match almost every node). */
export const MIN_TERM = 2

export type NodeMatch = {
  id: string
  /** the node's own name matched (not just one of its properties) */
  byName: boolean
  /** matching property names (last path segment), in schema order */
  props: string[]
}

type SearchableNode = {
  id: string
  data?: {
    label?: unknown
    filePath?: unknown
    schemaId?: unknown
    properties?: Array<{ name?: unknown }>
    erdRelationships?: Array<{ sourceProperty?: unknown; targetEntity?: unknown }>
  }
}

/**
 * Nodes whose name, schema file, properties or relationships contain `term` (case-insensitive).
 * Name matches come first so the view jumps to the most likely target.
 */
export function searchNodes(nodes: SearchableNode[], term: string): NodeMatch[] {
  const q = term.trim().toLowerCase()
  if (q.length < MIN_TERM) return []
  const has = (v: unknown) => typeof v === "string" && v.toLowerCase().includes(q)
  const fileName = (v: unknown) => (typeof v === "string" ? v.split("/").pop() : undefined)

  const out: NodeMatch[] = []
  for (const n of nodes) {
    const d = n.data || {}
    const byName = has(d.label) || has(fileName(d.filePath)) || has(fileName(d.schemaId))
    const props = new Set<string>()
    for (const p of d.properties || []) {
      if (typeof p?.name !== "string") continue
      const leaf = p.name.split(".").pop()!
      if (has(leaf)) props.add(leaf)
    }
    for (const r of d.erdRelationships || []) {
      if (has(r?.sourceProperty)) props.add(String(r.sourceProperty))
    }
    const relTarget = (d.erdRelationships || []).some((r) => has(r?.targetEntity))
    if (byName || props.size || relTarget) out.push({ id: n.id, byName, props: Array.from(props) })
  }
  return out.sort((a, b) => Number(b.byName) - Number(a.byName))
}
