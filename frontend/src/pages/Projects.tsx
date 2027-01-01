import { useEffect, useState } from 'react'
import { FolderKanban, Plus, Search } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { ago, METHODS, MODELS, num, pts, type Method, type ModelId, type Project } from '../api'
import { useSession } from '../session'
import { Mini } from '../parts/charts'
import { Card, Chip, Empty, PageHead } from '../parts/ui'

export function ProjectTable({ list }: { list: Project[] }) {
  const go = useNavigate()
  return (
    <div className="table-box"><table className="list"><thead><tr><th scope="col">Project</th><th scope="col">Model and repair</th><th scope="col" className="r">Error before</th><th scope="col" className="r">Error now</th><th scope="col" className="r">Predictions</th><th scope="col">State</th></tr></thead>
      <tbody>{list.map((p) => { const s = p.summary, [m] = (s?.pick.split('-') ?? []) as [ModelId, Method]; return <tr key={p.id} onClick={() => go(`/projects/${p.id}`)}><th scope="row"><div className="named">{s ? <Mini before={s.curve_before} after={s.curve_after} /> : <span className="mini blank"><FolderKanban size={22} /></span>}<span><Link to={`/projects/${p.id}`} onClick={(e) => e.stopPropagation()}>{p.name}</Link><small>{ago(p.created)}</small></span></div></th>
        {s ? <><td>{MODELS[m]}<small>{METHODS[p.method!].name}</small></td><td className="r">{pts(s.before)}</td><td className="r strong">{pts(s.after)}</td><td className="r">{num(p.live.predictions)}</td><td><Chip state={p.live.state} /></td></> : <td colSpan={5}>{p.status === 'running' ? <div className="running-row"><progress max={100} value={p.progress} aria-label="Progress" /><small>{p.step}</small></div> : <span className="bad-text">{p.step}</span>}</td>}</tr> })}</tbody></table></div>
  )
}

export default function Projects() {
  const { projects, refresh } = useSession(), [q, setQ] = useState(''), found = projects.filter((p) => `${p.name} ${p.file}`.toLowerCase().includes(q.toLowerCase()))
  useEffect(refresh, [refresh])
  return (
    <><PageHead title="Projects" text="One project is one question with its model, its repair, and its promises."><Link to="/new" className="btn main"><Plus size={18} />New project</Link></PageHead>
      {projects.length ? <Card className="flush" title={<label className="find-in"><Search size={17} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a project" aria-label="Find a project" /></label>} aside={<span className="muted">{num(found.length)} of {num(projects.length)}</span>}>{found.length ? <ProjectTable list={found} /> : <Empty icon={<Search size={26} />} title="No project has this name" text="Try another word." />}</Card>
        : <Card><Empty icon={<FolderKanban size={28} />} title="No projects yet" text="Bring a table of past cases, or the finished scores of a model."><Link to="/new" className="btn main">Create the first project</Link></Empty></Card>}</>
  )
}
