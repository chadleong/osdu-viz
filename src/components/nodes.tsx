import React, { useMemo } from "react"
import { Handle, Position } from "@xyflow/react"
import { getNodeColors } from "../utils/nodeColors"

const MAX_PROPS = 8

export const DefaultNode = React.memo(function DefaultNode({ data }: any) {
  return (
    <div className="node">
      <Handle type="target" id="left-target" position={Position.Left} style={{ opacity: 0, width: 8, height: 8 }} />
      <Handle type="source" id="left" position={Position.Left} style={{ opacity: 0, width: 8, height: 8 }} />
      <Handle type="source" id="right-source" position={Position.Right} style={{ opacity: 0, width: 8, height: 8 }} />
      <Handle type="target" id="right" position={Position.Right} style={{ opacity: 0, width: 8, height: 8 }} />
      <div className="node-title">{data.label}</div>
      {data.subtitle && <div className="node-sub">{data.subtitle}</div>}
    </div>
  )
})

export const ErdEntityNode = React.memo(function ErdEntityNode({ data }: any) {
  const { label, subtitle, properties, erdRelationships, nodeType, category, searchProps } = data
  // property names that match the find-in-graph search
  const hits: string[] = searchProps || []

  const { keyProperties, extraCount } = useMemo(() => {
    const allProps: any[] = properties || []
    let dataProps = allProps.filter((p: any) => typeof p.name === "string" && p.name.startsWith("data."))
    if (!dataProps.length) dataProps = allProps
    return {
      keyProperties: dataProps.slice(0, MAX_PROPS),
      extraCount: Math.max(0, dataProps.length - MAX_PROPS),
    }
  }, [properties])

  const shownNames = new Set(keyProperties.map((p: any) => p.name.split(".").pop()))
  const hiddenHits = hits.filter((h) => !shownNames.has(h))

  const colors = getNodeColors(nodeType, category)
  const inlineBg = colors?.bg ?? "#ffffff"
  const inlineBorder = colors?.border ?? "#e5e7eb"
  const inlineText = colors?.text

  return (
    <div
      className="erd-entity-node border-2 rounded-lg shadow-lg min-w-200 max-w-280 cursor-move hover:shadow-xl transition-shadow"
      style={{ backgroundColor: inlineBg, borderColor: inlineBorder }}
    >
      <Handle type="target" id="left-target" position={Position.Left} style={{ opacity: 0, width: 10, height: 10 }} />
      <Handle type="source" id="left" position={Position.Left} style={{ opacity: 0, width: 10, height: 10 }} />
      <Handle type="source" id="right-source" position={Position.Right} style={{ opacity: 0, width: 10, height: 10 }} />
      <Handle type="target" id="right" position={Position.Right} style={{ opacity: 0, width: 10, height: 10 }} />
      <div className="px-3 py-2 border-b font-bold text-sm" style={inlineText ? { color: inlineText } : undefined}>
        <div className="truncate">{label}</div>
        {subtitle && <div className="text-xs opacity-75 truncate">{subtitle}</div>}
      </div>
      {keyProperties.length > 0 && (
        <div className="px-3 py-2">
          <div className="text-xs font-semibold text-gray-600 mb-1">Properties</div>
          {keyProperties.map((prop: any, idx: number) => (
            <div key={idx} className="flex justify-between text-xs py-0-5 border-b border-gray-100 last-border-b-0">
              <span className={`truncate font-medium ${prop.required ? "text-red-600" : "text-gray-700"}`}>
                {hits.includes(prop.name.split(".").pop()) ? <mark>{prop.name.split(".").pop()}</mark> : prop.name.split(".").pop()}
                {prop.required && " *"}
              </span>
              <span className="text-gray-500 text-xs ml-2 truncate">{prop.type || "any"}</span>
            </div>
          ))}
          {extraCount > 0 && <div className="text-xs text-gray-500 mt-1">... +{extraCount} more</div>}
        </div>
      )}

      {hiddenHits.length > 0 && (
        // search hits that the short property list above doesn't show
        <div className="px-3 py-2 border-t text-xs search-hits">
          <span className="font-semibold">Matches: </span>
          {hiddenHits.slice(0, 4).map((h, i) => (
            <span key={h}>
              {i > 0 && ", "}
              <mark>{h}</mark>
            </span>
          ))}
          {hiddenHits.length > 4 && ` +${hiddenHits.length - 4} more`}
        </div>
      )}

      {erdRelationships?.length > 0 && (
        <div className="px-3 py-2 border-t bg-gray-50">
          <div className="text-xs font-semibold text-gray-600 mb-1">Relationships</div>
          {erdRelationships.slice(0, 3).map((rel: any, idx: number) => {
            const isConnectable = rel.isConnectable
            return (
              <div key={idx} className={`text-xs truncate ${isConnectable ? "text-orange-700" : "text-gray-600"}`}>
                {isConnectable && "🔗 "}
                {rel.sourceProperty} → {rel.targetEntity}
                {isConnectable && " (connectable)"}
              </div>
            )
          })}
          {erdRelationships.length > 3 && (
            <div className="text-xs text-gray-500">... +{erdRelationships.length - 3} more</div>
          )}
        </div>
      )}
    </div>
  )
})
