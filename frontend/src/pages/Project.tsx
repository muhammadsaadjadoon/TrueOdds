import { useCallback, useEffect, useState } from 'react'
import { Check, Ellipsis, FileText, LoaderCircle } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, eventOf, num, pct, type FullProject } from '../api'
import { useSession } from '../session'
import { Card, Chip, Dialog, Empty, Loading, PageHead, useOutside } from '../parts/ui'
import Summary from './Summary'
import Reliability from './Reliability'
import Methods from './Methods'
import DataNeeded from './DataNeeded'
import Groups from './Groups'
import Use from './Use'

const TITLE: Record<string, [string, string]> = { reliability: ['Reliability', 'Is a promised 30% really 30%?'], methods: ['Methods', 'Every model with every repair, on the same untouched cases.'], data: ['Data needed', 'How many past cases does a repair need before it helps?'], groups: ['Groups', 'A model can be right on average and wrong for a part of the cases.'], use: ['Use it', 'Give new cases honest chances.'] }

export default function ProjectPage() {
  const { id = '', tab = '' } = useParams(), { toast, refresh } = useSession(), go = useNavigate(), [p, setP] = useState<FullProject | null>(null), [error, setError] = useState(''), [menu, setMenu] = useState(false), [ask, setAsk] = useState<'' | 'rename' | 'delete'>(''), [name, setName] = useState('')
  const box = useOutside(menu, useCallback(() => setMenu(false), []))
  const load = useCallback(() => api.project(id).then(setP, (e: Error) => setError(e.message)), [id])
  useEffect(() => { load() }, [load])
  useEffect(() => { if (p) document.title = `${TITLE[tab] ? `${TITLE[tab][0]}, ` : ''}${p.name} | TrueOdds` }, [p, tab])
  const running = p?.status === 'running'
  useEffect(() => { if (!running) return; const t = setInterval(load, 900); return () => { clearInterval(t); refresh() } }, [running, load, refresh])
  if (error) return <Card><Empty icon={<FileText size={26} />} title="This project cannot be opened" text={error}><Link to="/projects" className="btn main">All projects</Link></Empty></Card>
  if (!p) return <Loading rows={5} />
  const run = async (work: () => Promise<unknown>, after?: () => void) => { try { await work(); after?.() } catch (e) { toast((e as Error).message, true) } }, again = () => run(() => api.rerun(id), () => { setMenu(false); load(); refresh() })
  const r = p.result, head = TITLE[tab], changed = () => { load(); refresh() }
  return (
    <>
      <PageHead title={head?.[0] ?? p.name} text={head?.[1] ?? (r ? `${num(r.parts.reduce((a, b) => a + b.rows, 0))} cases. Event: ${eventOf(r)}, in ${pct(r.base, 1)} of them.` : p.file)}>{r && !head && p.live.known > 0 && <Chip state={p.live.state} />}{r && <Link to={`/projects/${id}/report`} className="btn"><FileText size={17} />Report</Link>}
        <div ref={box} className="bell"><button type="button" className="btn square" aria-label="More actions" aria-expanded={menu} onClick={() => setMenu(!menu)}><Ellipsis size={19} /></button>{menu && <div className="menu"><button type="button" onClick={() => { setName(p.name); setAsk('rename'); setMenu(false) }}>Rename</button>{r && <a href={`/api/projects/${id}/repair.py`} download>Download Python script</a>}<a href={`/api/projects/${id}/data.csv`} download>Download the table</a>{!running && <button type="button" onClick={again}>Run again</button>}<button type="button" className="bad-text" onClick={() => { setAsk('delete'); setMenu(false) }}>Delete</button></div>}</div></PageHead>
      {running ? <Running p={p} /> : p.status === 'failed' ? <Card><Empty icon={<FileText size={26} />} title="The study stopped" text={p.step}><button type="button" className="btn main" onClick={again}>Run again</button></Empty></Card>
        : r && (tab === 'reliability' ? <Reliability r={r} /> : tab === 'methods' ? <Methods r={r} p={p} onChange={changed} /> : tab === 'data' ? <DataNeeded r={r} /> : tab === 'groups' ? <Groups r={r} /> : tab === 'use' ? <Use p={p} onChange={changed} /> : <Summary p={p} />)}
      {ask === 'rename' && <Dialog title="Rename project" onClose={() => setAsk('')}><form onSubmit={(e) => { e.preventDefault(); run(() => api.change(id, { name }), () => { setAsk(''); changed() }) }}><label className="field"><span>Name</span><input value={name} maxLength={120} required onChange={(e) => setName(e.target.value)} /></label><button className="btn main">Save</button></form></Dialog>}
      {ask === 'delete' && <Dialog title="Delete this project?" onClose={() => setAsk('')}><p>The study, the model, and {num(p.live.predictions)} predictions will be gone. This cannot be undone.</p><div className="row"><button type="button" className="btn danger" onClick={() => run(() => api.deleteProject(id), () => { refresh(); go('/projects'); toast('Project deleted.') })}>Delete</button><button type="button" className="btn" onClick={() => setAsk('')}>Keep it</button></div></Dialog>}
    </>
  )
}

function Running({ p }: { p: FullProject }) {
  const stages: [string, number][] = [['Split the cases', 3], [p.setup.score ? 'Read the scores' : 'Train four models', 57], ['Learn the repairs', 73], ['Measure how many cases are needed', 93], ['Look for wrong groups', 97]]
  return <Card className="running"><div><h2>The study is running</h2><p className="muted" role="status">{p.step}</p><progress max={100} value={p.progress} aria-label="Progress" /><p className="muted">This usually takes less than a minute. You can leave this page.</p></div><ol>{stages.map(([s, end], i) => { const done = p.progress > end, now = !done && (i === 0 || p.progress > stages[i - 1][1]); return <li key={s} className={done ? 'done' : now ? 'now' : ''}><b>{done ? <Check size={15} strokeWidth={3} /> : now ? <LoaderCircle size={17} /> : null}</b>{s}</li> })}</ol></Card>
}
