import { useState } from 'react'
import { METHODS, num, ORDER, pct, type Bin, type Group, type Method, type Point, type Result, type Row, type Watch } from '../api'
import { useWidth } from './ui'

/** The end of the axis that shows all groups: 25%, 50%, 75% or 100%. */
export const reach = (sets: Bin[][]) => [0.25, 0.5, 0.75, 1].find((v) => sets.every((s) => s.every((b) => b.said <= v && b.real <= v))) ?? 1

/** The reliability diagram. On the diagonal, promises are kept. When the set changes, the points glide to their new place. */
export function Diagram({ bins, tone, top, ghost, ranges = true, height = 380, event }: { bins: Bin[]; tone: 'raw' | 'true'; top: number; ghost?: Bin[]; ranges?: boolean; height?: number; event: string }) {
  const [ref, w] = useWidth<HTMLDivElement>(480), [hit, setHit] = useState(-1)
  const L = 46, R = 12, T = 12, B = 44, W = w - L - R, H = height - T - B, x = (v: number) => L + (v / top) * W, y = (v: number) => T + (1 - v / top) * H, most = Math.max(...bins.map((b) => b.n)), b = bins[hit]
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((v) => v * top)
  return (
    <div ref={ref} className="plot">
      <svg width={w} height={height} role="img" aria-label={`Promised and real share. ${bins.map((q) => `promised ${pct(q.said, 1)}, really ${pct(q.real, 1)}`).join('; ')}`}>
        <path d={`M${x(0)} ${y(0)}L${x(top)} ${y(top)}L${x(top)} ${y(0)}Z`} className="zone" />
        {ticks.map((v) => <g key={v}><line x1={L} x2={w - R} y1={y(v)} y2={y(v)} className="grid" /><text x={L - 9} y={y(v) + 4} textAnchor="end">{pct(v)}</text><text x={x(v)} y={height - B + 19} textAnchor={v === top ? 'end' : 'middle'}>{pct(v)}</text></g>)}
        <line x1={x(0)} y1={y(0)} x2={x(top)} y2={y(top)} className="honest" />
        <text x={L + W / 2} y={height - 4} textAnchor="middle" className="axis-name">What the model promises</text>
        <text x={L + 8} y={T + 16} className="hint">happens more often than promised</text><text x={w - R - 8} y={height - B - 10} textAnchor="end" className="hint">happens less often</text>
        {ghost && <path d={ghost.map((q, i) => `${i ? 'L' : 'M'}${x(q.said)} ${y(q.real)}`).join('')} className="ghost" />}
        {ranges && bins.map((q, i) => <line key={`r${i}`} x1={0} x2={0} y1={0} y2={y(Math.min(top, q.high)) - y(q.low)} style={{ transform: `translate(${x(q.said)}px, ${y(q.low)}px)` }} className={`range ${tone}`} />)}
        <path d={bins.map((q, i) => `${i ? 'L' : 'M'}${x(q.said).toFixed(1)} ${y(q.real).toFixed(1)}`).join('')} className={`line ${tone}`} />
        {bins.map((q, i) => <circle key={i} cx={0} cy={0} r={4.5 + 3.5 * Math.sqrt(q.n / most)} style={{ transform: `translate(${x(q.said)}px, ${y(q.real)}px)` }} className={`dot ${tone} ${hit === i ? 'hit' : ''}`} onPointerEnter={() => setHit(i)} onPointerLeave={() => setHit(-1)} />)}
      </svg>
      {b && <p className={`tip ${x(b.said) > w * 0.6 ? 'left' : ''}`} style={{ left: x(b.said), top: y(b.real) }}><b>Promised {pct(b.said, 1)}</b><span>Really {pct(b.real, 1)} {event}</span><span>95% range {pct(b.low, 1)} to {pct(b.high, 1)}</span><span>{num(b.n)} cases</span></p>}
    </div>
  )
}

/** A very small reliability diagram for lists. */
export function Mini({ before, after }: { before: [number, number][]; after: [number, number][] }) {
  const top = Math.max(0.05, ...before.flat(), ...after.flat()), p = (v: [number, number][]) => v.map(([a, b], i) => `${i ? 'L' : 'M'}${3 + (a / top) * 50} ${53 - (b / top) * 50}`).join('')
  return <svg className="mini" viewBox="0 0 56 56" aria-hidden><rect x="1" y="1" width="54" height="54" rx="9" /><path d="M3 53 53 3" className="honest" /><path d={p(before)} className="line raw" /><path d={p(after)} className="line true" /></svg>
}

/** How many cases got which chance. */
export function Spread({ hist, tone, top, height = 92 }: { hist: number[]; tone: 'raw' | 'true'; top: number; height?: number }) {
  const [ref, w] = useWidth<HTMLDivElement>(480), L = 46, R = 12, k = Math.round(hist.length * top), v = hist.slice(0, k), m = Math.max(...v), step = (w - L - R) / k
  return <div ref={ref} className="plot"><svg width={w} height={height} role="img" aria-label="Number of cases for every chance"><text x={L} y={12} className="axis-name">Cases</text>{v.map((n, i) => n > 0 && <rect key={i} x={L + i * step + 1} y={height - Math.max(1.5, (n / m) * (height - 22))} width={Math.max(1, step - 2)} height={Math.max(1.5, (n / m) * (height - 22))} rx={2} className={`bar ${tone}`} />)}</svg></div>
}

/** From the raw chance to the repaired one, for every method. */
export function Maps({ rows, on, height = 340 }: { rows: Row[]; on: Method; height?: number }) {
  const [ref, w] = useWidth<HTMLDivElement>(480), L = 46, R = 12, T = 12, B = 44, x = (v: number) => L + v * (w - L - R), y = (v: number) => T + (1 - v) * (height - T - B)
  const order = [...rows].sort((a, b) => Number(a.method === on) - Number(b.method === on))
  return (
    <div ref={ref} className="plot"><svg width={w} height={height} role="img" aria-label="Repaired chance for every raw chance">
      {[0, 0.25, 0.5, 0.75, 1].map((v) => <g key={v}><line x1={L} x2={w - R} y1={y(v)} y2={y(v)} className="grid" /><text x={L - 9} y={y(v) + 4} textAnchor="end">{pct(v)}</text><text x={x(v)} y={height - B + 19} textAnchor={v === 1 ? 'end' : 'middle'}>{pct(v)}</text></g>)}
      <text x={(L + w - R) / 2} y={height - 4} textAnchor="middle" className="axis-name">Raw chance</text>
      {order.map((r) => <path key={r.method} d={r.map.map((v, i) => `${i ? 'L' : 'M'}${x(i / 100).toFixed(1)} ${y(v).toFixed(1)}`).join('')} className={`map m-${r.method} ${r.method === on ? 'on' : ''}`} />)}
    </svg></div>
  )
}

/** Brier score on the test cases after learning the repair from n cases. */
export function Need({ r, height = 360 }: { r: Result; height?: number }) {
  const [ref, w] = useWidth<HTMLDivElement>(720), [hit, setHit] = useState(-1), { sizes, raw, methods } = r.need, keys = ORDER.filter((m) => m !== 'raw') as Exclude<Method, 'raw'>[]
  const L = 60, R = w < 560 ? 12 : 150, T = 14, B = 44, all = keys.flatMap((k) => methods[k].map((p) => p.mid)), lo = Math.min(raw, ...all), hi = Math.max(raw, ...all), pad = (hi - lo) * 0.08, a = Math.log(sizes[0]), z = Math.log(sizes.at(-1)!)
  const x = (n: number) => L + ((Math.log(n) - a) / (z - a || 1)) * (w - L - R), y = (v: number) => T + ((hi + pad - v) / (hi - lo + 2 * pad)) * (height - T - B), path = (p: Point[]) => p.map((q, i) => `${i ? 'L' : 'M'}${x(sizes[i])} ${y(q.mid)}`).join('')
  const ends = [...keys.map((k) => ({ k: k as Method, v: methods[k].at(-1)!.mid })), { k: 'raw' as Method, v: raw }].sort((p, q) => q.v - p.v).map((e) => ({ ...e, y: y(e.v) }))
  for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 18)
  ends.at(-1)!.y = Math.min(ends.at(-1)!.y, height - B)
  for (let i = ends.length - 2; i >= 0; i--) ends[i].y = Math.min(ends[i].y, ends[i + 1].y - 18)
  return (
    <div ref={ref} className="plot"><svg width={w} height={height} role="img" aria-label={keys.map((k) => `${METHODS[k].name}: ${methods[k].map((p, i) => `${sizes[i]} cases ${p.mid.toFixed(4)}`).join(', ')}`).join('. ')} onPointerLeave={() => setHit(-1)}>
      {[0, 0.25, 0.5, 0.75, 1].map((q) => { const v = lo + q * (hi - lo); return <g key={q}><line x1={L} x2={w - R} y1={y(v)} y2={y(v)} className="grid" /><text x={L - 9} y={y(v) + 4} textAnchor="end">{v.toFixed(4)}</text></g> })}
      {sizes.map((n, i) => (w > 560 || i % 2 === 0) && <text key={n} x={x(n)} y={height - B + 19} textAnchor="middle">{num(n)}</text>)}<text x={(L + w - R) / 2} y={height - 4} textAnchor="middle" className="axis-name">Cases that the repair learned from</text>
      <line x1={L} x2={w - R} y1={y(raw)} y2={y(raw)} className="map m-raw on" />
      {keys.map((k) => <g key={k}><path d={path(methods[k])} className={`map m-${k} on`} />{methods[k].map((p, i) => <circle key={i} cx={x(sizes[i])} cy={y(p.mid)} r={4} className={`point m-${k}`} />)}</g>)}
      {R > 20 && ends.map((e) => <text key={e.k} x={w - R + 12} y={e.y + 4} className={`name m-${e.k}`}>{METHODS[e.k].name}</text>)}
      {hit >= 0 && <line x1={x(sizes[hit])} x2={x(sizes[hit])} y1={T} y2={height - B} className="cursor" />}{sizes.map((n, i) => <rect key={n} x={x(n) - 20} y={T} width={40} height={height - T - B} fill="transparent" onPointerEnter={() => setHit(i)} />)}
    </svg>{hit >= 0 && <p className={`tip ${x(sizes[hit]) > w * 0.55 ? 'left' : ''}`} style={{ left: x(sizes[hit]), top: 90 }}><b>{num(sizes[hit])} cases</b>{[...keys].sort((p, q) => methods[p][hit].mid - methods[q][hit].mid).map((k) => <span key={k}>{METHODS[k].name} {methods[k][hit].mid.toFixed(4)}</span>)}<span>Raw {raw.toFixed(4)}</span></p>}</div>
  )
}

/** Promise and reality of one group on a shared scale. */
export function Gap({ g, top }: { g: Group; top: number }) {
  const x = (v: number) => `${(v / top) * 100}%`, a = g.after
  return <div className={`gap ${a.off ? 'off' : ''}`} role="img" aria-label={`Promised ${pct(a.said, 1)}, really ${pct(a.real, 1)}`}><i style={{ left: x(Math.min(a.said, a.real)), width: `${(Math.abs(a.said - a.real) / top) * 100}%` }} /><b style={{ left: x(a.said) }} /><em style={{ left: x(a.real) }} /></div>
}

/** Every delivery with known outcomes: the promise, and what happened with its range. */
export function Timeline({ series, height = 270 }: { series: Watch['series']; height?: number }) {
  const [ref, w] = useWidth<HTMLDivElement>(720), [hit, setHit] = useState(-1), L = 46, R = 12, T = 12, B = 30, most = Math.max(...series.flatMap((s) => [s.said ?? 0, s.high ?? 0])), top = [0.02, 0.04, 0.08, 0.12, 0.2, 0.4, 0.6, 0.8].find((v) => v >= most) ?? 1, step = (w - L - R) / series.length
  const x = (i: number) => L + step * (i + 0.5), y = (v: number) => T + (1 - v / top) * (height - T - B), s = series[hit]
  return (
    <div ref={ref} className="plot"><svg width={w} height={height} role="img" aria-label={series.map((q) => `${q.name}: promised ${pct(q.said ?? 0, 1)}, really ${pct(q.real ?? 0, 1)}`).join('. ')} onPointerLeave={() => setHit(-1)}>
      {[0, 0.25, 0.5, 0.75, 1].map((q) => <g key={q}><line x1={L} x2={w - R} y1={y(q * top)} y2={y(q * top)} className="grid" /><text x={L - 9} y={y(q * top) + 4} textAnchor="end">{pct(q * top, top < 0.2 ? 1 : 0)}</text></g>)}
      {series.map((q, i) => <g key={q.id}><line x1={x(i)} x2={x(i)} y1={y(q.low ?? 0)} y2={y(q.high ?? 0)} className={`whisker ${q.state}`} /><circle cx={x(i)} cy={y(q.real ?? 0)} r={6} className={`real ${q.state}`} /><line x1={x(i) - Math.min(20, step * 0.36)} x2={x(i) + Math.min(20, step * 0.36)} y1={y(q.said ?? 0)} y2={y(q.said ?? 0)} className="said" />{(w / series.length > 62 || i % Math.ceil(62 / (w / series.length)) === 0) && <text x={x(i)} y={height - 8} textAnchor="middle">{i + 1}</text>}<rect x={x(i) - step / 2} y={0} width={step} height={height} fill="transparent" onPointerEnter={() => setHit(i)} /></g>)}
    </svg>{s && <p className={`tip ${x(hit) > w * 0.55 ? 'left' : ''}`} style={{ left: x(hit), top: y(s.real ?? 0) }}><b>{s.name}</b><span>Promised {pct(s.said ?? 0, 1)}, raw {pct(s.raw ?? 0, 1)}</span><span>Really {pct(s.real ?? 0, 1)}, range {pct(s.low ?? 0, 1)} to {pct(s.high ?? 0, 1)}</span><span>{num(s.known)} outcomes</span></p>}</div>
  )
}

/** How much better than raw, with the range that luck allows. */
export function Gains({ rows, by }: { rows: Row[]; by: 'against' | 'against_ece' }) {
  const v = rows.flatMap((r) => [r[by].low, r[by].high, 0]), lo = Math.min(...v), hi = Math.max(...v), pad = (hi - lo) * 0.05 || 1e-6, x = (q: number) => `${((q - lo + pad) / (hi - lo + 2 * pad)) * 100}%`
  return <ul className="gains">{rows.map((r) => { const g = r[by], sure = g.low > 0 || g.high < 0; return <li key={r.id}><span>{METHODS[r.method].name}</span><div><u style={{ left: x(0) }} /><i className={sure ? (g.gain > 0 ? 'good' : 'bad') : ''} style={{ left: x(g.low), right: `calc(100% - ${x(g.high)})` }} /><b className={sure ? (g.gain > 0 ? 'good' : 'bad') : ''} style={{ left: x(g.gain) }} /></div><strong>{by === 'against_ece' ? `${g.gain >= 0 ? '−' : '+'}${num(Math.abs(g.gain) * 100, 1)} pts` : `${g.gain >= 0 ? '−' : '+'}${Math.abs(g.gain).toFixed(4)}`}<small>{sure ? (g.gain > 0 ? 'better' : 'worse') : 'could be luck'}</small></strong></li> })}</ul>
}
