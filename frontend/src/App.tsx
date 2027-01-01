import { useCallback, useEffect, useMemo, useState } from 'react'
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { api, type Project, type User } from './api'
import { SessionContext } from './session'
import Shell from './parts/Shell'
import SignIn from './pages/SignIn'
import Dashboard from './pages/Dashboard'
import Projects from './pages/Projects'
import NewProject from './pages/NewProject'
import ProjectPage from './pages/Project'
import Report from './pages/Report'
import Predictions from './pages/Predictions'
import Delivery from './pages/Delivery'
import Monitor from './pages/Monitor'
import Converter from './pages/Converter'
import Handbook from './pages/Handbook'
import Settings from './pages/Settings'

const TITLES: Record<string, string> = { '/login': 'Sign in', '/register': 'Create account', '/': 'Dashboard', '/projects': 'Projects', '/new': 'New project', '/predictions': 'Predictions', '/monitor': 'Monitor', '/converter': 'Converter', '/handbook': 'Handbook', '/settings': 'Settings' }

/** After signing in, go back to the page the person wanted. */
function GoBack() {
  const from = (useLocation().state as { from?: string } | null)?.from
  return <Navigate to={from ?? '/'} replace />
}

export default function App() {
  const [user, setUser] = useState<User | null>(null), [ready, setReady] = useState(false), [offline, setOffline] = useState(''), [projects, setProjects] = useState<Project[]>([])
  const [notes, setNotes] = useState<{ id: number; text: string; bad: boolean }[]>([]), [dark, setDarkState] = useState(() => document.documentElement.dataset.theme === 'dark')
  const { pathname, search } = useLocation()
  const toast = useCallback((text: string, bad = false) => {
    const id = Date.now() + Math.random()
    setNotes((n) => [...n.slice(-2), { id, text, bad }])
    setTimeout(() => setNotes((n) => n.filter((x) => x.id !== id)), bad ? 7000 : 3200)
  }, [])
  const setDark = useCallback((on: boolean) => {
    document.documentElement.dataset.theme = on ? 'dark' : 'light'
    try { localStorage.setItem('trueodds-theme', on ? 'dark' : 'light') } catch { /* storage can be blocked */ }
    setDarkState(on)
  }, [])
  const refresh = useCallback(() => { api.projects().then(setProjects, () => undefined) }, [])
  useEffect(() => {
    api.me().then((r) => { setUser(r.user); setReady(true) }, (e: Error) => { setOffline(e.message); setReady(true) })
    const out = () => setUser(null)
    window.addEventListener('trueodds-signed-out', out)
    return () => window.removeEventListener('trueodds-signed-out', out)
  }, [])
  const id = user?.id
  useEffect(() => { if (id) refresh(); else setProjects([]) }, [id, refresh])
  const running = projects.some((p) => p.status === 'running')
  useEffect(() => { if (!running) return; const t = setInterval(refresh, 1500); return () => clearInterval(t) }, [running, refresh])
  useEffect(() => { window.scrollTo(0, 0); if (TITLES[pathname]) document.title = `${TITLES[pathname]} | TrueOdds` }, [pathname])
  const session = useMemo(() => ({ user, setUser, toast, dark, setDark, projects, refresh }), [user, toast, dark, setDark, projects, refresh])
  const gate = !ready ? <p className="opening" role="status"><img src="/logo.svg" width={54} height={54} alt="" />Opening TrueOdds</p> : user ? <Outlet /> : <Navigate to="/login" replace state={{ from: pathname + search }} />
  const signed = ready && user && !user.guest
  return (
    <SessionContext.Provider value={session}>
      {offline && <p className="alert" role="alert">{offline}</p>}
      <Routes>
        <Route path="/login" element={signed ? <GoBack /> : <SignIn key="in" mode="login" />} />
        <Route path="/register" element={signed ? <GoBack /> : <SignIn key="up" mode="register" />} />
        <Route element={gate}>
          <Route path="/projects/:id/report" element={<Report />} />
          <Route element={<Shell />}>
            <Route path="/" element={<Dashboard />} /><Route path="/projects" element={<Projects />} /><Route path="/new" element={<NewProject />} /><Route path="/projects/:id/:tab?" element={<ProjectPage />} />
            <Route path="/predictions" element={<Predictions />} /><Route path="/predictions/:id" element={<Delivery />} /><Route path="/monitor" element={<Monitor />} /><Route path="/converter" element={<Converter />} /><Route path="/handbook" element={<Handbook />} /><Route path="/settings" element={<Settings />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <div className="toasts" aria-live="polite">{notes.map((n) => <p key={n.id} className={n.bad ? 'bad' : ''}>{n.text}</p>)}</div>
    </SessionContext.Provider>
  )
}
