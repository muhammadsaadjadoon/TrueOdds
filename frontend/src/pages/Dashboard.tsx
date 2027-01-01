import { useCallback, useEffect, useState } from 'react'
import { Activity, ArrowRight, Database, FolderKanban, ListChecks, Plus, Target, TriangleAlert } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ago, api, eventOf, METHODS, MODELS, num, pct, pts, soft, type Method, type ModelId, type Overview, type Sample } from '../api'
import { useSession } from '../session'
import { Diagram } from '../parts/charts'
import { Card, Chip, Empty, Loading, PageHead, Seg } from '../parts/ui'
import { ProjectTable } from './Projects'

const hello = () => { const h = new Date().getHours(); return h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening' }
const bins = (v: [number, number][]) => v.map(([said, real]) => ({ said, real, low: real, high: real, n: 1 }))

export default function Dashboard() {
  const { user, projects } = useSession(), [d, setD] = useState<Overview | null>(null), [samples, setSamples] = useState<Sample[]>([]), [error, setError] = useState(''), [view, setView] = useState<'raw' | 'true'>('true'), [which, setWhich] = useState('')
  const load = useCallback(() => { api.overview().then(setD, (e: Error) => setError(e.message)) }, [])
  useEffect(load, [load, projects])
  useEffect(() => { api.samples().then(setSamples, () => undefined) }, [])
  const title = user!.guest ? hello() : `${hello()}, ${user!.name.split(' ')[0]}`
  if (error) return <p className="alert" role="alert">{error}</p>
  if (!d) return <Loading rows={5} />
  if (!d.projects.length) return (
    <><PageHead title={title} text="Let us see if your model means what it says."><Link to="/new" className="btn main"><Plus size={18} />New project</Link></PageHead>
      <Card title="Start with a ready example" text="Each one takes less than a minute."><div className="starters">{samples.map((s) => <Link key={s.id} to={`/new?sample=${s.id}`}><span className={`tag ${s.mode}`}>{s.mode === 'scores' ? 'Finished scores' : 'Table of cases'}</span><h3>{s.about}</h3><p>{s.text}</p><small>{num(s.rows)} cases. {s.source}</small><strong>Open {s.title.toLowerCase()}<ArrowRight size={17} /></strong></Link>)}</div></Card>
      <div className="grid three"><Card><span className="big-icon"><Target size={22} /></span><h2>Check</h2><p className="muted">When the model says 80%, does it happen 80 times out of 100? The reliability diagram shows it.</p></Card><Card><span className="big-icon"><Database size={22} /></span><h2>Repair</h2><p className="muted">Platt scaling, isotonic regression and two more methods compete. Untouched cases decide.</p></Card><Card><span className="big-icon"><Activity size={22} /></span><h2>Watch</h2><p className="muted">New cases get honest chances. When the outcomes arrive, the monitor compares them with the promise.</p></Card></div></>
  )
  const ready = d.projects.filter((p) => p.summary), p = ready.find((x) => x.id === which) ?? ready[0], s = p?.summary
  const sets = s ? [bins(s.curve_before), bins(s.curve_after)] : [], top = [0.25, 0.5, 0.75, 1].find((v) => sets.flat().every((b) => b.said <= v && b.real <= v)) ?? 1, [model, method] = (s?.pick.split('-') ?? []) as [ModelId, Method]
  return (
    <>
      <PageHead title={title} text={d.alarms ? `${d.alarms} ${d.alarms === 1 ? 'model does' : 'models do'} not keep ${d.alarms === 1 ? 'its' : 'their'} promise.` : d.known ? 'All models with outcomes keep their promise.' : 'Your models are ready. Send new cases to start watching them.'} />
      <div className="kpis">
        <div className="card kpi"><span className="big-icon"><Target size={21} /></span><p>Calibration error</p><strong>{d.after === null ? 'none yet' : <>{pts(d.after)}<small>points</small></>}</strong><em>{d.before !== null && `${pts(d.before)} before the repair`}</em></div>
        <Link to="/projects" className="card kpi"><span className="big-icon"><FolderKanban size={21} /></span><p>Projects</p><strong>{num(d.projects.length)}</strong><em>{num(ready.length)} ready to use</em></Link>
        <Link to="/predictions" className="card kpi"><span className="big-icon"><ListChecks size={21} /></span><p>Predictions</p><strong>{num(d.predictions)}</strong><em>{num(d.known)} with a known outcome</em></Link>
        <Link to="/monitor" className={`card kpi ${d.alarms ? 'alarm' : ''}`}><span className="big-icon"><TriangleAlert size={21} /></span><p>Broken promises</p><strong>{num(d.alarms)}</strong><em>{d.alarms ? 'Open the monitor' : 'Nothing to do'}</em></Link>
      </div>
      <div className="grid wide-left">
        {s ? <Card title="Promise and reality" text={`${MODELS[model]}, ${soft(METHODS[method].name)}`} aside={<div className="row">{ready.length > 1 && <select aria-label="Project" value={p.id} onChange={(e) => setWhich(e.target.value)}>{ready.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}<Seg value={view} options={[['raw', 'Before'], ['true', 'After']]} onPick={setView} name="Repair" /></div>}>
          <Diagram bins={view === 'raw' ? sets[0] : sets[1]} ghost={view === 'raw' ? undefined : sets[0]} tone={view} top={top} ranges={false} height={350} event={eventOf(s)} /><p className="note">{view === 'raw' ? `On average, the promise was wrong by ${pts(s.before)} points.` : `After the repair, it is wrong by ${pts(s.after)} points. A perfectly honest model would show about ${pts(s.floor)} by luck.`}</p></Card>
          : <Card title="Promise and reality"><Empty icon={<Target size={26} />} title="The first study is running" text="The diagram appears here when it is done." /></Card>}
        <Card title="Latest deliveries" aside={d.batches.length > 0 && <Link to="/predictions" className="more">See all</Link>}>{d.batches.length ? <ul className="feed">{d.batches.map((b) => <li key={b.id}><Link to={`/predictions/${b.id}`}><span><strong>{b.name}</strong><small>{b.project}, {ago(b.created)}</small></span><span><b>{pct(b.mean, 1)}</b><small>{b.real === null ? 'expected' : `really ${pct(b.real, 1)}`}</small></span><Chip state={b.state} /></Link></li>)}</ul>
          : <Empty icon={<ListChecks size={26} />} title="No predictions yet" text="Open a project and send new cases to it.">{ready[0] && <Link to={`/projects/${ready[0].id}/use`} className="btn main">Send cases</Link>}</Empty>}</Card>
      </div>
      <Card title="Projects" aside={<Link to="/projects" className="more">See all</Link>} className="flush"><ProjectTable list={d.projects.slice(0, 5)} /></Card>
    </>
  )
}
