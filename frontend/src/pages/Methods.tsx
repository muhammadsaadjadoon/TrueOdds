import { useState } from 'react'
import { api, METHODS, MODELS, num, ORDER, pickOf, pts, rowOf, soft, type FullProject, type Method, type ModelId, type Result, type Row } from '../api'
import { useSession } from '../session'
import { Gains, Maps } from '../parts/charts'
import { Card, Seg } from '../parts/ui'

type Measure = 'ece' | 'brier' | 'logloss' | 'auc'
const MEASURES: [Measure, string, string, (v: number) => string][] = [['ece', 'Calibration error', 'Average distance between promise and reality, in points. Lower is better.', pts], ['brier', 'Brier score', 'Mean squared error of the chances. Lower is better. It also rewards knowledge, not only honesty.', (v) => v.toFixed(4)], ['logloss', 'Log loss', 'Punishes wrong certainty hard. Lower is better.', (v) => v.toFixed(3)], ['auc', 'Ranking (AUC)', 'How well the cases are ordered. A repair keeps the order, so this hardly moves. Higher is better.', (v) => v.toFixed(3)]]

export default function Methods({ r, p, onChange }: { r: Result; p: FullProject; onChange: () => void }) {
  const k = pickOf(r), { toast } = useSession(), models = [...new Set(r.rows.map((x) => x.model))], [m, setM] = useState<Measure>('ece'), [model, setModel] = useState<ModelId>(k.model), [on, setOn] = useState<Method>(k.method), [by, setBy] = useState<'against_ece' | 'against'>('against_ece'), [busy, setBusy] = useState(false)
  const def = MEASURES.find((x) => x[0] === m)!, good = (x: Row) => (m === 'auc' ? x.auc : -x[m]), mine = ORDER.map((o) => rowOf(r, model, o)), x = rowOf(r, model, on)
  const use = async () => { setBusy(true); try { await api.change(p.id, { method: on }); onChange(); toast(`New cases now use ${soft(METHODS[on].name)}.`) } catch (e) { toast((e as Error).message, true) } setBusy(false) }
  return (
    <div className="stack">
      <Card title="Compare" text={def[2]} aside={<Seg value={m} options={MEASURES.map(([v, s]) => [v, s])} onPick={setM} name="Measure" />}><div className="table-box"><table className="matrix"><thead><tr><th scope="col">Model</th>{ORDER.map((o) => <th key={o} scope="col">{METHODS[o].name}</th>)}</tr></thead><tbody>{models.map((q) => { const row = ORDER.map((o) => rowOf(r, q, o)), v = row.map(good), hi = Math.max(...v), lo = Math.min(...v); return <tr key={q}><th scope="row">{MODELS[q]}</th>{row.map((c, i) => <td key={c.id}><button type="button" aria-pressed={q === model && c.method === on} className={`${c.id === k.id ? 'pick' : ''}`} style={{ '--v': hi === lo ? 0.5 : (v[i] - lo) / (hi - lo) } as React.CSSProperties} onClick={() => { setModel(q); setOn(c.method) }}>{def[3](c[m])}</button></td>)}</tr> })}</tbody></table></div><p className="legend"><span className="pick">Recommended</span><span>Stronger blue is better within a row. Choose a field for its details.</span></p></Card>
      <div className="grid two"><Card title={`How ${soft(MODELS[model])} is repaired`} text="A raw chance on the left becomes the chance on the curve."><Maps rows={mine} on={on} height={430} /><div className="method-keys">{ORDER.map((o) => <button key={o} type="button" aria-pressed={o === on} className={`m-${o}`} onClick={() => setOn(o)}>{METHODS[o].name}</button>)}</div></Card>
        <div className="stack"><Card title={METHODS[on].name}><p className="lead">{METHODS[on].what}</p><dl className="facts"><div><dt>What it learned</dt><dd className="formula">{x.words}</dd></div><div><dt>Calibration error</dt><dd>{pts(x.ece)} points</dd></div><div><dt>Brier score</dt><dd>{x.brier.toFixed(4)}</dd></div></dl>{model === k.model ? <button type="button" className="btn main" disabled={busy || p.method === on} onClick={use}>{p.method === on ? 'In use for new cases' : 'Use this method for new cases'}</button> : <p className="muted">New cases are scored by {soft(MODELS[k.model])}, the recommended model.</p>}</Card>
          <Card title="Better than raw?" aside={<Seg value={by} options={[['against_ece', 'Error'], ['against', 'Brier']]} onPick={setBy} name="Measure of the gain" />}><Gains rows={mine.filter((q) => q.method !== 'raw')} by={by} /><p className="muted">Change against the raw chances, with a 95% range from redrawn test cases. {num(r.parts.at(-1)!.rows)} cases.</p></Card></div></div>
    </div>
  )
}
