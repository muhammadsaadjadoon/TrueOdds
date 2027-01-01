import { useState, type FormEvent } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { api, type User } from '../api'
import { useSession } from '../session'

export default function SignIn({ mode }: { mode: 'login' | 'register' }) {
  const { user, setUser } = useSession(), go = useNavigate(), state = useLocation().state as { from?: string } | null
  const [f, setF] = useState({ name: '', email: '', password: '' }), [error, setError] = useState(''), [busy, setBusy] = useState(false), [see, setSee] = useState(false), up = mode === 'register', keep = up && user?.guest
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value })
  const run = async (work: () => Promise<{ user: User }>) => { setBusy(true); setError(''); try { const r = await work(); setUser(r.user); go(state?.from ?? '/', { replace: true }) } catch (e) { setError((e as Error).message); setBusy(false) } }
  const send = (e: FormEvent) => { e.preventDefault(); run(() => (up ? api.register(f) : api.login(f))) }
  return (
    <main className="signin"><form onSubmit={send} className="card">
      <img src="/logo.svg" width={52} height={52} alt="" /><h1>{keep ? 'Keep your work' : up ? 'Create your account' : 'Sign in to TrueOdds'}</h1><p className="muted">{keep ? 'Your projects and predictions move into the new account.' : up ? 'It stays on this computer. No email is sent.' : 'Find out if a model means what it says, and repair it.'}</p>
      {up && <label className="field"><span>Name</span><input value={f.name} onChange={set('name')} autoComplete="name" required maxLength={80} /></label>}
      <label className="field"><span>Email</span><input type="email" value={f.email} onChange={set('email')} autoComplete="email" required /></label>
      <div className="field"><label htmlFor="pw">Password</label><span className="with-icon"><input id="pw" type={see ? 'text' : 'password'} value={f.password} onChange={set('password')} autoComplete={up ? 'new-password' : 'current-password'} required minLength={up ? 8 : 1} /><button type="button" className="icon" aria-label={see ? 'Hide password' : 'Show password'} onClick={() => setSee(!see)}>{see ? <EyeOff size={18} /> : <Eye size={18} />}</button></span>{up && <small>At least 8 characters</small>}</div>
      {error && <p className="alert" role="alert">{error}</p>}
      <button className="btn main big" disabled={busy}>{up ? 'Create account' : 'Sign in'}</button>
      {!user && <><div className="or"><span>or</span></div><button type="button" className="btn big" disabled={busy} onClick={() => run(api.guest)}>Continue as a guest</button></>}
      <p className="muted centre">{up ? <>You have an account? <Link to="/login" state={state}>Sign in</Link></> : <>New here? <Link to="/register" state={state}>Create an account</Link></>}</p>
    </form><p className="muted">© 2027 Muhammad Saad Jadoon. All rights reserved.</p></main>
  )
}
