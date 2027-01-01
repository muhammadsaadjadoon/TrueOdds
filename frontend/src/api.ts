export type Method = 'raw' | 'platt' | 'isotonic' | 'beta' | 'temperature'
export type ModelId = 'logistic' | 'bayes' | 'forest' | 'boost' | 'own'
export type State = 'waiting' | 'fits' | 'high' | 'low'
export interface User { id: number; name: string; email: string | null; role: string; avatar: string | null; guest: boolean; key: string | null; since: string }
export interface Bin { said: number; real: number; low: number; high: number; n: number }
export interface Gain { gain: number; low: number; high: number }
export interface Row {
  id: string; model: ModelId; method: Method; brier: number; logloss: number; ece: number; worst: number; auc: number; mean: number; slope: number; shift: number; reliability: number; resolution: number; uncertainty: number
  honest: { floor: number; top: number; p: number }; curve: Bin[]; cross: number; against: Gain; against_ece: Gain; words: string; map: number[]; hist: number[]
}
export interface Part { name: string; rows: number; yes: number; from?: string; to?: string }
export interface Promise_ { said: number; real: number; n: number; z: number; p: number; p_holm: number; off: boolean }
export interface Group { column: string; value: string; n: number; before: Promise_; after: Promise_ }
export interface Point { mid: number; low: number; high: number }
export interface Result {
  target: string; yes: string; time: string | null; by_time: boolean; score: string | null; base: number; test_base: number; cal_base: number; parts: Part[]; rows: Row[]; pick: string
  need: { sizes: number[]; raw: number; methods: Record<Exclude<Method, 'raw'>, Point[]> }; groups: Group[]; inputs: number; notes: string[]
}
export interface Summary { rows: number; base: number; target: string; yes: string; pick: string; before: number; after: number; floor: number; brier_before: number; brier_after: number; curve_before: [number, number][]; curve_after: [number, number][] }
export interface LiveNumbers { predictions: number; known: number; batches: number; state: State }
export interface Project { id: string; name: string; file: string; status: 'running' | 'done' | 'failed'; progress: number; step: string; summary: Summary | null; method: Method | null; live: LiveNumbers; created: string }
export interface FullProject extends Project { setup: { target: string; yes: string; time: string | null; score: string | null; leave: string[] }; result: Result | null }
export interface Column { name: string; kind: 'date' | 'text' | 'number'; unique: number; missing: number; values: { value: string; count: number; share: number }[]; score: boolean }
export interface Dataset { id: string; name: string; rows: number; columns: Column[]; preview: (string | null)[][]; suggested: { target: string | null; yes: string | null; time: string | null; score: string | null } }
export interface Sample { id: string; title: string; about: string; text: string; rows: number; source: string; mode: 'table' | 'scores' }
export interface Batch { id: number; project_id: string; project: string; source: 'file' | 'example' | 'form' | 'api'; name: string; method: Method; rows: number; mean_raw: number; mean: number; known: number; real: number | null; said: number | null; state: State; created: string }
export interface Prediction { id: number; row: number; values: Record<string, string | number | null>; raw: number; chance: number; outcome: boolean | null }
export interface FullBatch extends Batch { can_arrive: boolean; target: string; rows_shown: Prediction[] }
export interface Verdict { known: number; rows: number; said: number | null; raw: number | null; real: number | null; low?: number; high?: number; z?: number; state: State }
export interface Watch { all: Verdict; recent: Verdict; series: (Verdict & { id: number; name: string; created: string })[]; curves: { raw: Bin[]; chance: Bin[] } | null; errors: { raw: number; chance: number } | null }
export interface Overview { projects: Project[]; before: number | null; after: number | null; predictions: number; known: number; alarms: number; batches: Batch[] }
export interface Notice { id: number; project_id: string | null; project: string | null; kind: 'done' | 'failed' | 'alarm'; text: string; seen: boolean; created: string }
export interface Field { name: string; kind: 'number' | 'text'; value: string | number; options: string[] }

export class ApiError extends Error {
  readonly status: number
  constructor(message: string, status: number) { super(message); this.status = status }
}

async function call<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let r: Response
  const form = body instanceof FormData
  try {
    r = await fetch(path, { method, credentials: 'same-origin', headers: { 'X-TrueOdds': '1', ...(body && !form ? { 'Content-Type': 'application/json' } : {}) }, body: form ? body : body ? JSON.stringify(body) : undefined })
  } catch { throw new ApiError('TrueOdds is not answering. Check that the program is still running.', 0) }
  if (r.status === 204) return undefined as T
  const data = await r.json().catch(() => null)
  if (!r.ok) {
    if (r.status === 401 && !path.startsWith('/api/auth')) window.dispatchEvent(new Event('trueodds-signed-out'))
    const d = data?.detail
    throw new ApiError(typeof d === 'string' ? d : Array.isArray(d) ? String(d[0]?.msg ?? '').replace(/^Value error, /, '') || 'Check your entries.' : 'Something went wrong. Try again.', r.status)
  }
  return data as T
}
const file = (f: File) => { const d = new FormData(); d.append('file', f); return d }
const query = (q: Record<string, unknown>) => new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, String(v)]))

export const api = {
  me: () => call<{ user: User | null }>('/api/me'),
  register: (b: { name: string; email: string; password: string }) => call<{ user: User }>('/api/auth/register', 'POST', b),
  login: (b: { email: string; password: string }) => call<{ user: User }>('/api/auth/login', 'POST', b),
  guest: () => call<{ user: User }>('/api/auth/guest', 'POST'),
  logout: () => call<void>('/api/auth/logout', 'POST'),
  profile: (b: { name?: string; role?: string; avatar?: string }) => call<{ user: User }>('/api/me', 'PATCH', b),
  password: (b: { current: string; new: string }) => call<void>('/api/me/password', 'POST', b),
  remove: (password: string) => call<void>('/api/me/delete', 'POST', { password }),
  key: () => call<{ key: string; user: User }>('/api/me/key', 'POST'),
  dropKey: () => call<{ user: User }>('/api/me/key', 'DELETE'),
  samples: () => call<Sample[]>('/api/samples'),
  sample: (id: string) => call<Dataset>(`/api/datasets/sample/${id}`, 'POST'),
  upload: (f: File) => call<Dataset>('/api/datasets', 'POST', file(f)),
  projects: () => call<Project[]>('/api/projects'),
  project: (id: string) => call<FullProject>(`/api/projects/${id}`),
  create: (b: { dataset_id: string; name: string; target: string; yes: string; time: string | null; score: string | null; leave: string[] }) => call<Project>('/api/projects', 'POST', b),
  change: (id: string, b: { name?: string; method?: Method }) => call<Project>(`/api/projects/${id}`, 'PATCH', b),
  rerun: (id: string) => call<Project>(`/api/projects/${id}/rerun`, 'POST'),
  deleteProject: (id: string) => call<void>(`/api/projects/${id}`, 'DELETE'),
  overview: () => call<Overview>('/api/overview'),
  notices: () => call<Notice[]>('/api/notices'),
  seen: () => call<void>('/api/notices/seen', 'POST'),
  batches: (project?: string) => call<Batch[]>(`/api/batches?${query({ project })}`),
  batch: (id: number, q: { skip?: number; sort?: string } = {}) => call<FullBatch>(`/api/batches/${id}?${query(q)}`),
  deleteBatch: (id: number) => call<void>(`/api/batches/${id}`, 'DELETE'),
  arrive: (id: number) => call<Batch>(`/api/batches/${id}/arrive`, 'POST'),
  outcomes: (id: number, f: File) => call<Batch & { added: number }>(`/api/batches/${id}/outcomes`, 'POST', file(f)),
  example: (id: string) => call<Batch>(`/api/projects/${id}/example`, 'POST'),
  predict: (id: string, f: File) => call<Batch>(`/api/projects/${id}/predict`, 'POST', file(f)),
  form: (id: string) => call<Field[]>(`/api/projects/${id}/form`),
  one: (id: string, values: Record<string, string | number | null>) => call<{ raw: number; chance: number; all: Record<Method, number> }>(`/api/projects/${id}/one`, 'POST', { values }),
  watch: (id: string) => call<Watch>(`/api/projects/${id}/watch`),
}

/* Words and numbers ------------------------------------------------------- */
export const METHODS: Record<Method, { name: string; what: string }> = {
  raw: { name: 'Raw', what: 'The chances as the model says them.' },
  platt: { name: 'Platt scaling', what: 'Stretches and shifts the log-odds. Two numbers, so few cases are enough.' },
  isotonic: { name: 'Isotonic regression', what: 'Any rising staircase. It can repair every shape, but it needs many cases.' },
  beta: { name: 'Beta calibration', what: 'Bends the low and the high end separately. Three numbers.' },
  temperature: { name: 'Temperature scaling', what: 'Makes all opinions weaker or stronger. One number.' },
}
export const ORDER = Object.keys(METHODS) as Method[]
export const MODELS: Record<ModelId, string> = { logistic: 'Logistic regression', bayes: 'Naive Bayes', forest: 'Random forest', boost: 'Boosted trees', own: 'Your model' }
export const num = (v: number, d = 0) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })
export const pct = (v: number, d = 0) => `${num(v * 100, d)}%`
/** Distance between promise and reality, in percentage points. */
export const pts = (v: number) => num(v * 100, 1)
export const day = (s: string) => new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
export function ago(s: string) {
  const m = (Date.now() - new Date(s).getTime()) / 60000
  return m < 1 ? 'just now' : m < 60 ? `${Math.floor(m)} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : day(s)
}
export const STATE: Record<State, string> = { waiting: 'Waiting for outcomes', fits: 'Keeps its promise', high: 'Too high', low: 'Too low' }
export const pickOf = (r: Result) => r.rows.find((x) => x.id === r.pick)!
export const rowOf = (r: Result, model: ModelId, method: Method) => r.rows.find((x) => x.model === model && x.method === method)!
export const eventOf = (r: { target: string; yes: string }) => (/^(1|yes|true|y)$/i.test(r.yes) ? r.target.replaceAll('_', ' ') : `${r.target.replaceAll('_', ' ')}: ${r.yes}`)
/** The repaired chance for a raw one, read from the 101 steps that the server calculated. */
export function convert(map: number[], p: number): number {
  const x = Math.min(1, Math.max(0, p)) * 100, i = Math.min(99, Math.floor(x))
  return map[i] + (map[i + 1] - map[i]) * (x - i)
}
/** What kind of mistake the model makes, from the slope of its log-odds. */
export function character(r: Row): { word: string; text: string } {
  const gap = r.mean - r.curve.reduce((a, b) => a + b.real * b.n, 0) / r.curve.reduce((a, b) => a + b.n, 0)
  if (r.honest.p >= 0.05) return { word: 'Honest', text: 'The remaining distance is what luck alone would produce.' }
  if (r.slope < 0.8) return { word: 'Overconfident', text: 'High chances are too high and low ones too low.' }
  if (r.slope > 1.25) return { word: 'Too cautious', text: 'High chances are too low and low ones too high.' }
  if (Math.abs(gap) > 0.01) return gap > 0 ? { word: 'Too high', text: 'It promises the event more often than it happens.' } : { word: 'Too low', text: 'It promises the event less often than it happens.' }
  return { word: 'Close, not perfect', text: 'The distance is small, but larger than luck alone.' }
}

/** A name inside a sentence: Platt and Bayes keep their capital. */
export const soft = (name: string) => (/^(Platt|Naive)/.test(name) ? name.replace('Naive', 'naive') : name[0].toLowerCase() + name.slice(1))
