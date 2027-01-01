import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check } from 'lucide-react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { api, num, pct, type Dataset, type Sample } from '../api'
import { useSession } from '../session'
import { Card, Drop, PageHead } from '../parts/ui'

export default function NewProject() {
  const { refresh } = useSession(), go = useNavigate(), [query] = useSearchParams(), asked = useRef('')
  const [samples, setSamples] = useState<Sample[]>([]), [d, setD] = useState<Dataset | null>(null), [busy, setBusy] = useState(''), [error, setError] = useState('')
  const [name, setName] = useState(''), [kind, setKind] = useState<'table' | 'scores'>('table'), [target, setTarget] = useState(''), [yes, setYes] = useState(''), [time, setTime] = useState(''), [score, setScore] = useState(''), [leave, setLeave] = useState<string[]>([])
  const open = useCallback(async (work: () => Promise<Dataset>, what: string, title: string) => {
    setBusy(what); setError('')
    try { const x = await work(), g = x.suggested; setD(x); setName(title); setTarget(g.target ?? ''); setYes(g.yes ?? ''); setTime(g.time ?? ''); setScore(g.score ?? x.columns.find((c) => c.score)?.name ?? ''); setKind(g.score ? 'scores' : 'table'); setLeave([]) } catch (e) { setError((e as Error).message) } finally { setBusy('') }
  }, [])
  const sample = useCallback((s: Sample) => open(() => api.sample(s.id), `Opening ${s.title.toLowerCase()}`, s.title), [open])
  useEffect(() => { api.samples().then((all) => { setSamples(all); const s = all.find((x) => x.id === query.get('sample')); if (s && asked.current !== s.id) { asked.current = s.id; sample(s) } }, () => undefined) }, [query, sample])
  const upload = (f: File) => open(() => api.upload(f), `Reading ${f.name}`, f.name.replace(/\.[^.]+$/, '').replaceAll(/[_-]+/g, ' '))
  const col = d?.columns.find((c) => c.name === target), scores = d?.columns.filter((c) => c.score && c.name !== target) ?? [], share = col?.values.find((v) => v.value === yes)?.share ?? 0, ok = !!col && !!yes && (kind === 'table' || !!score)
  const start = async () => {
    setBusy('Checking your choices'); setError('')
    try { const p = await api.create({ dataset_id: d!.id, name: name.trim() || d!.name, target, yes, time: time || null, score: kind === 'scores' ? score : null, leave: kind === 'scores' ? [] : leave }); refresh(); go(`/projects/${p.id}`) } catch (e) { setError((e as Error).message); setBusy('') }
  }
  return (
    <>
      <PageHead title="New project" text={d ? `${d.name}, ${num(d.rows)} cases` : 'Bring past cases whose outcome is known.'}>{d && <button type="button" className="btn" onClick={() => setD(null)}><ArrowLeft size={17} />Other file</button>}</PageHead>
      <ol className="steps"><li className={d ? 'done' : 'now'}><b>{d ? <Check size={15} strokeWidth={3} /> : 1}</b>Data</li><li className={d ? 'now' : ''}><b>2</b>Columns</li><li><b>3</b>Study</li></ol>
      {error && <p className="alert" role="alert">{error}</p>}
      {!d ? <div className="grid two"><Card title="Your own file" text="Two kinds of files work."><Drop busy={busy} text="CSV, Excel or Parquet, up to 100 MB" onFile={upload} /><ul className="kinds"><li><strong>Finished scores</strong>One column with the chances of your model, and one with what really happened.</li><li><strong>A table of cases</strong>Inputs and the outcome. TrueOdds trains four usual models and checks all of them.</li></ul></Card>
        <Card title="Or an example"><ul className="examples">{samples.map((s) => <li key={s.id}><button type="button" disabled={!!busy} onClick={() => sample(s)}><span><span className={`tag ${s.mode}`}>{s.mode === 'scores' ? 'Finished scores' : 'Table of cases'}</span><strong>{s.about}</strong><small>{s.text} {num(s.rows)} cases. {s.source}.</small></span><ArrowRight size={18} /></button></li>)}</ul></Card></div>
        : <div className="grid main-side"><div className="stack">
          <Card title="What does the file hold?"><div className="choice" role="group" aria-label="Kind of file"><button type="button" aria-pressed={kind === 'scores'} disabled={!scores.length} onClick={() => setKind('scores')}><strong>Finished scores</strong><span>{scores.length ? 'My model already gave every case a chance.' : 'No column holds numbers from 0 to 1, or from 0 to 100.'}</span></button><button type="button" aria-pressed={kind === 'table'} onClick={() => setKind('table')}><strong>A table of cases</strong><span>Train four models from the inputs, then check them.</span></button></div></Card>
          <Card title="Columns"><div className="fields"><label className="field"><span>What happened</span><select value={target} onChange={(e) => { const c = d.columns.find((x) => x.name === e.target.value)!; setTarget(c.name); setYes(c.values.find((v) => /^(1|yes|true|y)$/i.test(v.value))?.value ?? [...c.values].sort((a, b) => a.share - b.share)[0].value) }}><option value="" disabled>Choose a column</option>{d.columns.filter((c) => c.values.length).map((c) => <option key={c.name}>{c.name}</option>)}</select><small>A column with two values</small></label>
            <label className="field"><span>Counts as “it happened”</span><select value={yes} onChange={(e) => setYes(e.target.value)}>{col?.values.map((v) => <option key={v.value} value={v.value}>{v.value}, {pct(v.share)}</option>)}</select></label>
            {kind === 'scores' && <label className="field"><span>Chance of the model</span><select value={score} onChange={(e) => setScore(e.target.value)}>{scores.map((c) => <option key={c.name}>{c.name}</option>)}</select></label>}
            <label className="field"><span>Order of time</span><select value={time} onChange={(e) => setTime(e.target.value)}><option value="">No time column</option>{d.columns.filter((c) => c.kind === 'date').map((c) => <option key={c.name}>{c.name}</option>)}</select><small>With time, the newest cases are the test.</small></label></div>
            {kind === 'table' && <><h3>Inputs</h3><p className="muted">Switch off everything that is only known after the outcome.</p><div className="chips">{d.columns.filter((c) => c.name !== target && c.name !== time).map((c) => { const on = !leave.includes(c.name); return <button key={c.name} type="button" aria-pressed={on} onClick={() => setLeave(on ? [...leave, c.name] : leave.filter((x) => x !== c.name))}>{c.name}</button> })}</div></>}</Card>
          <Card title="First rows" className="flush"><div className="table-box"><table className="list tight"><thead><tr>{d.columns.map((c) => <th key={c.name} scope="col">{c.name}</th>)}</tr></thead><tbody>{d.preview.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j}>{v ?? ''}</td>)}</tr>)}</tbody></table></div></Card></div>
          <Card title="Ready?" className="sticky"><label className="field"><span>Project name</span><input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} /></label><dl className="facts"><div><dt>It happened in</dt><dd>{share ? pct(share, 1) : '?'}</dd></div><div><dt>Models to check</dt><dd>{kind === 'scores' ? 1 : 4}</dd></div><div><dt>Repair methods</dt><dd>4</dd></div><div><dt>Order</dt><dd>{time ? 'by time' : 'random'}</dd></div></dl>
            <p className="muted">{kind === 'scores' ? 'Half of the cases teach the repair. The other half is only used for the test.' : '50% train the models, 20% teach the repair, and 30% are only used for the test.'}</p><button type="button" className="btn main big" disabled={!!busy || !ok} onClick={start}>{busy || 'Start the study'}{!busy && <ArrowRight size={18} />}</button></Card></div>}
    </>
  )
}
