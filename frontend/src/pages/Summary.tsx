import { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { character, eventOf, METHODS, MODELS, num, pct, pickOf, pts, rowOf, soft, type FullProject, type Result, type Row } from '../api'
import { Diagram, reach } from '../parts/charts'
import { Card, Hundred, Seg } from '../parts/ui'

/** The group in which the raw promise was furthest from reality, weighted by its number of cases. */
export const loudest = (raw: Row) => raw.curve.reduce((a, b) => (Math.abs(b.said - b.real) * Math.sqrt(b.n) > Math.abs(a.said - a.real) * Math.sqrt(a.n) ? b : a))

export function why(r: Result): string[] {
  const k = pickOf(r), raw = rowOf(r, k.model, 'raw'), sure = k.against.low > 0, out = []
  out.push(k.model === 'own' ? `${METHODS[k.method].name} had the smallest error inside the cases that teach the repair, or a simpler method was as good.` : `${MODELS[k.model]} with ${soft(METHODS[k.method].name)} had the smallest Brier score inside the cases that teach the repair.`)
  if (k.method === 'raw') out.push('The raw chances were already the best choice. No repair was needed.')
  else out.push(sure ? `On the test cases, the Brier score fell from ${raw.brier.toFixed(4)} to ${k.brier.toFixed(4)}. This is more than luck.` : `The Brier score changed only from ${raw.brier.toFixed(4)} to ${k.brier.toFixed(4)}, which could be luck. The chances themselves ${k.against_ece.low > 0 ? 'are clearly closer to reality' : 'did not get clearly better either'}.`)
  out.push(Math.abs(k.auc - raw.auc) < 0.0005 ? `The order of the cases is the same as before (AUC ${k.auc.toFixed(3)}). Only the numbers changed.` : `The order of the cases changed a little, because steps give many cases the same chance (AUC ${raw.auc.toFixed(3)} before, ${k.auc.toFixed(3)} now).`)
  out.push(k.honest.p >= 0.05 ? 'The error that is left is not larger than luck would make it.' : `The error that is left (${pts(k.ece)} points) is still larger than luck (${pts(k.honest.floor)}).${Math.abs(r.test_base - r.cal_base) > 0.01 ? ` The event happened in ${pct(r.cal_base, 1)} of the repair cases, but in ${pct(r.test_base, 1)} of the test cases.` : ''}`)
  return out
}

export default function Summary({ p }: { p: FullProject }) {
  const r = p.result!, k = pickOf(r), raw = rowOf(r, k.model, 'raw'), [view, setView] = useState<'raw' | 'true'>('true'), b = loudest(raw), ev = eventOf(r), top = reach([raw.curve, k.curve]), off = r.groups.filter((g) => g.after.off).length, same = k.method === 'raw'
  const lines: [string, string, string, string][] = [['Calibration error', `${pts(raw.ece)} pts`, `${pts(k.ece)} pts`, 'Average distance between promise and reality'], ['Largest distance', `${pts(raw.worst)} pts`, `${pts(k.worst)} pts`, 'The worst of 15 groups'], ['Brier score', raw.brier.toFixed(4), k.brier.toFixed(4), 'Mean squared error, 0 is perfect'], ['Log loss', raw.logloss.toFixed(3), k.logloss.toFixed(3), 'Punishes wrong certainty'], ['Ranking (AUC)', raw.auc.toFixed(3), k.auc.toFixed(3), 'A repair should not change this']]
  return (
    <div className="stack">
      <section className="card verdict"><div><span className={`tag ${same ? 'table' : 'scores'}`}>{MODELS[k.model]}: {character(raw).word.toLowerCase()}</span><h2>When it said {pct(b.said)}, it happened {pct(b.real)} of the time</h2><p>{same ? 'Overall, this model is honest enough. None of the repairs was better.' : <>{METHODS[k.method].name} repairs this. The average distance to reality falls from <b>{pts(raw.ece)}</b> to <b>{pts(k.ece)} points</b>.</>}</p><div className="row"><Link to="use" className="btn main">Use it on new cases<ArrowRight size={17} /></Link><Link to="reliability" className="btn">See the details</Link></div></div>
        <div className="people"><figure><Hundred share={b.said} tone="raw" /><figcaption><b>{pct(b.said)} promised</b> by the model, in {num(b.n)} cases</figcaption></figure><figure><Hundred share={b.real} /><figcaption><b>{pct(b.real)} really</b>: {ev}</figcaption></figure></div></section>
      <div className="grid wide-left"><Card title="Promise and reality" text="Each point is a group of test cases. On the dotted line, promises are kept." aside={!same && <Seg value={view} options={[['raw', 'Before'], ['true', 'After']]} onPick={setView} name="Repair" />}><Diagram bins={view === 'raw' || same ? raw.curve : k.curve} ghost={view === 'true' && !same ? raw.curve : undefined} tone={same ? 'true' : view} top={top} event={ev} /></Card>
        <Card title="What changed" className="flush"><table className="list compare"><thead><tr><th scope="col">Measure</th><th scope="col" className="r">Before</th><th scope="col" className="r">After</th></tr></thead><tbody>{lines.map(([n, a, c, t]) => <tr key={n}><th scope="row">{n}<small>{t}</small></th><td className="r">{a}</td><td className="r strong">{c}</td></tr>)}</tbody></table><p className="note">A perfectly honest model would show a calibration error of about {pts(k.honest.floor)} points on this many cases, only by luck.</p></Card></div>
      <div className="grid two"><Card title="Why this choice"><ul className="ticks">{why(r).map((t) => <li key={t}>{t}</li>)}</ul></Card>
        <Card title="How it was tested"><ol className="parts">{r.parts.map((x) => <li key={x.name} style={{ flexGrow: x.rows }} className={x.name.toLowerCase()}><strong>{x.name}</strong><span>{num(x.rows)} cases</span><small>{x.from ? `${x.from} to ${x.to}` : 'random'}</small></li>)}</ol><p className="muted">The repair never saw a case of the test part. {r.by_time && 'The test holds the newest cases, like in real life.'}</p>{off > 0 && <p className="note warn">{num(off)} {off === 1 ? 'group still gets' : 'groups still get'} wrong chances. <Link to="groups">See {off === 1 ? 'it' : 'them'}</Link></p>}{r.notes.length > 0 && <ul className="notes">{r.notes.map((n) => <li key={n}>{n}</li>)}</ul>}</Card></div>
    </div>
  )
}
