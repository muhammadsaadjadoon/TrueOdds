import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Code, Copy, FlaskConical, PencilLine, Upload } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { api, METHODS, MODELS, num, ORDER, pct, pickOf, soft, type Batch, type Field, type FullProject, type Method } from '../api'
import { useSession } from '../session'
import { Card, Drop, Hundred, Loading } from '../parts/ui'
import { BatchTable } from './Predictions'

const WAYS = [['file', 'File', Upload], ['example', 'Example cases', FlaskConical], ['form', 'One case', PencilLine], ['api', 'API', Code]] as const

export default function Use({ p, onChange }: { p: FullProject; onChange: () => void }) {
  const { toast } = useSession(), go = useNavigate(), [way, setWay] = useState<(typeof WAYS)[number][0]>('file'), [busy, setBusy] = useState(''), [list, setList] = useState<Batch[] | null>(null), k = pickOf(p.result!)
  const load = useCallback(() => { api.batches(p.id).then(setList, () => undefined) }, [p.id])
  useEffect(load, [load])
  const send = async (work: () => Promise<Batch>, what: string) => { setBusy(what); try { const b = await work(); onChange(); toast(`${num(b.rows)} cases got a chance.`); go(`/predictions/${b.id}`) } catch (e) { toast((e as Error).message, true); setBusy('') } }
  return (
    <div className="stack">
      <Card title="New cases" text={`${MODELS[k.model]} with ${soft(METHODS[p.method!].name)}. You can change the repair under Methods.`}>
        <div className="ways" role="tablist" aria-label="Way">{WAYS.map(([v, s, I]) => <button key={v} type="button" role="tab" aria-selected={way === v} onClick={() => setWay(v)}><I size={19} />{s}</button>)}</div>
        {way === 'file' ? <Drop small busy={busy} text={p.setup.score ? `The file needs the column “${p.setup.score}”. If it also holds “${p.setup.target}”, the outcomes are read at once.` : `Same columns as the training table. If “${p.setup.target}” is filled in, the outcomes are read at once.`} onFile={(f) => send(() => api.predict(p.id, f), `Scoring ${f.name}`)} />
          : way === 'example' ? <div className="ask"><p className="lead">Take the next 500 cases of the test part, in their real order. First you see only the chances. Later you can let the outcomes arrive, like in real life.</p><button type="button" className="btn main" disabled={!!busy} onClick={() => send(() => api.example(p.id), 'Scoring')}>{busy || 'Send 500 example cases'}</button></div>
            : way === 'form' ? <OneCase p={p} /> : <ApiHelp p={p} />}</Card>
      <Card title="Deliveries" aside={p.live.known > 0 && <Link to={`/monitor?project=${p.id}`} className="more">Open the monitor</Link>} className="flush">{list ? <BatchTable list={list} /> : <Loading />}</Card>
    </div>
  )
}

function OneCase({ p }: { p: FullProject }) {
  const { toast } = useSession(), [fields, setFields] = useState<Field[] | null>(null), [v, setV] = useState<Record<string, string>>({}), [out, setOut] = useState<Awaited<ReturnType<typeof api.one>> | null>(null), [all, setAll] = useState(false)
  useEffect(() => { api.form(p.id).then((f) => { setFields(f); setV(Object.fromEntries(f.map((x) => [x.name, String(x.value)]))) }, (e: Error) => toast(e.message, true)) }, [p.id, toast])
  const send = async (e: FormEvent) => { e.preventDefault(); try { setOut(await api.one(p.id, Object.fromEntries(fields!.map((f) => [f.name, v[f.name] === '' ? null : f.kind === 'number' ? Number(v[f.name]) : v[f.name]])))) } catch (x) { toast((x as Error).message, true) } }
  if (!fields) return <Loading />
  return (
    <div className="grid two inner"><form onSubmit={send} className="stack small"><div className="fields">{fields.slice(0, all ? 99 : 8).map((f) => <label key={f.name} className="field"><span>{f.name.replaceAll('_', ' ')}</span>{f.kind === 'number' ? <input type="number" step="any" value={v[f.name]} onChange={(e) => setV({ ...v, [f.name]: e.target.value })} /> : <><input list={`o-${f.name}`} value={v[f.name]} onChange={(e) => setV({ ...v, [f.name]: e.target.value })} /><datalist id={`o-${f.name}`}>{f.options.map((o) => <option key={o} value={o} />)}</datalist></>}</label>)}</div><div className="row"><button className="btn main">Get the chance</button>{fields.length > 8 && <button type="button" className="btn" onClick={() => setAll(!all)}>{all ? 'Fewer fields' : `All ${fields.length} fields`}</button>}</div></form>
      <div className="result" role="status">{out ? <><p>Honest chance</p><strong>{pct(out.chance, 1)}</strong><Hundred share={out.chance} /><p className="muted">The raw model says {pct(out.raw, 1)}. Out of 100 cases like this, about {num(Math.round(out.chance * 100))} end with the event.</p><dl className="facts">{(ORDER.filter((m) => m !== p.method) as Method[]).map((m) => <div key={m}><dt>{METHODS[m].name}</dt><dd>{pct(out.all[m], 1)}</dd></div>)}</dl></> : <p className="muted">Fill in the fields. They start with typical values. Nothing is stored.</p>}</div></div>
  )
}

function ApiHelp({ p }: { p: FullProject }) {
  const { toast } = useSession(), one = p.setup.score ? `{"${p.setup.score}": 0.8}` : '{"column": "value"}', code = `import requests\n\nr = requests.post(\n    "${location.origin}/api/v1/projects/${p.id}/predict",\n    headers={"Authorization": "Bearer YOUR_KEY"},\n    json={"cases": [${one}]},\n)\nprint(r.json()["results"])  # [{"id": 1, "raw": 0.8, "chance": 0.61}]`
  return <div className="stack small"><p className="lead">Other programs send cases and get honest chances back at once. Every case also enters the log.</p><pre tabIndex={0}>{code}</pre><div className="row"><button type="button" className="btn main" onClick={() => { navigator.clipboard?.writeText(code).then(() => toast('Copied.'), () => toast('Copying is blocked. Select the text instead.', true)) }}><Copy size={17} />Copy</button><Link to="/settings?tab=api" className="btn">Get a key</Link></div></div>
}
