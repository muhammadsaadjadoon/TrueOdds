import { useCallback, useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Download, Inbox, Trash2 } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ago, api, METHODS, num, pct, soft, type FullBatch } from '../api'
import { useSession } from '../session'
import { Card, Chip, Dialog, Drop, Empty, Loading, PageHead } from '../parts/ui'
import { SOURCE } from './Predictions'

const SIZE = 50

export default function Delivery() {
  const id = Number(useParams().id), { toast, refresh } = useSession(), go = useNavigate(), [b, setB] = useState<FullBatch | null>(null), [error, setError] = useState(''), [skip, setSkip] = useState(0), [sort, setSort] = useState('row'), [busy, setBusy] = useState(''), [ask, setAsk] = useState<'' | 'outcomes' | 'delete'>('')
  const load = useCallback(() => api.batch(id, { skip, sort }).then(setB, (e: Error) => setError(e.message)), [id, skip, sort])
  useEffect(() => { load() }, [load])
  useEffect(() => { if (b) document.title = `${b.name} | TrueOdds` }, [b])
  if (error) return <Card><Empty icon={<Inbox size={26} />} title="This delivery cannot be opened" text={error}><Link to="/predictions" className="btn main">All predictions</Link></Empty></Card>
  if (!b) return <Loading rows={6} />
  const run = async (work: () => Promise<unknown>, what: string, after: () => void) => { setBusy(what); try { await work(); after() } catch (e) { toast((e as Error).message, true) } setBusy('') }, came = () => { setAsk(''); load(); refresh() }
  const shown = b.rows_shown, cols = shown[0] ? Object.keys(shown[0].values).filter((c) => c !== 'id').slice(0, 6) : []
  return (
    <>
      <PageHead title={b.name} text={<><Link to={`/projects/${b.project_id}`}>{b.project}</Link>, {SOURCE[b.source].toLowerCase()}, {ago(b.created)}, {soft(METHODS[b.method].name)}</>}><a className="btn" href={`/api/batches/${id}/predictions.csv`} download><Download size={17} />Download</a><button type="button" className="btn square" aria-label="Delete this delivery" onClick={() => setAsk('delete')}><Trash2 size={18} /></button></PageHead>
      <div className="kpis"><div className="card kpi"><p>Cases</p><strong>{num(b.rows)}</strong><em>{num(b.known)} with a known outcome</em></div><div className="card kpi"><p>Raw model says</p><strong>{pct(b.mean_raw, 1)}</strong><em>on average</em></div><div className="card kpi"><p>Honest promise</p><strong>{pct(b.mean, 1)}</strong><em>about {num(b.mean * b.rows)} events</em></div><div className={`card kpi ${b.state === 'high' || b.state === 'low' ? 'alarm' : ''}`}><p>Really</p><strong>{b.real === null ? 'not known yet' : pct(b.real, 1)}</strong><em>{b.real === null ? 'Outcomes are missing' : <Chip state={b.state} />}</em></div></div>
      {b.known < b.rows && <Card className="call"><div><h2>{b.can_arrive ? 'The outcomes of these cases are waiting' : 'Do you know what happened?'}</h2><p className="muted">{b.can_arrive ? 'Let them arrive, and see if the promise was kept.' : `Download the predictions, fill in “${b.target}”, and upload the file again. The monitor then checks the promise.`}</p></div>{b.can_arrive ? <button type="button" className="btn main" disabled={!!busy} onClick={() => run(() => api.arrive(id), 'Reading', came)}>{busy || 'Let the outcomes arrive'}</button> : <button type="button" className="btn main" onClick={() => setAsk('outcomes')}>Upload outcomes</button>}</Card>}
      <Card title="Cases" aside={<select aria-label="Order" value={sort} onChange={(e) => { setSkip(0); setSort(e.target.value) }}><option value="row">In their order</option><option value="high">Highest chance first</option><option value="low">Lowest chance first</option></select>} className="flush"><div className="table-box"><table className="list"><thead><tr><th scope="col" className="r">Row</th><th scope="col" className="r">Raw</th><th scope="col">Chance</th><th scope="col">Outcome</th>{cols.map((c) => <th key={c} scope="col">{c.replaceAll('_', ' ')}</th>)}</tr></thead><tbody>{shown.map((p) => <tr key={p.id} className="still"><td className="r">{num(p.row)}</td><td className="r">{pct(p.raw, 1)}</td><td><div className="bar-cell"><i><b style={{ width: pct(p.chance, 1) }} /></i><strong>{pct(p.chance, 1)}</strong></div></td><td>{p.outcome === null ? <span className="muted">open</span> : p.outcome ? <span className="tag table">It happened</span> : 'It did not'}</td>{cols.map((c) => <td key={c}>{p.values[c] ?? ''}</td>)}</tr>)}</tbody></table></div>
        {b.rows > SIZE && <footer className="pager"><span className="muted">{num(skip + 1)} to {num(Math.min(b.rows, skip + SIZE))} of {num(b.rows)}</span><div className="row"><button type="button" className="btn square" aria-label="Earlier rows" disabled={skip === 0} onClick={() => setSkip(Math.max(0, skip - SIZE))}><ChevronLeft size={18} /></button><button type="button" className="btn square" aria-label="Later rows" disabled={skip + SIZE >= b.rows} onClick={() => setSkip(skip + SIZE)}><ChevronRight size={18} /></button></div></footer>}</Card>
      {ask === 'outcomes' && <Dialog title="Upload outcomes" onClose={() => setAsk('')}><p>The file needs the column “id” from the download and “{b.target}”.</p><Drop small busy={busy} text="CSV or Excel" onFile={(f) => run(() => api.outcomes(id, f).then((r) => toast(`${num(r.added)} outcomes added.`)), 'Reading', came)} /></Dialog>}
      {ask === 'delete' && <Dialog title="Delete this delivery?" onClose={() => setAsk('')}><p>{num(b.rows)} predictions and their outcomes will be gone.</p><div className="row"><button type="button" className="btn danger" onClick={() => run(() => api.deleteBatch(id), 'Deleting', () => { refresh(); go('/predictions'); toast('Delivery deleted.') })}>Delete</button><button type="button" className="btn" onClick={() => setAsk('')}>Keep it</button></div></Dialog>}
    </>
  )
}
