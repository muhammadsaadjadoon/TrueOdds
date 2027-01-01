import { useState } from 'react'
import { UsersRound } from 'lucide-react'
import { num, pct, type Result } from '../api'
import { Gap } from '../parts/charts'
import { Card, Empty, Seg } from '../parts/ui'

export default function Groups({ r }: { r: Result }) {
  const off = r.groups.filter((g) => g.after.off), before = r.groups.filter((g) => g.before.off), [show, setShow] = useState<'off' | 'all'>(off.length ? 'off' : 'all'), list = show === 'off' ? off : r.groups, top = Math.min(1, Math.max(0.05, ...list.flatMap((g) => [g.after.said, g.after.real])) * 1.08)
  if (!r.groups.length) return <Card><Empty icon={<UsersRound size={26} />} title="No groups to compare" text="The file has no other columns, or its groups are too small. At least 150 test cases are needed for each group." /></Card>
  return (
    <div className="stack">
      <div className="kpis three"><div className="card kpi"><p>Groups checked</p><strong>{num(r.groups.length)}</strong><em>with at least 150 test cases</em></div><div className="card kpi"><p>Wrong before the repair</p><strong>{num(before.length)}</strong><em>more than luck explains</em></div><div className={`card kpi ${off.length ? 'alarm' : ''}`}><p>Wrong after the repair</p><strong>{num(off.length)}</strong><em>{off.length ? off.length === 1 ? 'needs its own repair' : 'need their own repair' : 'nothing to do'}</em></div></div>
      <Card title="Promise and reality by group" text="The blue dot is the promise after the repair. The line is what happened." aside={<Seg value={show} options={[['off', `Wrong, ${off.length}`], ['all', `All, ${r.groups.length}`]]} onPick={setShow} name="Show" />} className="flush">{list.length ? <div className="table-box"><table className="list groups"><thead><tr><th scope="col">Group</th><th scope="col" className="r">Cases</th><th scope="col" className="wide-col">0% to {pct(top)}</th><th scope="col" className="r">Promised</th><th scope="col" className="r">Really</th><th scope="col" className="r">Before repair</th></tr></thead><tbody>{list.map((g) => <tr key={g.column + g.value}><th scope="row">{g.value}<small>{g.column.replaceAll('_', ' ')}</small></th><td className="r">{num(g.n)}</td><td><Gap g={g} top={top} /></td><td className="r">{pct(g.after.said, 1)}</td><td className={`r strong ${g.after.off ? 'bad-text' : ''}`}>{pct(g.after.real, 1)}</td><td className="r">{pct(g.before.said, 1)}</td></tr>)}</tbody></table></div> : <Empty icon={<UsersRound size={26} />} title="No group has wrong chances" text="All differences are small, or as large as luck makes them." />}</Card>
      <Card title="What to do with a wrong group"><p className="lead">One repair for everybody moves all cases together. When a group needs another direction, give the model this column as an input, or repair the group on its own if it has more than 1,000 past cases.</p><p className="muted">A group counts as wrong when promise and reality differ by more than one point, and luck explains this in less than 1% of the cases, after correcting for the number of groups (Holm).</p></Card>
    </div>
  )
}
