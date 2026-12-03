import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react"
import { schemaHash } from "../utils/guides"
import {
  allContainerPaths,
  childKeys,
  isContainer,
  joinPath,
  jsonHash,
  pathsToDepth,
  resolveRefFile,
  searchJson,
  type Json,
} from "../utils/jsonTree"

type Props = {
  /** public base URL ending with "/" */
  base: string
  /** file under the public root, e.g. "data/Generated/master-data/Well.1.5.0.json" */
  path: string
  /** initial search term */
  query?: string
  /** the schema this file belongs to, and its worked example; the toggle shows when both exist */
  schemaFile?: string
  exampleFile?: string
}

const CHILD_LIMIT = 300
const STRING_LIMIT = 200
const encodePath = (p: string) => p.split("/").map(encodeURIComponent).join("/")

type Ctx = {
  filePath: string
  expanded: Set<string>
  toggle: (path: string) => void
  matches: Set<string>
  current?: string
  term: string
  more: Set<string>
  showMore: (key: string) => void
  copyPath: (path: string) => void
}

export default function JsonViewer({ base, path, query, schemaFile, exampleFile }: Props) {
  const [data, setData] = useState<{ json: Json; bytes: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState(query || "")
  const term = useDeferredValue(search)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [more, setMore] = useState<Set<string>>(new Set())
  const [cursor, setCursor] = useState(0)
  const [toast, setToast] = useState<string | null>(null)
  const treeRef = useRef<HTMLDivElement | null>(null)
  const rawUrl = `${base}${encodePath(path)}`

  useEffect(() => {
    let alive = true
    setData(null)
    setError(null)
    setMore(new Set())
    fetch(rawUrl)
      .then(async (r) => {
        if (!r.ok) throw new Error(`${r.status} ${r.statusText}`)
        const text = await r.text()
        return { json: JSON.parse(text) as Json, bytes: text.length }
      })
      .then((d) => {
        if (!alive) return
        setData(d)
        setExpanded(allContainerPaths(d.json))
      })
      .catch((e) => alive && setError(`Could not load ${path}: ${e.message}`))
    return () => {
      alive = false
    }
  }, [rawUrl, path])

  const result = useMemo(() => (data ? searchJson(data.json, term) : null), [data, term])
  useEffect(() => setCursor(0), [term])
  const current = result?.order.length ? result.order[Math.min(cursor, result.order.length - 1)] : undefined
  const searching = term.trim().length >= 2

  // while searching, every ancestor of a match is open on top of what the user expanded
  const shownOpen = useMemo(() => {
    if (!searching || !result) return expanded
    return new Set([...expanded, ...result.open])
  }, [expanded, searching, result])

  // bring the current match into view
  useEffect(() => {
    if (!current) return
    const t = setTimeout(() => {
      const el = treeRef.current?.querySelector(`[data-path="${CSS.escape(current)}"]`)
      el?.scrollIntoView({ block: "center" })
    }, 30)
    return () => clearTimeout(t)
  }, [current, shownOpen.size])

  const flash = useCallback((msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(null), 1500)
  }, [])
  const copy = useCallback(
    (text: string, msg: string) => {
      try {
        navigator.clipboard.writeText(text).then(() => flash(msg), () => {})
      } catch {
        /* clipboard unavailable */
      }
    },
    [flash]
  )

  const ctx: Ctx = {
    filePath: path,
    expanded: shownOpen,
    toggle: (p) =>
      setExpanded((s) => {
        const n = new Set(shownOpen)
        if (s.has(p) || n.has(p)) {
          n.delete(p)
          s.delete(p)
        } else n.add(p)
        return n
      }),
    matches: result?.matches || new Set(),
    current,
    term: searching ? term.trim() : "",
    more,
    showMore: (k) => setMore((s) => new Set(s).add(k)),
    copyPath: (p) => copy(p, "Path copied"),
  }

  const name = path.split("/").pop() || path
  const schema = /^data\/Generated\/(.+?)\/([^/]+?)\.(\d+\.\d+\.\d+)(?:\.min)?\.json$/.exec(schemaFile || path)
  const step = (d: number) => {
    const n = result?.order.length || 0
    if (n) setCursor((c) => (Math.min(c, n - 1) + d + n) % n)
  }

  return (
    <div className="jv">
      <div className="jv-toolbar">
        {schema && (
          <a className="btn" href={schemaHash(`${schema[1]}/${schema[2]}.${schema[3]}.json`)}>
            Open in graph
          </a>
        )}
        {schemaFile && exampleFile && (
          <nav className="jv-toggle" aria-label="Show the schema or its example">
            <a href={jsonHash(schemaFile)} aria-current={path === schemaFile ? "page" : undefined}>
              Schema
            </a>
            <a href={jsonHash(exampleFile)} aria-current={path === exampleFile ? "page" : undefined}>
              Example
            </a>
          </nav>
        )}
        <div className="jv-title" title={path}>
          <strong>{name}</strong>
          {data && <span className="muted">{(data.bytes / 1024).toFixed(data.bytes > 10240 ? 0 : 1)} KB</span>}
        </div>
        <input
          type="search"
          value={search}
          placeholder="Find a key or value..."
          aria-label="Find in JSON"
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault()
              step(e.shiftKey ? -1 : 1)
            }
          }}
        />
        {searching && result && (
          <span className="jv-count" aria-live="polite">
            {result.order.length
              ? `${Math.min(cursor, result.order.length - 1) + 1} / ${result.order.length}${result.truncated ? "+" : ""}`
              : "No matches"}
          </span>
        )}
        {searching && (
          <>
            <button type="button" className="btn" onClick={() => step(-1)} aria-label="Previous match" title="Previous (Shift+Enter)">
              ‹
            </button>
            <button type="button" className="btn" onClick={() => step(1)} aria-label="Next match" title="Next (Enter)">
              ›
            </button>
          </>
        )}
        <span className="jv-spacer" />
        {data && (
          <>
            <button type="button" className="btn" onClick={() => setExpanded(allContainerPaths(data.json))}>
              Expand all
            </button>
            <button type="button" className="btn" onClick={() => setExpanded(pathsToDepth(data.json, 1))}>
              Collapse all
            </button>
            <button type="button" className="btn" onClick={() => copy(JSON.stringify(data.json, null, 2), "JSON copied")}>
              Copy
            </button>
          </>
        )}
        <a className="btn" href={rawUrl} target="_blank" rel="noopener noreferrer" title="The file exactly as served">
          Raw
        </a>
        {data && (
          <button
            type="button"
            className="btn"
            title="Download the formatted JSON"
            onClick={() => {
              const a = document.createElement("a")
              a.href = URL.createObjectURL(new Blob([JSON.stringify(data.json, null, 2)], { type: "application/json" }))
              a.download = name.replace(/\.min\.json$/i, ".json")
              a.click()
              setTimeout(() => URL.revokeObjectURL(a.href), 1000)
            }}
          >
            Download
          </button>
        )}
      </div>
      <div className="jv-body" ref={treeRef}>
        {error ? (
          <div className="jv-empty">{error}</div>
        ) : !data ? (
          <div className="jv-empty muted">Loading...</div>
        ) : (
          <Node value={data.json} path="" label={null} isLast ctx={ctx} />
        )}
      </div>
      {toast && (
        <div className="jv-toast" role="status">
          {toast}
        </div>
      )}
    </div>
  )
}

function Highlight({ text, term }: { text: string; term: string }) {
  const at = term ? text.toLowerCase().indexOf(term.toLowerCase()) : -1
  if (at === -1) return <>{text}</>
  return (
    <>
      {text.slice(0, at)}
      <mark>{text.slice(at, at + term.length)}</mark>
      {text.slice(at + term.length)}
    </>
  )
}

function Node({ value, path, label, isLast, ctx }: { value: Json; path: string; label: string | null; isLast: boolean; ctx: Ctx }) {
  const isMatch = ctx.matches.has(path)
  const isCurrent = ctx.current === path && path !== ""
  const rowClass = `jv-row${isMatch ? " jv-match" : ""}${isCurrent ? " jv-current" : ""}`
  const keyEl =
    label === null ? null : (
      <>
        <span className="jv-key">
          &quot;<Highlight text={label} term={ctx.term} />
          &quot;
        </span>
        <span className="jv-punct">: </span>
      </>
    )
  const copyBtn = path ? (
    <button type="button" className="jv-copy" onClick={() => ctx.copyPath(path)} title={`Copy path: ${path}`} aria-label={`Copy path ${path}`}>
      ⧉
    </button>
  ) : null

  if (!isContainer(value)) {
    return (
      <div className={rowClass} data-path={path}>
        <span className="jv-caret" />
        {keyEl}
        <Primitive value={value} path={path} label={label} ctx={ctx} />
        {!isLast && <span className="jv-punct">,</span>}
        {copyBtn}
      </div>
    )
  }

  const isArr = Array.isArray(value)
  const keys = childKeys(value)
  const open = ctx.expanded.has(path)
  const [o, c] = isArr ? ["[", "]"] : ["{", "}"]
  const shown = ctx.more.has(`c:${path}`) ? keys : keys.slice(0, CHILD_LIMIT)
  return (
    <div>
      <div className={rowClass} data-path={path}>
        <button
          type="button"
          className="jv-caret jv-caret-btn"
          aria-expanded={open}
          aria-label={open ? "Collapse" : "Expand"}
          onClick={() => ctx.toggle(path)}
        >
          {keys.length ? (open ? "▾" : "▸") : ""}
        </button>
        <span className="jv-clickable" onClick={() => keys.length && ctx.toggle(path)}>
          {keyEl}
          <span className="jv-punct">{o}</span>
          {!open && (
            <>
              <span className="jv-summary">
                {keys.length ? ` ${keys.length} ${isArr ? (keys.length === 1 ? "item" : "items") : keys.length === 1 ? "key" : "keys"} ` : ""}
              </span>
              <span className="jv-punct">{c}</span>
              {!isLast && <span className="jv-punct">,</span>}
            </>
          )}
        </span>
        {copyBtn}
      </div>
      {open && (
        <>
          <div className="jv-children">
            {shown.map((k, i) => (
              <Node
                key={k}
                value={isArr ? value[Number(k)] : (value as { [k: string]: Json })[k]}
                path={joinPath(path, k, isArr)}
                label={isArr ? null : k}
                isLast={i === keys.length - 1}
                ctx={ctx}
              />
            ))}
            {shown.length < keys.length && (
              <button type="button" className="jv-more" onClick={() => ctx.showMore(`c:${path}`)}>
                Show {keys.length - shown.length} more
              </button>
            )}
          </div>
          <div className="jv-row">
            <span className="jv-caret" />
            <span className="jv-punct">
              {c}
              {!isLast && ","}
            </span>
          </div>
        </>
      )}
    </div>
  )
}

function Primitive({ value, path, label, ctx }: { value: Exclude<Json, Json[] | { [k: string]: Json }>; path: string; label: string | null; ctx: Ctx }) {
  if (typeof value === "string") {
    const long = value.length > STRING_LIMIT && !ctx.more.has(`s:${path}`)
    const text = long ? value.slice(0, STRING_LIMIT) : value
    // a $ref to another file opens it in the viewer
    // (when viewing a minified schema, follow the ref to the minified copy too: it is what the site loads)
    let target = label === "$ref" ? resolveRefFile(value, ctx.filePath) : null
    if (target && /\.min\.json$/i.test(ctx.filePath)) target = target.replace(/(\.min)?\.json$/i, ".min.json")
    const body = (
      <>
        &quot;
        <Highlight text={text} term={ctx.term} />
        {long ? "…" : ""}
        &quot;
      </>
    )
    return (
      <span className="jv-str">
        {target ? (
          <a href={jsonHash(target)} title={`Open ${target}`}>
            {body}
          </a>
        ) : (
          body
        )}
        {long && (
          <button type="button" className="jv-morestr" onClick={() => ctx.showMore(`s:${path}`)}>
            show all {value.length} characters
          </button>
        )}
      </span>
    )
  }
  const cls = typeof value === "number" ? "jv-num" : value === null ? "jv-null" : "jv-bool"
  return (
    <span className={cls}>
      <Highlight text={String(value)} term={ctx.term} />
    </span>
  )
}
