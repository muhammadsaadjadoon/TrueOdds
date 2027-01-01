import { useMemo, useState } from 'react'
import { METHODS, num, ORDER, pct, type Bin } from '../api'
import { Diagram } from '../parts/charts'
import { Card, PageHead } from '../parts/ui'

const sig = (z: number) => 1 / (1 + Math.exp(-z)), lg = (p: number) => Math.log(p / (1 - p))
const WORDS: [string, string][] = [
  ['Calibration', 'A model is calibrated when its chances come true as often as it says. Among all cases with 70%, the event happens in 70 of 100.'], ['Calibration error (ECE)', 'The cases are sorted into groups of equal size. In each group, the average promise is compared with reality. The mean distance is the error, in points.'],
  ['Brier score', 'The mean squared distance between the chance and what happened (1 or 0). It is small when the chances are honest and also when the model knows a lot.'], ['Log loss', 'Another total score. It punishes a model hard when it was sure and wrong.'], ['Luck', 'Even a perfectly honest model shows some error, because every group has only some cases. TrueOdds draws this luck 500 times and compares.'], ['Ranking (AUC)', 'How often a case with the event gets a higher chance than one without. A model can rank well and still say wrong numbers. A repair fixes the numbers and keeps the ranking.'],
]
const TIPS: [string, string][] = [
  ['Repair with new cases', 'Teach the repair with cases that the model has never seen. On its training cases, a model looks far too good.'], ['Few cases: two numbers', 'With less than about 1,000 cases, use Platt scaling. Isotonic regression would learn the noise.'], ['Many cases: let it bend', 'With thousands of cases, isotonic regression can repair shapes that no formula describes.'],
  ['Do not repair what is not broken', 'Logistic regression is often honest already. A repair then only adds noise.'], ['Check the groups', 'Right on average can hide wrong for some. Look at regions, products and customers.'], ['Keep watching', 'The world changes. When outcomes arrive, compare them with the promise, and repair again when needed.'],
]

export default function Handbook() {
  const [a, setA] = useState(2), [b, setB] = useState(0.3)
  const bins = useMemo<Bin[]>(() => Array.from({ length: 13 }, (_, i) => { const real = 0.04 + (i / 12) * 0.92, said = sig(a * lg(real) + b); return { said, real, low: real, high: real, n: Math.round(1000 * Math.exp(-((i - 6) ** 2) / 26)) } }), [a, b])
  const total = bins.reduce((s, x) => s + x.n, 0), error = bins.reduce((s, x) => s + Math.abs(x.said - x.real) * x.n, 0) / total, ten = Math.round(sig(a * lg(0.7) + b) * 100)
  return (
    <>
      <PageHead title="Handbook" text="Everything about honest chances, in plain words." />
      <div className="stack">
        <div className="grid wide-left"><Card title="Build a dishonest model" text="Move the sliders and watch what happens to the promises."><Diagram bins={bins} tone="raw" top={1} ranges={false} height={380} event="of the cases" /></Card>
          <Card title="Your model"><label className="slider"><span>Confidence<b>{num(a, 1)} ×</b></span><input type="range" min={0.3} max={4} step={0.1} value={a} style={{ '--v': pct((a - 0.3) / 3.7) } as React.CSSProperties} onChange={(e) => setA(Number(e.target.value))} /><small>Below 1 it is too cautious, above 1 it exaggerates.</small></label><label className="slider"><span>Optimism<b>{b >= 0 ? '+' : '−'}{num(Math.abs(b), 1)}</b></span><input type="range" min={-2} max={2} step={0.1} value={b} style={{ '--v': pct((b + 2) / 4) } as React.CSSProperties} onChange={(e) => setB(Number(e.target.value))} /><small>Above 0 it promises the event too often.</small></label>
            <div className="result"><p>Calibration error</p><strong className={error < 0.01 ? 'true-text' : 'raw-text'}>{num(error * 100, 1)}<small>points</small></strong></div><p>When the event happens in 70 of 100 cases, this model says <b>{ten}%</b>. Platt scaling can undo exactly this kind of mistake.</p><button type="button" className="btn main" onClick={() => { setA(1); setB(0) }}>Make it honest</button></Card></div>
        <Card title="The repair methods"><div className="grid four inner">{ORDER.filter((m) => m !== 'raw').map((m) => <article key={m}><svg viewBox="0 0 120 84" className="sketch" aria-hidden><path d="M8 76 112 8" className="honest" /><path className={`map m-${m} on`} d={{ platt: 'M8 76C38 68 46 52 60 42S82 20 112 14', isotonic: 'M8 76H24V66H42V52H56V44H72V26H92V12H112', beta: 'M8 76C18 52 40 48 60 40S98 30 112 8', temperature: 'M8 72C36 60 46 50 60 42S84 24 112 12', raw: '' }[m]} /></svg><h3>{METHODS[m].name}</h3><p>{METHODS[m].what}</p></article>)}</div></Card>
        <Card title="Words"><dl className="words">{WORDS.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl></Card>
        <Card title="Six habits"><ol className="habits">{TIPS.map(([t, d]) => <li key={t}><h3>{t}</h3><p>{d}</p></li>)}</ol></Card>
      </div>
    </>
  )
}
