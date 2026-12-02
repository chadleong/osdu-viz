/** Which connectors belong to the property hovered in the details panel. */

export type HoveredProp = { name?: string; ref?: string }

type EdgeLike = { id: string; source: string; target: string; data?: Record<string, unknown> }

type NodeLike = { id: string; data?: Record<string, unknown> }

/** "../abstract/AbstractLegalTags.1.0.0.json" -> "abstractlegaltags.1.0.0" */
const schemaName = (path: string) =>
  (path.split("#")[0].split("/").pop() || "").replace(/(\.min)?\.json$/i, "").toLowerCase()

export function matchPropertyEdges(
  edges: EdgeLike[],
  hovered: HoveredProp | null,
  nodeId?: string,
  nodes: NodeLike[] = []
): Set<string> {
  const out = new Set<string>()
  if (!hovered) return out
  const name = hovered.name?.toLowerCase().replace(/\[\]/g, "")
  const ref = hovered.ref ? schemaName(hovered.ref) : ""
  const refTargets = new Set(
    ref ? nodes.filter((n) => schemaName(String(n.data?.filePath || n.data?.label || "")) === ref).map((n) => n.id) : []
  )
  for (const e of edges) {
    // only the connectors of the node whose properties are listed
    if (nodeId && e.source !== nodeId && e.target !== nodeId) continue
    // whole path segments only, so "ID" does not light up every "...ID" property
    const segments = String(e.data?.sourceProperty || "")
      .toLowerCase()
      .replace(/\[\]/g, "")
      .split(".")
    const byName = !!name && (!nodeId || e.source === nodeId) && segments.includes(name)
    const byRef = refTargets.has(e.target)
    if (byName || byRef) out.add(e.id)
  }
  return out
}
