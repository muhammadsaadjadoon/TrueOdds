import { useCallback, useEffect, useState } from 'react'
import { ListChecks } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { ago, api, METHODS, num, pct, type Batch } from '../api'
import { useSession } from '../session'
import { Card, Chip, Empty, Loading, PageHead } from '../parts/ui'

export const SOURCE = { file: 'File', example: 'Example', form: 'Form', api: 'API' }

export function BatchTable({ list, project = false }: { list: Batch[]; project?: boolean }) {
  const go = useNavigate()
  if (!list.length) return <Empty icon={<ListChecks size={26} />} title="No deliveries yet" text="New cases that you send appear here, with their chances and later with their outcomes." />
  return <div className="table-box"><table className="list"><thead><tr><th scope="col">Delivery</th><th scope="col">Repair</th><th scope="col" className="r">Cases</th><th scope="col" className="r">Raw</th><th scope="col" className="r">Promised</th><th scope="col" className="r">Really</th><th scope="col">State</th></tr></thead><tbody>{list.map((b) => <tr key={b.id} onClick={() => go(`/predictions/${b.id}`)}><th scope="row"><Link to={`/predictions/${b.id}`} onClick={(e) => e.stopPropagation()}>{b.name}</Link><small>{project ? `${b.project}, ` : ''}{SOURCE[b.source]}, {ago(b.created)}</small></th><td>{METHODS[b.method].name}</td><td className="r">{num(b.rows)}</td><td className="r">{pct(b.mean_raw, 1)}</td><td className="r strong">{pct(b.mean, 1)}</td><td className="r">{b.real === null ? '' : pct(b.real, 1)}</td><td><Chip state={b.state} /></td></tr>)}</tbody></table></div>
}

export default function Predictions() {
  const { projects } = useSession(), [project, setProject] = useState(''), [list, setList] = useState<Batch[] | null>(null), [error, setError] = useState(''), ready = projects.filter((p) => p.status === 'done')
  const load = useCallback(() => { api.batches(project).then(setList, (e: Error) => setError(e.message)) }, [project])
  useEffect(load, [load])
  const sum = (k: 'rows' | 'known') => (list ?? []).reduce((a, b) => a + b[k], 0)
  return (
    <><PageHead title="Predictions" text="Every case that got a chance, grouped by delivery.">{ready.length > 1 && <select aria-label="Project" value={project} onChange={(e) => { setList(null); setProject(e.target.value) }}><option value="">All projects</option>{ready.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}{ready[0] && <Link to={`/projects/${project || ready[0].id}/use`} className="btn main">Send cases</Link>}</PageHead>
      {error && <p className="alert" role="alert">{error}</p>}
      {list && list.length > 0 && <div className="kpis three"><div className="card kpi"><p>Deliveries</p><strong>{num(list.length)}</strong></div><div className="card kpi"><p>Cases</p><strong>{num(sum('rows'))}</strong></div><div className="card kpi"><p>Outcomes known</p><strong>{sum('rows') ? pct(sum('known') / sum('rows')) : '0%'}</strong></div></div>}
      <Card className="flush">{list ? <BatchTable list={list} project /> : <Loading rows={5} />}</Card></>
  )
}
