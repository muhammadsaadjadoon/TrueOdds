import { useCallback, useEffect, useState, type ReactNode } from 'react'
import {
  Activity, BadgeCheck, Bell, BookOpen, ChevronRight, CircleAlert, CircleCheck, Database, FolderKanban, LayoutDashboard, ListChecks, LogOut, Menu, Moon, PanelLeftClose, PanelLeftOpen, Plus, Search, Send, Settings,
  SlidersHorizontal, Sun, Target, TriangleAlert, Users, Wand2, type LucideIcon,
} from 'lucide-react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { ago, api, type Notice } from '../api'
import { useSession } from '../session'
import Find from './Find'
import { Avatar, useOutside } from './ui'

const PAGES: Record<string, string> = { projects: 'Projects', predictions: 'Predictions', monitor: 'Monitor', converter: 'Converter', handbook: 'Handbook', settings: 'Settings', new: 'New project' }
export const SECTIONS: [string, string, LucideIcon][] = [['', 'Summary', BadgeCheck], ['reliability', 'Reliability', Target], ['methods', 'Methods', Wand2], ['data', 'Data needed', Database], ['groups', 'Groups', Users], ['use', 'Use it', Send]]

function Tab({ to, icon: Icon, children, end, badge }: { to: string; icon: LucideIcon; children: ReactNode; end?: boolean; badge?: number }) {
  return <NavLink to={to} end={end} title={typeof children === 'string' ? children : undefined}><Icon size={19} strokeWidth={1.9} /><span>{children}</span>{badge ? <b>{badge}</b> : null}</NavLink>
}

export default function Shell() {
  const { user, setUser, toast, dark, setDark, projects } = useSession(), go = useNavigate(), { pathname } = useLocation()
  const [small, setSmall] = useState(() => { try { return localStorage.getItem('trueodds-side') === 'small' } catch { return false } }), [drawer, setDrawer] = useState(false), [find, setFind] = useState(false), [seenPath, setSeenPath] = useState(pathname)
  const [me, setMe] = useState(false), [bell, setBell] = useState(false), [notes, setNotes] = useState<Notice[]>([])
  if (seenPath !== pathname) { setSeenPath(pathname); setDrawer(false); setMe(false); setBell(false) }
  const meRef = useOutside(me, useCallback(() => setMe(false), [])), bellRef = useOutside(bell, useCallback(() => setBell(false), []))
  const load = useCallback(() => { api.notices().then(setNotes, () => undefined) }, [])
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t) }, [load, pathname, projects])
  useEffect(() => { const f = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setFind(true) } }; window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f) }, [])
  const fold = () => { setSmall(!small); try { localStorage.setItem('trueodds-side', small ? 'wide' : 'small') } catch { /* storage can be blocked */ } }
  const leave = async () => { try { await api.logout() } catch { /* the cookie is gone either way */ } setUser(null); go('/login') }
  const [, part = '', id = '', sub = ''] = pathname.split('/'), open = part === 'projects' && id ? projects.find((p) => p.id === id) : undefined
  const alarms = projects.filter((p) => p.live.state === 'high' || p.live.state === 'low').length, fresh = notes.filter((n) => !n.seen).length
  const showBell = () => { setBell(!bell); if (!bell && fresh) { api.seen().then(() => setTimeout(load, 1500), () => toast('Could not update the notifications.', true)) } }
  return (
    <div className={`app ${small ? 'small' : ''} ${drawer ? 'drawer' : ''}`}>
      <a href="#main" className="skip">Skip to content</a>
      <aside className="side" aria-label="Sidebar">
        <div className="side-top"><Link to="/" className="brand"><img src="/logo.svg" width={34} height={34} alt="" /><span>TrueOdds</span></Link><button type="button" className="icon fold" aria-label={small ? 'Open the sidebar' : 'Fold the sidebar'} onClick={fold}>{small ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}</button></div>
        <Link to="/new" className="btn main wide" title="New project"><Plus size={19} /><span>New project</span></Link>
        <nav aria-label="Main">
          <p>Workspace</p><Tab to="/" end icon={LayoutDashboard}>Dashboard</Tab><Tab to="/projects" end={!open} icon={FolderKanban}>Projects</Tab>
          {open && <div className="branch" role="group" aria-label={open.name}><strong title={open.name}>{open.name}</strong>{open.status === 'done' ? SECTIONS.map(([k, s, I]) => <Tab key={k} to={`/projects/${id}${k ? `/${k}` : ''}`} end icon={I}>{s}</Tab>) : <Tab to={`/projects/${id}`} icon={BadgeCheck}>Summary</Tab>}</div>}
          <Tab to="/predictions" icon={ListChecks}>Predictions</Tab><Tab to="/monitor" icon={Activity} badge={alarms}>Monitor</Tab>
          <p>Tools</p><Tab to="/converter" icon={SlidersHorizontal}>Converter</Tab><Tab to="/handbook" icon={BookOpen}>Handbook</Tab>
          <p>Account</p><Tab to="/settings" icon={Settings}>Settings</Tab>
        </nav>
        <div ref={meRef} className="me"><button type="button" aria-expanded={me} aria-label="Account menu" onClick={() => setMe(!me)}><Avatar user={user!} /><span><strong>{user!.name}</strong><small>{user!.guest ? 'Guest, kept for 7 days' : user!.role || user!.email}</small></span></button>
          {me && <div className="menu up">{user!.guest && <Link to="/register" className="btn main">Keep my work</Link>}<Link to="/settings"><Settings size={17} />Settings</Link><button type="button" onClick={leave}><LogOut size={17} />Sign out</button></div>}</div>
      </aside>
      <button type="button" className="shade" aria-label="Close the menu" tabIndex={-1} onClick={() => setDrawer(false)} />
      <div className="stage">
        <header className="top">
          <button type="button" className="icon burger" aria-label="Open the menu" onClick={() => setDrawer(true)}><Menu size={21} /></button>
          <nav className="crumbs" aria-label="You are here"><Link to="/">Home</Link>{part && <><ChevronRight size={15} />{id && part === 'projects' ? <Link to="/projects">Projects</Link> : id ? <Link to={`/${part}`}>{PAGES[part]}</Link> : <span>{PAGES[part] ?? 'Page'}</span>}</>}{open && <><ChevronRight size={15} />{sub ? <Link to={`/projects/${id}`}>{open.name}</Link> : <span>{open.name}</span>}</>}{open && sub && <><ChevronRight size={15} /><span>{SECTIONS.find(([k]) => k === sub)?.[1]}</span></>}{part === 'predictions' && id && <><ChevronRight size={15} /><span>Delivery {id}</span></>}</nav>
          <button type="button" className="search" onClick={() => setFind(true)}><Search size={17} /><span>Search</span><kbd>Ctrl K</kbd></button>
          <button type="button" className="icon" aria-label={dark ? 'Use light colours' : 'Use dark colours'} onClick={() => setDark(!dark)}>{dark ? <Sun size={20} /> : <Moon size={20} />}</button>
          <div ref={bellRef} className="bell"><button type="button" className="icon" aria-label={fresh ? `Notifications, ${fresh} new` : 'Notifications'} aria-expanded={bell} onClick={showBell}><Bell size={20} />{fresh > 0 && <i>{fresh > 9 ? '9+' : fresh}</i>}</button>
            {bell && <div className="menu notices"><h2>Notifications</h2>{notes.length ? notes.slice(0, 8).map((n) => { const Icon = n.kind === 'done' ? CircleCheck : n.kind === 'alarm' ? TriangleAlert : CircleAlert; return <Link key={n.id} to={n.kind === 'alarm' ? `/monitor?project=${n.project_id}` : `/projects/${n.project_id}`} className={`${n.kind} ${n.seen ? '' : 'new'}`}><Icon size={19} /><span><strong>{n.project}</strong>{n.text}<small>{ago(n.created)}</small></span></Link> }) : <p>Nothing has happened yet. Finished studies and alarms appear here.</p>}</div>}</div>
        </header>
        <main id="main" key={part + id}><Outlet /></main>
      </div>
      {find && <Find onClose={() => setFind(false)} />}
    </div>
  )
}
