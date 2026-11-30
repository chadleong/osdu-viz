import React, { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { refsHash, schemaHash } from "../utils/guides"
import {
  CRS_KINDS,
  CRS_TYPE,
  CT_TYPE,
  SCOPE_INFO,
  filterCrs,
  filterCts,
  filterLists,
  filterValues,
  loadCrs,
  loadCrsDetail,
  loadCts,
  loadIndex,
  loadSearch,
  loadValues,
  parseLatLon,
  recordId,
  searchValues,
  setReferenceBase,
  type CrsRow,
  type CtRow,
  type ListInfo,
  type RefValue,
  type Scope,
  type SearchIndex,
} from "../utils/referenceCatalog"

/** A schema property that uses a reference list. */
export type UsedByItem = { path: string; title: string; version?: string; properties: string[] }

type Props = {
  /** public base URL ending with "/" */
  base: string
  type?: string
  value?: string
  /** schemas (latest version of each) whose properties point at the given reference type */
  getUsedBy?: (type: string) => UsedByItem[]
  /** path of the latest schema of a reference type */
  getSchemaPath?: (type: string) => string | undefined
}

const ROW_H = 34

const schemaRef = (path: string) => path.replace(/^\/?data\/Generated\//, "").replace(/\.min\.json$/, ".json")

const SchemaPathContext = React.createContext<((type: string) => string | undefined) | undefined>(undefined)
/** Sets the sidebar's governance filter (from the start-page cards and the list header badge). */
const ScopeFilterContext = React.createContext<(s: Scope | "ALL") => void>(() => {})

export default function ReferenceValuesView({ base, type, value, getUsedBy, getSchemaPath }: Props) {
  setReferenceBase(base)
  const [lists, setLists] = useState<ListInfo[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    loadIndex()
      .then(setLists)
      .catch(() => setError("Reference values are not available. Run `npm run scan` to generate them."))
  }, [])

  const list = lists?.find((l) => l.t === type)
  const usedBy = useMemo(() => (type && getUsedBy ? getUsedBy(type) : []), [type, getUsedBy])
  const [scope, setScope] = useState<Scope | "ALL">("ALL")

  return (
    <SchemaPathContext.Provider value={getSchemaPath}>
    <ScopeFilterContext.Provider value={setScope}>
    <div className="refs-view">
      <Sidebar lists={lists} current={type} scope={scope} setScope={setScope} />
      <main className="refs-main">
        {error ? (
          <div className="refs-empty">{error}</div>
        ) : !lists ? (
          <div className="refs-empty muted">Loading reference values...</div>
        ) : !type ? (
          <StartPage lists={lists} getUsedBy={getUsedBy} />
        ) : !list ? (
          <div className="refs-empty">
            No reference list named <strong>{type}</strong>. <a href={refsHash()}>Browse all lists</a>
          </div>
        ) : type === CRS_TYPE ? (
          <CrsFinder list={list} value={value} usedBy={usedBy} />
        ) : type === CT_TYPE ? (
          <CtFinder list={list} value={value} usedBy={usedBy} />
        ) : (
          <ValueList key={list.t} list={list} value={value} usedBy={usedBy} />
        )}
      </main>
    </div>
    </ScopeFilterContext.Provider>
    </SchemaPathContext.Provider>
  )
}

// ---------------------------------------------------------------------------------------------------------------
// Sidebar: lists, governance filter and search across every value
// ---------------------------------------------------------------------------------------------------------------

function Sidebar({
  lists,
  current,
  scope,
  setScope,
}: {
  lists: ListInfo[] | null
  current?: string
  scope: Scope | "ALL"
  setScope: (s: Scope | "ALL") => void
}) {
  const [query, setQuery] = useState("")
  const q = useDeferredValue(query)
  const searching = q.trim().length >= 2

  const [search, setSearch] = useState<SearchIndex | null>(null)
  const [searchErr, setSearchErr] = useState(false)
  useEffect(() => {
    if (searching && !search) loadSearch().then(setSearch).catch(() => setSearchErr(true))
  }, [searching, search])

  const scoped = useMemo(() => (lists || []).filter((l) => scope === "ALL" || l.s === scope), [lists, scope])
  const shownLists = useMemo(() => filterLists(scoped, q), [scoped, q])
  const valueHits = useMemo(() => {
    if (!search || !searching) return null
    const r = searchValues(search, q, 400)
    const hits = scope === "ALL" ? r.hits : r.hits.filter((h) => h.key.startsWith(scope + "/"))
    return { hits: hits.slice(0, 100), total: scope === "ALL" ? r.total : hits.length }
  }, [search, searching, q, scope])

  const counts = useMemo(() => {
    const c: Record<string, number> = { ALL: lists?.length || 0 }
    for (const l of lists || []) c[l.s] = (c[l.s] || 0) + 1
    return c
  }, [lists])

  return (
    <nav className="refs-sidebar" aria-label="Reference lists">
      <input
        type="search"
        placeholder="Search lists and values..."
        aria-label="Search reference lists and values"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="refs-scopes" role="group" aria-label="Governance">
        {(["ALL", "FIXED", "OPEN", "LOCAL"] as const).map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={scope === s}
            title={s === "ALL" ? "All reference lists" : SCOPE_INFO[s].short}
            onClick={() => setScope(s)}
          >
            {s === "ALL" ? "All" : s} <span className="refs-count">{counts[s] || 0}</span>
          </button>
        ))}
      </div>

      <div className="refs-shortcuts">
        <a href={refsHash()} className={!current ? "active" : ""}>
          🏠 Overview
        </a>
        <a href={refsHash(CRS_TYPE)} className={current === CRS_TYPE ? "active" : ""}>
          🌐 Find a CRS
        </a>
        <a href={refsHash(CT_TYPE)} className={current === CT_TYPE ? "active" : ""}>
          ⇄ Coordinate transformations
        </a>
      </div>

      {searching && (
        <div className="refs-section-title">
          Values{" "}
          {valueHits ? (
            <span className="refs-count">{valueHits.total > valueHits.hits.length ? `${valueHits.hits.length} of ${valueHits.total}` : valueHits.total}</span>
          ) : (
            <span className="muted">{searchErr ? "unavailable" : "loading..."}</span>
          )}
        </div>
      )}
      {searching && valueHits && (
        <ul className="refs-list">
          {valueHits.hits.map((h) => {
            const type = h.key.split("/")[1]
            return (
              <li key={`${h.key}|${h.code}`}>
                <a href={refsHash(type, h.code)} title={`${type}: ${h.code}`}>
                  <Highlight text={h.name} term={q} />
                  {h.name !== h.code && (
                    <span className="refs-code">
                      {" "}
                      <Highlight text={h.code} term={q} />
                    </span>
                  )}
                  <span className="refs-sub">{type}</span>
                </a>
              </li>
            )
          })}
          {!valueHits.hits.length && <li className="muted refs-none">No values match</li>}
        </ul>
      )}

      {searching && <div className="refs-section-title">Lists <span className="refs-count">{shownLists.length}</span></div>}
      <ul className="refs-list">
        {(searching ? shownLists.slice(0, 100) : shownLists).map((l) => (
          <li key={l.t}>
            <a href={refsHash(l.t)} className={l.t === current ? "active" : ""} title={l.d || l.t}>
              <span className="refs-list-name">{searching ? <Highlight text={l.t} term={q} /> : l.t}</span>
              <span className={`scope-badge scope-${l.s}`}>{l.s}</span>
              <span className="refs-count">{l.n}</span>
            </a>
          </li>
        ))}
        {lists && !shownLists.length && <li className="muted refs-none">No lists match</li>}
      </ul>
    </nav>
  )
}

function Highlight({ text, term }: { text: string; term: string }) {
  const q = term.trim().toLowerCase()
  const at = q ? text.toLowerCase().indexOf(q) : -1
  if (at === -1) return <>{text}</>
  return (
    <>
      {text.slice(0, at)}
      <mark>{text.slice(at, at + q.length)}</mark>
      {text.slice(at + q.length)}
    </>
  )
}

// ---------------------------------------------------------------------------------------------------------------
// Start page
// ---------------------------------------------------------------------------------------------------------------

function StartPage({ lists, getUsedBy }: { lists: ListInfo[]; getUsedBy?: (t: string) => UsedByItem[] }) {
  const setScope = React.useContext(ScopeFilterContext)
  const total = lists.reduce((n, l) => n + l.n, 0)
  const mostUsed = useMemo(() => {
    if (!getUsedBy) return []
    return lists
      .map((l) => ({ l, n: getUsedBy(l.t).length }))
      .filter((x) => x.n > 0)
      .sort((a, b) => b.n - a.n)
      .slice(0, 16)
  }, [lists, getUsedBy])

  return (
    <div className="refs-start">
      <h2>Reference Values</h2>
      <p>
        {lists.length} reference lists with {total.toLocaleString()} values. Reference values are the allowed entries for
        properties such as <code>WellboreTrajectoryTypeID</code>. Search on the left finds both lists and the values inside
        them.
      </p>
      <div className="refs-cards">
        {(["FIXED", "OPEN", "LOCAL"] as const).map((s) => (
          <button
            key={s}
            type="button"
            className="refs-card refs-card-link refs-card-scope"
            onClick={() => setScope(s)}
            title={`Show only the ${s} lists in the sidebar`}
          >
            <div>
              <span className={`scope-badge scope-${s}`}>{s}</span>{" "}
              <strong>{lists.filter((l) => l.s === s).length} lists</strong>
            </div>
            <p>{SCOPE_INFO[s].long}</p>
          </button>
        ))}
        <a className="refs-card refs-card-link" href={refsHash(CRS_TYPE)}>
          <div>
            <strong>🌐 Find a coordinate reference system</strong>
          </div>
          <p>Search by EPSG code, name or area of use, or enter a latitude/longitude to see the CRSs that cover it.</p>
        </a>
        <a className="refs-card refs-card-link" href={refsHash(CT_TYPE)}>
          <div>
            <strong>⇄ Find a coordinate transformation</strong>
          </div>
          <p>
            Search by EPSG code, name or source and target CRS (e.g. ED50 to WGS 84), or enter a latitude/longitude to see
            the transformations valid there.
          </p>
        </a>
      </div>
      {mostUsed.length > 0 && (
        <>
          <h3>Most used in schemas</h3>
          <div className="refs-chips">
            {mostUsed.map(({ l, n }) => (
              <a key={l.t} href={refsHash(l.t)} className="refs-chip" title={l.d}>
                {l.t} <span className="refs-count">{n} schemas</span>
              </a>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------------------------------------------
// Shared bits
// ---------------------------------------------------------------------------------------------------------------

function ListHeader({ list, extra }: { list: ListInfo; extra?: React.ReactNode }) {
  const schemaPath = React.useContext(SchemaPathContext)?.(list.t)
  const setScope = React.useContext(ScopeFilterContext)
  return (
    <header className="refs-header">
      <nav className="refs-crumb" aria-label="Breadcrumb">
        <a href={refsHash()}>Reference Values</a> ›
      </nav>
      <div className="refs-title">
        <h2>{list.t}</h2>
        <button
          type="button"
          className={`scope-badge scope-${list.s} scope-badge-button`}
          title={`${SCOPE_INFO[list.s].long} Click to show only the ${list.s} lists.`}
          onClick={() => setScope(list.s)}
        >
          {list.s}
        </button>
        <span className="muted">{SCOPE_INFO[list.s].short}</span>
      </div>
      {list.d && <p className="refs-desc">{list.d}</p>}
      <div className="refs-meta">
        <span>
          {list.n.toLocaleString()} values{list.x ? ` · ${list.x.toLocaleString()} inactive` : ""}
        </span>
        {list.a.length > 0 && <span>Authority: {list.a.slice(0, 3).join(", ")}{list.a.length > 3 ? ` +${list.a.length - 3}` : ""}</span>}
        {schemaPath && (
          <a className="btn" href={schemaHash(schemaRef(schemaPath))}>
            Open schema in graph
          </a>
        )}
        {list.src.map((s) => (
          <a key={s} className="btn" href={s} target="_blank" rel="noopener noreferrer" title={s}>
            Open {list.src.length > 1 ? s.split("/").pop() : "JSON"}
          </a>
        ))}
        {extra}
      </div>
    </header>
  )
}

function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false)
  return (
    <button
      type="button"
      className="btn"
      onClick={() => {
        const ok = () => {
          setDone(true)
          setTimeout(() => setDone(false), 1200)
        }
        try {
          navigator.clipboard.writeText(text).then(ok, () => {})
        } catch {
          /* clipboard unavailable */
        }
      }}
    >
      {done ? "Copied" : label}
    </button>
  )
}

function UsedBy({ items, type }: { items: UsedByItem[]; type: string }) {
  return (
    <section className="refs-panel-section">
      <div className="refs-section-title">
        Used by <span className="refs-count">{items.length} schemas</span>
      </div>
      {!items.length ? (
        <p className="muted">No schema property points at {type}.</p>
      ) : (
        <ul className="refs-usedby">
          {items.map((u) => (
            <li key={u.path}>
              <a href={schemaHash(schemaRef(u.path))} title="Open in graph">
                {u.title}
                {u.version && <span className="muted"> v{u.version}</span>}
              </a>
              {u.properties.length > 0 && <div className="refs-props">{u.properties.join(", ")}</div>}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** Fixed-height virtual list: renders only the rows in view so 40,000-value lists stay fast. */
function VirtualRows({
  count,
  selected,
  renderRow,
}: {
  count: number
  selected: number
  renderRow: (i: number) => React.ReactNode
}) {
  const ref = useRef<HTMLDivElement | null>(null)
  const [scroll, setScroll] = useState(0)
  const [height, setHeight] = useState(600)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setHeight(el.clientHeight))
    ro.observe(el)
    setHeight(el.clientHeight)
    return () => ro.disconnect()
  }, [])
  // bring the selected row into view (e.g. when opened from a link)
  useEffect(() => {
    const el = ref.current
    if (!el || selected < 0) return
    const top = selected * ROW_H
    if (top < el.scrollTop || top + ROW_H > el.scrollTop + el.clientHeight) el.scrollTop = Math.max(0, top - el.clientHeight / 3)
  }, [selected])
  // back to the top when the rows change (new filter)
  useEffect(() => {
    if (ref.current && selected < 0) ref.current.scrollTop = 0
  }, [count]) // eslint-disable-line react-hooks/exhaustive-deps

  const first = Math.max(0, Math.floor(scroll / ROW_H) - 10)
  const last = Math.min(count, Math.ceil((scroll + height) / ROW_H) + 10)
  const rows: React.ReactNode[] = []
  for (let i = first; i < last; i++) rows.push(renderRow(i))
  return (
    <div className="refs-rows" ref={ref} onScroll={(e) => setScroll(e.currentTarget.scrollTop)} role="rowgroup">
      <div style={{ height: count * ROW_H, position: "relative" }}>
        <div style={{ position: "absolute", top: first * ROW_H, left: 0, right: 0 }}>{rows}</div>
      </div>
    </div>
  )
}

const select = (type: string, v?: string) => window.location.replace(refsHash(type, v))

// ---------------------------------------------------------------------------------------------------------------
// Generic list
// ---------------------------------------------------------------------------------------------------------------

function ValueList({ list, value, usedBy }: { list: ListInfo; value?: string; usedBy: UsedByItem[] }) {
  const [values, setValues] = useState<RefValue[] | null>(null)
  const [err, setErr] = useState(false)
  const [filter, setFilter] = useState("")
  const [hideInactive, setHideInactive] = useState(false)
  const [sort, setSort] = useState<"code" | "name" | null>(null)
  const f = useDeferredValue(filter)
  useEffect(() => {
    loadValues(list.f).then(setValues).catch(() => setErr(true))
  }, [list.f])

  const shown = useMemo(() => {
    const out = values ? filterValues(values, f, hideInactive) : []
    if (sort) out.sort((a, b) => a[sort].localeCompare(b[sort], undefined, { numeric: true }))
    return out
  }, [values, f, hideInactive, sort])
  const current = values?.find((v) => v.code === value || v.idSuffix === value)
  const selIdx = current ? shown.indexOf(current) : -1

  return (
    <div className="refs-split">
      <div className="refs-content">
        <ListHeader list={list} />
        <div className="refs-toolbar">
          <input
            type="search"
            placeholder={`Filter ${list.n.toLocaleString()} values by code, name, alias or description...`}
            aria-label="Filter values"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          {list.x > 0 && (
            <label className="refs-check">
              <input type="checkbox" checked={hideInactive} onChange={(e) => setHideInactive(e.target.checked)} />
              Hide inactive
            </label>
          )}
          <span className="muted">{values ? `${shown.length.toLocaleString()} shown` : ""}</span>
        </div>
        {err ? (
          <div className="refs-empty">Could not load the values.</div>
        ) : !values ? (
          <div className="refs-empty muted">Loading values...</div>
        ) : (
          <div className="refs-table" role="table" aria-label={`${list.t} values`}>
            <div className="refs-row refs-head" role="row">
              <SortHead label="Code" active={sort === "code"} onClick={() => setSort(sort === "code" ? null : "code")} />
              <SortHead label="Name" active={sort === "name"} onClick={() => setSort(sort === "name" ? null : "name")} />
              <span role="columnheader">Description</span>
            </div>
            <VirtualRows
              count={shown.length}
              selected={selIdx}
              renderRow={(i) => {
                const v = shown[i]
                return (
                  <div
                    key={v.idSuffix}
                    role="row"
                    className={`refs-row ${v.inactive ? "inactive" : ""} ${v === current ? "selected" : ""}`}
                    onClick={() => select(list.t, v.code)}
                    title={v.description}
                  >
                    <span className="refs-code">
                      <Highlight text={v.code} term={f} />
                    </span>
                    <span>
                      <Highlight text={v.name} term={f} />
                      {v.inactive && <span className="badge req">inactive</span>}
                    </span>
                    <span className="refs-desc-cell">{v.description}</span>
                  </div>
                )
              }}
            />
          </div>
        )}
      </div>
      <aside className="refs-panel" aria-label="Details">
        {current ? <ValueDetail type={list.t} v={current} /> : <p className="muted refs-hint">Select a value to see its details.</p>}
        <UsedBy items={usedBy} type={list.t} />
      </aside>
    </div>
  )
}

function SortHead({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button type="button" role="columnheader" className="refs-sort" aria-sort={active ? "ascending" : "none"} onClick={onClick}>
      {label} {active ? "▲" : ""}
    </button>
  )
}

function ValueDetail({ type, v }: { type: string; v: RefValue }) {
  const id = recordId(type, v.idSuffix)
  return (
    <section className="refs-panel-section">
      <h3>{v.name}</h3>
      <dl className="refs-dl">
        <dt>Code</dt>
        <dd>
          <code>{v.code}</code>
        </dd>
        <dt>Status</dt>
        <dd>{v.inactive ? "Inactive / deprecated" : "Active"}</dd>
        {v.description && (
          <>
            <dt>Description</dt>
            <dd>{v.description}</dd>
          </>
        )}
        {v.aliases && (
          <>
            <dt>Aliases</dt>
            <dd>{v.aliases}</dd>
          </>
        )}
        {v.authority && (
          <>
            <dt>Authority</dt>
            <dd>{v.authority}</dd>
          </>
        )}
        <dt>Record ID</dt>
        <dd>
          <code className="refs-id">{id}</code>
        </dd>
      </dl>
      <div className="refs-actions">
        <CopyButton text={id} label="Copy ID" />
        <CopyButton text={window.location.href} label="Copy link" />
      </div>
    </section>
  )
}

// ---------------------------------------------------------------------------------------------------------------
// CRS finder
// ---------------------------------------------------------------------------------------------------------------

function useLocationInput() {
  const [text, setText] = useState("")
  const at = useMemo(() => (text.trim() ? parseLatLon(text) : null), [text])
  return { text, setText, at, invalid: !!text.trim() && !at }
}

function CrsFinder({ list, value, usedBy }: { list: ListInfo; value?: string; usedBy: UsedByItem[] }) {
  const [rows, setRows] = useState<CrsRow[] | null>(null)
  const [cts, setCts] = useState<CtRow[]>([])
  const [err, setErr] = useState(false)
  const [text, setText] = useState("")
  const [kinds, setKinds] = useState<string[]>([])
  const [hideInactive, setHideInactive] = useState(true)
  const loc = useLocationInput()
  const t = useDeferredValue(text)
  useEffect(() => {
    loadCrs().then(setRows).catch(() => setErr(true))
    loadCts().then(setCts).catch(() => {})
  }, [])

  const shown = useMemo(
    () => (rows ? filterCrs(rows, { text: t, kinds, at: loc.at, hideInactive }) : []),
    [rows, t, kinds, loc.at, hideInactive]
  )
  const current = rows?.find((r) => r.id === value) || rows?.find((r) => r.c === value)
  const selIdx = current ? shown.indexOf(current) : -1

  return (
    <div className="refs-split">
      <div className="refs-content">
        <ListHeader list={list} />
        <div className="refs-toolbar">
          <input
            type="search"
            placeholder="EPSG code, name, datum or area (e.g. 23031, UTM 31N, North Sea)"
            aria-label="Search coordinate reference systems"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <input
            type="search"
            className={`refs-loc ${loc.invalid ? "invalid" : ""}`}
            placeholder="Covers lat, lon (e.g. 60.5, 2.8)"
            aria-label="Only CRSs whose area of use contains this latitude, longitude"
            title="Only CRSs whose area of use contains this point; the most local ones are listed first"
            value={loc.text}
            onChange={(e) => loc.setText(e.target.value)}
          />
          <label className="refs-check">
            <input type="checkbox" checked={hideInactive} onChange={(e) => setHideInactive(e.target.checked)} />
            Hide deprecated
          </label>
        </div>
        <div className="refs-kinds" role="group" aria-label="CRS kind">
          {CRS_KINDS.map((k) => (
            <button
              key={k.id}
              type="button"
              aria-pressed={kinds.includes(k.id)}
              onClick={() => setKinds((ks) => (ks.includes(k.id) ? ks.filter((x) => x !== k.id) : [...ks, k.id]))}
            >
              {k.label}
            </button>
          ))}
          <span className="muted">
            {rows ? `${shown.length.toLocaleString()} of ${rows.length.toLocaleString()} CRSs` : ""}
            {loc.invalid ? " · enter latitude, longitude in degrees" : loc.at ? " · smallest area of use first" : ""}
          </span>
        </div>
        {err ? (
          <div className="refs-empty">Could not load the CRS list.</div>
        ) : !rows ? (
          <div className="refs-empty muted">Loading coordinate reference systems...</div>
        ) : (
          <div className="refs-table refs-table-crs" role="table" aria-label="Coordinate reference systems">
            <div className="refs-row refs-head" role="row">
              <span role="columnheader">Code</span>
              <span role="columnheader">Name</span>
              <span role="columnheader">Kind</span>
              <span role="columnheader">Area of use</span>
            </div>
            <VirtualRows
              count={shown.length}
              selected={selIdx}
              renderRow={(i) => {
                const r = shown[i]
                return (
                  <div
                    key={r.id}
                    role="row"
                    className={`refs-row ${r.x ? "inactive" : ""} ${r === current ? "selected" : ""}`}
                    onClick={() => select(CRS_TYPE, r.id)}
                    title={r.ad || r.an || r.n}
                  >
                    <span className="refs-code">
                      {r.cs !== "EPSG" && <span className="muted">{r.cs}:</span>}
                      <Highlight text={r.c} term={t.replace(/^epsg\s*[:\s]+/i, "")} />
                    </span>
                    <span>
                      <Highlight text={r.n} term={t} />
                      {r.x === 1 && <span className="badge req">deprecated</span>}
                    </span>
                    <span className="refs-kind">{r.k}</span>
                    <span className="refs-desc-cell">{r.an || ""}</span>
                  </div>
                )
              }}
            />
          </div>
        )}
      </div>
      <aside className="refs-panel" aria-label="Details">
        {current ? (
          <CrsDetail r={current} rows={rows || []} cts={cts} />
        ) : (
          <p className="muted refs-hint">
            Select a CRS to see its datum, projection, units, area of use, transformations and WKT.
          </p>
        )}
        <UsedBy items={usedBy} type={list.t} />
      </aside>
    </div>
  )
}

function Field({ label, children }: { label: string; children?: React.ReactNode }) {
  if (children === undefined || children === null || children === 0 || children === "") return null
  return (
    <>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </>
  )
}

function BBoxText({ bb }: { bb: CrsRow["bb"] }) {
  if (!bb) return null
  const [w, s, e, n] = bb
  const lon = (v: number) => `${Math.abs(v)}°${v < 0 ? "W" : "E"}`
  const lat = (v: number) => `${Math.abs(v)}°${v < 0 ? "S" : "N"}`
  return (
    <span>
      {lat(s)} to {lat(n)}, {lon(w)} to {lon(e)}
    </span>
  )
}

function WktBlock({ detailKey }: { detailKey: string }) {
  const [d, setD] = useState<[string, string] | null | undefined>(undefined)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    setD(undefined)
    if (!open) return
    loadCrsDetail()
      .then((all) => setD(all[detailKey] || null))
      .catch(() => setD(null))
  }, [detailKey, open])
  return (
    <div className="refs-wkt">
      <button type="button" className="btn" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "▾" : "▸"} WKT and persistable reference
      </button>
      {open && d === undefined && <p className="muted">Loading...</p>}
      {open && d === null && <p className="muted">Not available.</p>}
      {open && d && (
        <>
          {d[0] && (
            <>
              <div className="refs-wkt-head">
                <span>OGC WKT2</span>
                <CopyButton text={d[0]} />
              </div>
              <pre>{d[0]}</pre>
            </>
          )}
          {d[1] && (
            <>
              <div className="refs-wkt-head">
                <span>Persistable reference</span>
                <CopyButton text={d[1]} />
              </div>
              <pre>{d[1]}</pre>
            </>
          )}
        </>
      )}
    </div>
  )
}

function CrsDetail({ r, rows, cts }: { r: CrsRow; rows: CrsRow[]; cts: CtRow[] }) {
  const id = `{{NAMESPACE}}:reference-data--${CRS_TYPE}:${r.id}:`
  const linkCrs = (crsId: string | 0, name: string | 0) => {
    if (!name) return null
    const target = crsId ? rows.find((x) => x.id === crsId) : undefined
    return target ? <a href={refsHash(CRS_TYPE, target.id)}>{name}</a> : <>{name}</>
  }
  const transformation = r.tfc ? cts.find((c) => `${c.cs}:${c.c}` === r.tfc) : undefined
  // transformations that start from this CRS (or its base geographic CRS)
  const baseCode = r.bid ? rows.find((x) => x.id === r.bid)?.c : undefined
  const related = cts.filter((c) => c.sc === `${r.cs}:${r.c}` || (baseCode && c.sc === `EPSG:${baseCode}`)).slice(0, 12)
  return (
    <section className="refs-panel-section">
      <h3>{r.n}</h3>
      <dl className="refs-dl">
        <Field label="Code">
          <code>
            {r.cs}:{r.c}
          </code>
        </Field>
        <Field label="Kind">{r.k}</Field>
        <Field label="Status">{r.x ? "Deprecated" : "Active"}</Field>
        <Field label="Base CRS">{linkCrs(r.bid, r.b)}</Field>
        <Field label="Source CRS">{linkCrs(r.srcid, r.src)}</Field>
        <Field label="Transformation">
          {r.tf ? (
            transformation ? (
              <a href={refsHash(CT_TYPE, transformation.id)}>
                {r.tf} ({r.tfc})
              </a>
            ) : (
              `${r.tf} (${r.tfc})`
            )
          ) : null}
        </Field>
        <Field label="Datum">{r.dt}</Field>
        <Field label="Projection">{r.p}</Field>
        <Field label="Coordinate system">{r.sys}</Field>
        <Field label="Unit">{r.un}</Field>
        <Field label="Area of use">
          {r.an ? (
            <>
              <strong>{r.an}</strong>
              {r.ad && r.ad !== r.an && <div>{r.ad}</div>}
              <div className="muted">
                <BBoxText bb={r.bb} />
              </div>
            </>
          ) : null}
        </Field>
        <Field label="Scope">{r.sc}</Field>
        <Field label="Remarks">{r.ds}</Field>
        <Field label="Revised">{r.r}</Field>
        <Field label="Record ID">
          <code className="refs-id">{id}</code>
        </Field>
      </dl>
      <div className="refs-actions">
        <CopyButton text={id} label="Copy ID" />
        <CopyButton text={window.location.href} label="Copy link" />
      </div>
      <WktBlock detailKey={`crs:${r.id}`} />
      {related.length > 0 && (
        <>
          <div className="refs-section-title">Transformations from {baseCode ? "its base CRS" : "this CRS"}</div>
          <ul className="refs-usedby">
            {related.map((c) => (
              <li key={c.id}>
                <a href={refsHash(CT_TYPE, c.id)}>{c.n}</a>
                <div className="refs-props">
                  {c.ac ? `±${c.ac} m · ` : ""}
                  {c.an || ""}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

// ---------------------------------------------------------------------------------------------------------------
// Coordinate transformations
// ---------------------------------------------------------------------------------------------------------------

function CtFinder({ list, value, usedBy }: { list: ListInfo; value?: string; usedBy: UsedByItem[] }) {
  const [rows, setRows] = useState<CtRow[] | null>(null)
  const [err, setErr] = useState(false)
  const [text, setText] = useState("")
  const [hideInactive, setHideInactive] = useState(true)
  const loc = useLocationInput()
  const t = useDeferredValue(text)
  useEffect(() => {
    loadCts().then(setRows).catch(() => setErr(true))
  }, [])
  const shown = useMemo(() => (rows ? filterCts(rows, { text: t, at: loc.at, hideInactive }) : []), [rows, t, loc.at, hideInactive])
  const current = rows?.find((r) => r.id === value) || rows?.find((r) => r.c === value)
  const selIdx = current ? shown.indexOf(current) : -1

  return (
    <div className="refs-split">
      <div className="refs-content">
        <ListHeader list={list} />
        <div className="refs-toolbar">
          <input
            type="search"
            placeholder="Code, name, source or target CRS, area (e.g. ED50 to WGS 84)"
            aria-label="Search coordinate transformations"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <input
            type="search"
            className={`refs-loc ${loc.invalid ? "invalid" : ""}`}
            placeholder="Covers lat, lon (e.g. 60.5, 2.8)"
            aria-label="Only transformations whose area of use contains this latitude, longitude"
            value={loc.text}
            onChange={(e) => loc.setText(e.target.value)}
          />
          <label className="refs-check">
            <input type="checkbox" checked={hideInactive} onChange={(e) => setHideInactive(e.target.checked)} />
            Hide deprecated
          </label>
          <span className="muted">{rows ? `${shown.length} of ${rows.length}` : ""}</span>
        </div>
        {err ? (
          <div className="refs-empty">Could not load the transformations.</div>
        ) : !rows ? (
          <div className="refs-empty muted">Loading transformations...</div>
        ) : (
          <div className="refs-table refs-table-ct" role="table" aria-label="Coordinate transformations">
            <div className="refs-row refs-head" role="row">
              <span role="columnheader">Code</span>
              <span role="columnheader">Name</span>
              <span role="columnheader">Accuracy</span>
              <span role="columnheader">Area of use</span>
            </div>
            <VirtualRows
              count={shown.length}
              selected={selIdx}
              renderRow={(i) => {
                const r = shown[i]
                return (
                  <div
                    key={r.id}
                    role="row"
                    className={`refs-row ${r.x ? "inactive" : ""} ${r === current ? "selected" : ""}`}
                    onClick={() => select(CT_TYPE, r.id)}
                    title={r.ds || r.n}
                  >
                    <span className="refs-code">{r.c}</span>
                    <span>
                      <Highlight text={r.n} term={t} />
                      {r.x === 1 && <span className="badge req">deprecated</span>}
                    </span>
                    <span className="refs-kind">{r.ac ? `±${r.ac} m` : ""}</span>
                    <span className="refs-desc-cell">{r.an || ""}</span>
                  </div>
                )
              }}
            />
          </div>
        )}
      </div>
      <aside className="refs-panel" aria-label="Details">
        {current ? <CtDetail r={current} /> : <p className="muted refs-hint">Select a transformation to see its details.</p>}
        <UsedBy items={usedBy} type={list.t} />
      </aside>
    </div>
  )
}

function CtDetail({ r }: { r: CtRow }) {
  const id = `{{NAMESPACE}}:reference-data--${CT_TYPE}:${r.id}:`
  const crsLink = (name: string | 0, code: string | 0) =>
    name ? (
      <a href={refsHash(CRS_TYPE, String(code).split(":")[1] || "")}>
        {name} {code ? `(${code})` : ""}
      </a>
    ) : null
  return (
    <section className="refs-panel-section">
      <h3>{r.n}</h3>
      <dl className="refs-dl">
        <Field label="Code">
          <code>
            {r.cs}:{r.c}
          </code>
        </Field>
        <Field label="Kind">{r.k}</Field>
        <Field label="Status">{r.x ? "Deprecated" : "Active"}</Field>
        <Field label="Source CRS">{crsLink(r.s, r.sc)}</Field>
        <Field label="Target CRS">{crsLink(r.t, r.tc)}</Field>
        <Field label="Method">{r.m}</Field>
        <Field label="Accuracy">{r.ac ? `±${r.ac} m` : null}</Field>
        <Field label="Area of use">
          {r.an ? (
            <>
              <strong>{r.an}</strong>
              {r.ad && r.ad !== r.an && <div>{r.ad}</div>}
              <div className="muted">
                <BBoxText bb={r.bb} />
              </div>
            </>
          ) : null}
        </Field>
        <Field label="Remarks">{r.ds}</Field>
        <Field label="Record ID">
          <code className="refs-id">{id}</code>
        </Field>
      </dl>
      <div className="refs-actions">
        <CopyButton text={id} label="Copy ID" />
        <CopyButton text={window.location.href} label="Copy link" />
      </div>
      <WktBlock detailKey={`ct:${r.id}`} />
    </section>
  )
}
