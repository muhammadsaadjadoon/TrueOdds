import { useEffect, useState } from 'react'
import { ArrowLeft, Printer } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { api, character, day, eventOf, METHODS, MODELS, num, ORDER, pct, pickOf, pts, rowOf, soft, type FullProject } from '../api'
import { Diagram, Gains, Need, reach } from '../parts/charts'
import { Loading } from '../parts/ui'
import { helpsFrom } from './DataNeeded'
import { loudest, why } from './Summary'

export default function Report() {
  const { id = '' } = useParams(), [p, setP] = useState<FullProject | null>(null), [error, setError] = useState('')
  useEffect(() => { api.project(id).then((x) => { setP(x); document.title = `${x.name}, calibration report` }, (e: Error) => setError(e.message)) }, [id])
  if (error || (p && !p.result)) return <p className="alert">{error || 'The study is not finished.'} <Link to={`/projects/${id}`}>Back</Link></p>
  if (!p) return <Loading rows={6} />
  const r = p.result!, k = pickOf(r), raw = rowOf(r, k.model, 'raw'), b = loudest(raw), models = [...new Set(r.rows.map((x) => x.model))], off = r.groups.filter((g) => g.after.off), ev = eventOf(r), top = reach([raw.curve, k.curve]), test = r.parts.at(-1)!
  return (
    <div className="report"><div className="report-bar"><Link to={`/projects/${id}`} className="btn"><ArrowLeft size={17} />Back</Link><button type="button" className="btn main" onClick={() => window.print()}><Printer size={17} />Print or save as PDF</button></div>
      <article><header><span className="brand"><img src="/logo.svg" width={28} height={28} alt="" /><span>TrueOdds</span></span><span>{day(new Date().toISOString())}</span></header><h1>{p.name}</h1><p className="lead">{k.method === 'raw' ? `${MODELS[k.model]} can be used as it is. None of the repairs was better.` : `${MODELS[k.model]} with ${soft(METHODS[k.method].name)}. The average distance between promise and reality falls from ${pts(raw.ece)} to ${pts(k.ece)} points.`}</p>
        <section><h2>The question</h2><p>{num(r.parts.reduce((a, q) => a + q.rows, 0))} cases. The event is “{ev}”, and it happened in {pct(r.base, 1)} of them. Raw model: {character(raw).word.toLowerCase()}. When it said {pct(b.said)}, the event happened in {pct(b.real)} of {num(b.n)} cases.</p></section>
        <section className="two-plots"><figure><Diagram bins={raw.curve} tone="raw" top={top} height={300} event={ev} /><figcaption>Before, {pts(raw.ece)} points</figcaption></figure><figure><Diagram bins={k.curve} tone="true" top={top} height={300} event={ev} /><figcaption>After, {pts(k.ece)} points</figcaption></figure></section>
        <section><h2>Why this choice</h2><ul className="ticks">{why(r).map((t) => <li key={t}>{t}</li>)}</ul></section>
        <section><h2>All results</h2><p className="muted">Calibration error in points, and the Brier score below it. {num(test.rows)} test cases{test.from ? `, ${test.from} to ${test.to}` : ''}.</p><div className="table-box"><table className="list"><thead><tr><th scope="col">Model</th>{ORDER.map((m) => <th key={m} scope="col" className="r">{METHODS[m].name}</th>)}</tr></thead><tbody>{models.map((m) => <tr key={m}><th scope="row">{MODELS[m]}</th>{ORDER.map((o) => { const x = rowOf(r, m, o); return <td key={o} className={`r ${x.id === k.id ? 'strong true-text' : ''}`}>{pts(x.ece)}<small>{x.brier.toFixed(4)}</small></td> })}</tr>)}</tbody></table></div></section>
        <section><h2>Is the change real?</h2><Gains rows={ORDER.filter((m) => m !== 'raw').map((m) => rowOf(r, k.model, m))} by="against_ece" /><p className="muted">Change of the calibration error against the raw chances, with a 95% range.</p></section>
        <section><h2>How many cases does a repair need?</h2><Need r={r} height={290} /><p>Platt scaling is better than no repair {helpsFrom(r, 'platt') ? `from about ${num(helpsFrom(r, 'platt')!)} cases on` : 'in none of the sizes'}. Isotonic regression {helpsFrom(r, 'isotonic') ? `from about ${num(helpsFrom(r, 'isotonic')!)}` : 'in none of them'}.</p></section>
        <section><h2>Limits</h2><ul className="ticks"><li>{off.length ? `${num(off.length)} of ${num(r.groups.length)} groups still ${off.length === 1 ? 'gets' : 'get'} wrong chances${off.length > 3 ? ', first of all' : ':'} ${off.slice(0, 3).map((g) => `${g.column.replaceAll('_', ' ')} ${g.value} (${pct(g.after.said, 1)} promised, ${pct(g.after.real, 1)} real)`).join(', ')}.` : 'No group with at least 150 test cases gets clearly wrong chances.'}</li><li>The chances are honest for cases like those of the past. They must be watched when the world changes.</li>{r.notes.map((n) => <li key={n}>{n}</li>)}</ul></section></article></div>
  )
}
