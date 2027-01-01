import { METHODS, MODELS, num, ORDER, pickOf, type Method, type Result } from '../api'
import { Need } from '../parts/charts'
import { Card } from '../parts/ui'

type Repair = Exclude<Method, 'raw'>
export const helpsFrom = (r: Result, m: Repair) => { const i = r.need.methods[m].findIndex((p, j, all) => p.mid < r.need.raw && all.slice(j).every((q) => q.mid < r.need.raw)); return i < 0 ? null : r.need.sizes[i] }

export default function DataNeeded({ r }: { r: Result }) {
  const keys = ORDER.filter((m) => m !== 'raw') as Repair[], k = pickOf(r), n = r.need.sizes, iso = r.need.methods.isotonic, pl = r.need.methods.platt, turn = n.findIndex((_, i) => iso.slice(i).every((p, j) => p.mid <= pl[i + j].mid)), first = (iso[0].mid - pl[0].mid) / r.need.raw
  return (
    <div className="stack"><Card title={`${MODELS[k.model]}: the more cases, the better the repair`} text="Brier score on the test cases. Each point is the mean of many random selections. Lower is better."><Need r={r} /><p className="need-key">{ORDER.map((m) => <span key={m}><span className={`swatch m-${m}`} />{METHODS[m].name}</span>)}</p></Card>
      <div className="grid two"><Card title="From when on does it help?" className="flush"><div className="table-box"><table className="list"><thead><tr><th scope="col">Method</th><th scope="col" className="r">Better than raw from</th><th scope="col" className="r">With all cases</th></tr></thead><tbody>{keys.map((m) => { const h = helpsFrom(r, m); return <tr key={m}><th scope="row"><span className={`swatch m-${m}`} />{METHODS[m].name}</th><td className="r strong">{h ? `${num(h)} cases` : 'never here'}</td><td className="r">{r.rows.find((x) => x.model === k.model && x.method === m)!.brier.toFixed(4)}</td></tr> })}</tbody></table></div></Card>
        <Card title="What this means"><ul className="ticks"><li>With {num(n[0])} cases, isotonic regression is {first > 0 ? `${num(first * 100, 1)}% worse than Platt scaling. It learns the noise` : 'not worse than Platt scaling here'}.</li><li>{turn >= 0 ? `From about ${num(n[turn])} cases on, isotonic regression is at least as good as Platt scaling.` : 'Even with many cases, isotonic regression does not overtake Platt scaling here. The mistake of this model has a simple shape.'}</li><li>Rule of thumb: below 1,000 cases use Platt scaling or temperature scaling. Above, compare them.</li><li>These cases must be new to the model. Cases it was trained on make it look more honest than it is.</li></ul></Card></div></div>
  )
}
