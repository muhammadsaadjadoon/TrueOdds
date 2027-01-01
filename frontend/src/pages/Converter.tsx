import { useEffect, useState } from 'react'
import { SlidersHorizontal } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, convert, eventOf, METHODS, MODELS, num, ORDER, pct, pickOf, rowOf, type FullProject } from '../api'
import { useSession } from '../session'
import { Maps } from '../parts/charts'
import { Card, Empty, Hundred, Loading, PageHead } from '../parts/ui'

export default function Converter() {
  const { projects } = useSession(), [query, setQuery] = useSearchParams(), ready = projects.filter((p) => p.status === 'done'), p = ready.find((x) => x.id === query.get('project')) ?? ready[0], id = p?.id
  const [full, setFull] = useState<FullProject | null>(null), [error, setError] = useState(''), [v, setV] = useState(0.8)
  useEffect(() => { if (!id) return; let on = true; api.project(id).then((x) => { if (on) setFull(x) }, (e: Error) => setError(e.message)); return () => { on = false } }, [id])
  const f = full && full.id === id ? full : null, r = f?.result, k = r ? pickOf(r) : null, used = f?.method ?? 'raw', q = r && k ? convert(rowOf(r, k.model, used).map, v) : 0
  return (
    <>
      <PageHead title="Converter" text="Your model says a number. What is it really worth?">{ready.length > 1 && p && <select aria-label="Project" value={p.id} onChange={(e) => setQuery({ project: e.target.value })}>{ready.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}</PageHead>
      {error && <p className="alert" role="alert">{error}</p>}
      {!p ? <Card><Empty icon={<SlidersHorizontal size={26} />} title="No project yet" text="The converter uses the repair of a finished project."><Link to="/new" className="btn main">New project</Link></Empty></Card> : !r || !k ? <Loading rows={4} />
        : <div className="stack"><section className="card convert"><div><p className="muted">{MODELS[k.model]} says</p><strong className="raw-text">{pct(v)}</strong><input type="range" min={0} max={100} value={Math.round(v * 100)} aria-label="Chance of the model in percent" style={{ '--v': pct(v) } as React.CSSProperties} onChange={(e) => setV(Number(e.target.value) / 100)} /><div className="row">{[0.05, 0.2, 0.5, 0.8, 0.95].map((x) => <button key={x} type="button" className="btn tiny" aria-pressed={Math.abs(v - x) < 0.001} onClick={() => setV(x)}>{pct(x)}</button>)}</div></div>
          <div><p className="muted">It is worth</p><strong className="true-text">{pct(q, 1)}</strong><Hundred share={q} /><p>Out of 100 such cases, about <b>{num(Math.round(q * 100))}</b> end with the event: {eventOf(r)}.</p></div></section>
          <div className="grid two"><Card title="The whole scale"><Maps rows={ORDER.map((m) => rowOf(r, k.model, m))} on={used} /></Card><Card title="What the other methods say" className="flush"><div className="table-box"><table className="list"><thead><tr><th scope="col">Method</th><th scope="col">What it learned</th><th scope="col" className="r">{pct(v)} becomes</th></tr></thead><tbody>{ORDER.map((m) => { const x = rowOf(r, k.model, m); return <tr key={m} className={m === used ? 'on' : ''}><th scope="row"><span className={`swatch m-${m}`} />{METHODS[m].name}{m === used && <small>in use</small>}</th><td className="wrap">{x.words}</td><td className="r strong">{pct(convert(x.map, v), 1)}</td></tr> })}</tbody></table></div></Card></div></div>}
    </>
  )
}
