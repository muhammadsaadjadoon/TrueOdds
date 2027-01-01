import { useEffect, useState } from 'react'
import { Activity } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, num, pct, pts, STATE, type Watch } from '../api'
import { useSession } from '../session'
import { Diagram, reach, Timeline } from '../parts/charts'
import { Card, Chip, Empty, Loading, PageHead, Seg } from '../parts/ui'

const ADVICE = { waiting: 'At least 30 outcomes are needed before anything can be said.', fits: 'The difference between promise and reality is small, or as large as luck makes it. Nothing to do.', high: 'The event happens less often than promised. Collect the newest outcomes and run the study again with them.', low: 'The event happens more often than promised. Collect the newest outcomes and run the study again with them.' }

export default function Monitor() {
  const { projects } = useSession(), [query, setQuery] = useSearchParams(), ready = projects.filter((p) => p.status === 'done'), asked = ready.find((p) => p.id === query.get('project')), p = asked ?? ready.find((x) => x.live.state === 'high' || x.live.state === 'low') ?? ready.find((x) => x.live.known > 0) ?? ready[0]
  const [w, setW] = useState<{ id: string; data: Watch } | null>(null), [error, setError] = useState(''), [view, setView] = useState<'raw' | 'true'>('true'), id = p?.id, known = p?.live.known
  useEffect(() => { if (!id) return; let on = true; api.watch(id).then((d) => { if (on) setW({ id, data: d }) }, (e: Error) => setError(e.message)); return () => { on = false } }, [id, known])
  const d = w && w.id === id ? w.data : null, r = d?.recent, ends = d?.curves
  return (
    <>
      <PageHead title="Monitor" text="Do the models still keep their promises in real use?">{ready.length > 1 && p && <select aria-label="Project" value={p.id} onChange={(e) => setQuery({ project: e.target.value })}>{ready.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}{p && <Link to={`/projects/${p.id}/use`} className="btn main">Send cases</Link>}</PageHead>
      {error && <p className="alert" role="alert">{error}</p>}
      {!p ? <Card><Empty icon={<Activity size={26} />} title="Nothing to watch yet" text="Create a project first. Its predictions are watched here."><Link to="/new" className="btn main">New project</Link></Empty></Card> : !d ? <Loading rows={5} />
        : !d.series.length ? <Card><Empty icon={<Activity size={26} />} title="No outcomes yet" text={p.live.predictions ? 'Your predictions are waiting for reality. Open a delivery and add what happened.' : 'Send new cases to this project. When you know what happened, add it.'}><Link to={p.live.predictions ? '/predictions' : `/projects/${p.id}/use`} className="btn main">{p.live.predictions ? 'Open predictions' : 'Send cases'}</Link></Empty></Card>
          : <div className="stack">
            <section className={`card status ${r!.state}`}><div><Chip state={r!.state} /><h2>{r!.state === 'waiting' ? STATE.waiting : `The last ${d.series.length > 1 ? `${Math.min(3, d.series.length)} deliveries` : 'delivery'} promised ${pct(r!.said!, 1)}. Really it was ${pct(r!.real!, 1)}.`}</h2><p className="muted">{ADVICE[r!.state]}</p></div><dl><div><dt>Outcomes, in total</dt><dd>{num(d.all.known)}</dd></div><div><dt>Promised, in total</dt><dd>{pct(d.all.said!, 1)}</dd></div><div><dt>Really, in total</dt><dd>{pct(d.all.real!, 1)}</dd></div><div><dt>Raw model said</dt><dd>{pct(d.all.raw!, 1)}</dd></div></dl></section>
            <Card title="Delivery by delivery" text="The bar is the promise. The dot is what happened, with its 95% range."><Timeline series={d.series} /></Card>
            {ends && d.errors && <div className="grid wide-left"><Card title="Promise and reality in real use" text={`All ${num(d.all.known)} known outcomes`} aside={<Seg value={view} options={[['raw', 'Raw model'], ['true', 'Honest chances']]} onPick={setView} name="Chances" />}><Diagram bins={view === 'raw' ? ends.raw : ends.chance} ghost={view === 'raw' ? undefined : ends.raw} tone={view} top={reach([ends.raw, ends.chance])} event="ended with the event" /></Card>
              <Card title="Was the repair worth it?"><p className="lead">{d.errors.chance < d.errors.raw ? <>In real use, the repaired chances were wrong by <b>{pts(d.errors.chance)}</b> points on average. The raw ones would have been wrong by <b>{pts(d.errors.raw)}</b>.</> : <>So far, the repaired chances ({pts(d.errors.chance)} points) are not closer to reality than the raw ones ({pts(d.errors.raw)} points). {d.all.known < 1000 ? 'With more outcomes, this becomes clearer.' : 'Think about running the study again with new cases.'}</>}</p><div className="versus">{([['Raw model', d.errors.raw, 'raw'], ['Honest chances', d.errors.chance, 'true']] as const).map(([n, v, t]) => <div key={n}><span>{n}<b>{pts(v)}</b></span><i><u className={t} style={{ width: `${(v / Math.max(d.errors!.raw, d.errors!.chance, 0.001)) * 100}%` }} /></i></div>)}</div><p className="muted">With few outcomes, luck alone makes an error of several points.</p></Card></div>}</div>}
    </>
  )
}
