import { readFileSync } from 'node:fs'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import App from '../App'
import { character, convert, pickOf, pts, rowOf, soft, type Batch, type FullProject, type Project, type Result, type User } from '../api'
import { helpsFrom } from '../pages/DataNeeded'
import { loudest, why } from '../pages/Summary'

const all = JSON.parse(readFileSync('../docs/results.json', 'utf8')) as Record<string, Result>, r = all.scores, k = pickOf(r), raw = rowOf(r, 'own', 'raw')
const user: User = { id: 1, name: 'Saad Jadoon', email: 's@example.com', role: '', avatar: null, guest: false, key: null, since: '2027-01-01T00:00:00Z' }
const pairs = (q: typeof k) => q.curve.map((b) => [b.said, b.real] as [number, number])
const project: Project = { id: 'p1', name: 'Loans', file: 'loans.csv', status: 'done', progress: 100, step: 'Finished', method: k.method, live: { predictions: 500, known: 0, batches: 1, state: 'waiting' }, created: '2027-01-01T10:00:00Z',
  summary: { rows: 30000, base: r.base, target: r.target, yes: r.yes, pick: r.pick, before: raw.ece, after: k.ece, floor: k.honest.floor, brier_before: raw.brier, brier_after: k.brier, curve_before: pairs(raw), curve_after: pairs(k) } }
const full: FullProject = { ...project, setup: { target: r.target, yes: r.yes, time: 'day', score: 'score', leave: [] }, result: r }
const batch: Batch = { id: 7, project_id: 'p1', project: 'Loans', source: 'example', name: 'Example cases 1 to 500', method: 'platt', rows: 500, mean_raw: 0.33, mean: 0.335, known: 0, real: null, said: null, state: 'waiting', created: '2027-01-01T10:00:00Z' }
let me: User | null, sent: [string, string, unknown][], came: boolean

beforeEach(() => {
  me = user; sent = []; came = false
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} unobserve() {} }); window.scrollTo = () => undefined
  vi.stubGlobal('fetch', async (url: string, o: RequestInit = {}) => {
    const method = o.method ?? 'GET', body = typeof o.body === 'string' ? JSON.parse(o.body) : undefined, reply = (v: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(v), { status }), b = came ? { ...batch, known: 500, real: 0.326, said: 0.335, state: 'fits' } : batch
    if (method !== 'GET') { sent.push([method, url, body]); expect((o.headers as Record<string, string>)['X-TrueOdds']).toBe('1') }
    if (url === '/api/me') return reply({ user: me })
    if (url === '/api/auth/login') return reply({ detail: 'Email or password is not correct.' }, 401)
    if (url === '/api/auth/guest') { me = { ...user, guest: true }; return reply({ user: me }) }
    if (url.startsWith('/api/notices')) return method === 'POST' ? reply(null, 204) : reply([])
    if (url === '/api/samples') return reply([{ id: 'scores', title: 'Overconfident scores', about: 'Will the loan be repaid late?', text: 'Finished scores.', rows: 30000, source: 'Invented', mode: 'scores' }])
    if (url === '/api/datasets/sample/scores') return reply({ id: 'd1', name: 'scores.parquet', rows: 30000, columns: [{ name: 'score', kind: 'number', unique: 9000, missing: 0, values: [], score: true }, { name: 'repaid_late', kind: 'text', unique: 2, missing: 0, values: [{ value: 'No', count: 20130, share: 0.671 }, { value: 'Yes', count: 9870, share: 0.329 }], score: false }], preview: [['0.4', 'No']], suggested: { target: 'repaid_late', yes: 'Yes', time: null, score: 'score' } }, 201)
    if (url === '/api/projects') return method === 'POST' ? reply({ ...project, status: 'running' }, 201) : reply([project])
    if (url === '/api/projects/p1') return reply(method === 'GET' ? full : project)
    if (url === '/api/overview') return reply({ projects: [project], before: raw.ece, after: k.ece, predictions: 500, known: 0, alarms: 0, batches: [batch] })
    if (url === '/api/batches/7/arrive') { came = true; return reply({ ...b, known: 500 }) }
    if (url.startsWith('/api/batches/7')) return reply({ ...b, can_arrive: !came, target: 'repaid_late', rows_shown: [{ id: 1, row: 1, values: { region: 'West' }, raw: 0.8, chance: 0.58, outcome: came ? true : null }] })
    if (url.startsWith('/api/batches')) return reply([b])
    return reply({ detail: 'Not found' }, 404)
  })
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const open = (path: string) => render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)

test('the words on the pages follow from the numbers', () => {
  expect(character(raw).word).toBe('Overconfident')
  expect(loudest(raw).said).toBeGreaterThan(loudest(raw).real)
  expect(why(r).join(' ')).toContain('This is more than luck.')
  expect(why(all.deposits).join(' ')).toContain('which could be luck')
  expect(soft('Platt scaling')).toBe('Platt scaling'); expect(soft('Naive Bayes')).toBe('naive Bayes'); expect(soft('Random forest')).toBe('random forest')
  expect(helpsFrom(r, 'platt')!).toBeLessThanOrEqual(helpsFrom(r, 'isotonic')!)
})

test('the converter reads between the steps of the curve', () => {
  expect(convert(k.map, 0)).toBe(k.map[0]); expect(convert(k.map, 1)).toBe(k.map[100])
  expect(convert(k.map, 0.805)).toBeCloseTo((k.map[80] + k.map[81]) / 2)
})

test('signed out people see the sign-in form, and a wrong password says so', async () => {
  me = null; open('/')
  await userEvent.type(await screen.findByLabelText('Email'), 'a@example.com'); await userEvent.type(screen.getByLabelText('Password'), 'wrong'); await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
  expect((await screen.findByRole('alert')).textContent).toContain('not correct')
  await userEvent.click(screen.getByRole('button', { name: 'Continue as a guest' })); await screen.findByText('Latest deliveries')
})

test('every side tab opens its page', async () => {
  open('/projects/p1'); const nav = await screen.findByRole('navigation', { name: /main|menu|pages/i }).catch(() => screen.getAllByRole('navigation')[0])
  for (const [tab, title] of [['Reliability', 'Reliability'], ['Methods', 'Methods'], ['Data needed', 'Data needed'], ['Groups', 'Groups'], ['Use it', 'Use it'], ['Handbook', 'Handbook'], ['Converter', 'Converter'], ['Settings', 'Settings'], ['Predictions', 'Predictions'], ['Projects', 'Projects']]) {
    await waitFor(() => within(nav).getByRole('link', { name: new RegExp(`^${tab}`) })); await userEvent.click(within(nav).getByRole('link', { name: new RegExp(`^${tab}`) })); await screen.findByRole('heading', { level: 1, name: title })
    if (tab === 'Use it') await screen.findByText('New cases')
  }
})

test('a new project sends the chosen columns', async () => {
  open('/new'); await userEvent.click(await screen.findByRole('button', { name: /Will the loan be repaid late/ }))
  await userEvent.click(await screen.findByRole('button', { name: 'Start the study' }))
  await waitFor(() => expect(sent.at(-1)).toEqual(['POST', '/api/projects', { dataset_id: 'd1', name: 'Overconfident scores', target: 'repaid_late', yes: 'Yes', time: null, score: 'score', leave: [] }]))
})

test('another repair can be put to work', async () => {
  open('/projects/p1/methods'); await userEvent.click(await screen.findByRole('button', { name: 'Isotonic regression' }))
  expect(screen.getByText(`${pts(rowOf(r, 'own', 'isotonic').ece)} points`)).toBeTruthy()
  await userEvent.click(screen.getByRole('button', { name: 'Use this method for new cases' })); await waitFor(() => expect(sent.at(-1)).toEqual(['PATCH', '/api/projects/p1', { method: 'isotonic' }]))
})

test('outcomes arrive and the promise is judged', async () => {
  open('/predictions/7'); await userEvent.click(await screen.findByRole('button', { name: 'Let the outcomes arrive' }))
  await screen.findByText('32.6%'); expect(screen.getByText('It happened')).toBeTruthy()
})

test('the converter answers while the slider moves', async () => {
  open('/converter'); fireEvent.change(await screen.findByRole('slider'), { target: { value: '90' } })
  const v = `${(convert(k.map, 0.9) * 100).toFixed(1)}%`; expect(screen.getAllByText(v).length).toBeGreaterThan(0)
})
