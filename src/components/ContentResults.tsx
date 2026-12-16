import React from "react"
import type { ContentHit } from "../utils/contentSearch"
import type { SchemaModel } from "../types"

const LIMIT = 50

function Marked({ text, term }: { text: string; term: string }) {
  const words = term.trim().split(/\s+/).filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
  if (!words.length) return <>{text}</>
  // the capture group puts the matched words at the odd positions
  return <>{text.split(new RegExp(`(${words.join("|")})`, "gi")).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))}</>
}

/** Dropdown section: schemas whose content (not only name) matches the search. */
export default function ContentResults({
  hits,
  term,
  modelByPath,
  onSelect,
}: {
  hits: ContentHit[]
  term: string
  modelByPath: Map<string, SchemaModel>
  onSelect: (model: SchemaModel) => void
}) {
  return (
    <>
      <div className="content-hits-title">
        Found in schema content ({hits.length})
      </div>
      {hits.slice(0, LIMIT).map((h) => {
        const model = modelByPath.get(h.path)
        if (!model) return null
        const category = h.path.split("/").slice(-2, -1)[0]
        return (
          <button type="button" key={h.path} className="content-hit" onClick={() => onSelect(model)}>
            <span className="content-hit-head">
              <strong>{model.title}</strong>
              <span className="content-hit-kind">{category}</span>
            </span>
            {h.property && (
              <span className="content-hit-prop">
                <Marked text={h.property} term={term} />
                {h.inherited ? " · inherited" : ""}
                {h.matches > 1 ? ` · +${h.matches - 1} more` : ""}
              </span>
            )}
            {h.snippet && (
              <span className="content-hit-text">
                <Marked text={h.snippet} term={term} />
              </span>
            )}
          </button>
        )
      })}
      {hits.length > LIMIT && <div className="content-hits-title">Showing the best {LIMIT}. Add a word to narrow down.</div>}
    </>
  )
}
