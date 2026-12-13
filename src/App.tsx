import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { CostBreakdownCard, type QueryDiagnostics } from './CostBreakdownCard'
import PolicyDocuments from './PolicyDocuments'
import LandingPage, {
  Brand,
  clearActiveUser,
  getActiveUser,
  type ActiveUser,
  type WorkspaceRole,
} from './LandingPage'

const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '')

const paths = {
  dashboard: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M16 3v4M8 3v4M3 10h18" />
    </>
  ),
  calendarCheck: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M16 3v4M8 3v4M3 10h18m6 5 2 2 4-4" />
    </>
  ),
  sparkles: (
    <path d="M10 2.5 12.1 8l5.4 2.1-5.4 2-2.1 5.4-2-5.4-5.5-2L8 8l2-5.5ZM19 13v8m-4-4h8M19 2v4m-2-2h4" />
  ),
  users: (
    <>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8" />
      <circle cx="9" cy="7" r="4" />
    </>
  ),
  bell: (
    <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0" />
  ),
  chevron: <path d="m6 9 6 6 6-6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  arrow: <path d="M4 12h15m-6-6 6 6-6 6" />,
  megaphone: <path d="m3 11 17-6v14L3 14v-3Zm4 4 2 6h3l-2-5m12-6v4" />,
  book: <path d="M4 19V5a2 2 0 0 1 2-2h13v18H6a2 2 0 0 1 0-4h13M8 7h7m-7 4h5" />,
  check: <path d="m5 12 4 4L19 6" />,
  x: <path d="m6 6 12 12M18 6 6 18" />,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m16 16 4 4" />
    </>
  ),
  send: <path d="m22 2-7 20-4-9-9-4 20-7Zm0 0L11 13" />,
  shield: (
    <>
      <path d="M12 22s7-3.5 7-10V5l-7-3-7 3v7c0 6.5 7 10 7 10Z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9 9a3 3 0 0 1 6 0c0 2-3 2-3 4m0 3h.01" />
    </>
  ),
  logout: (
    <>
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </>
  ),
}

type IconName = keyof typeof paths

function Icon({ name, size = 19 }: { name: IconName; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0"
    >
      {paths[name]}
    </svg>
  )
}

type Status = 'Pending' | 'Approved' | 'Rejected' | 'Active' | 'On Leave'
type LeaveType = 'Annual' | 'Sick' | 'Casual'
type Leave = {
  id: number
  employee: string
  type: LeaveType
  start: string
  end: string
  status: 'Pending' | 'Approved' | 'Rejected'
  reason: string
}
type Page = 'dashboard' | 'leaves' | 'assistant' | 'directory' | 'documents'
type MessageSource = {
  document_id?: string
  filename?: string
  page?: number
}
type Message = {
  question: string
  text: string
  sources?: MessageSource[]
  provider?: string
  model?: string
  usage?: {
    provider?: string
    input_tokens?: number
    visible_output_tokens?: number
    thinking_tokens?: number
    billable_output_tokens?: number
    total_tokens?: number
    estimated_cost_usd?: number
  }
  cache_hit?: boolean
}

const current = new Date()
const offset = (days: number) => {
  const d = new Date(current.getFullYear(), current.getMonth(), current.getDate() + days)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const dateObj = (str: string) => new Date(`${str}T12:00:00`)
const shortDate = (str: string) =>
  dateObj(str).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const range = (start: string, end: string) =>
  start === end ? shortDate(start) : `${shortDate(start)} – ${shortDate(end)}`
const days = (l: Leave) => Math.round((Date.parse(l.end) - Date.parse(l.start)) / 86400000) + 1

const seed: Leave[] = [
  { id: 1, employee: 'Alex Morgan', type: 'Annual', start: offset(9), end: offset(11), status: 'Pending', reason: 'Family vacation' },
  { id: 2, employee: 'Alex Morgan', type: 'Sick', start: offset(-10), end: offset(-10), status: 'Approved', reason: 'Medical appointment' },
  { id: 3, employee: 'Alex Morgan', type: 'Annual', start: offset(-19), end: offset(-17), status: 'Approved', reason: 'Personal travel' },
  { id: 4, employee: 'Alex Morgan', type: 'Casual', start: offset(-29), end: offset(-29), status: 'Rejected', reason: 'Personal commitment' },
  { id: 5, employee: 'Alex Morgan', type: 'Casual', start: offset(-42), end: offset(-42), status: 'Rejected', reason: 'Personal commitment' },
  { id: 6, employee: 'Sarah Chen', type: 'Annual', start: offset(4), end: offset(5), status: 'Pending', reason: 'Family event' },
  { id: 7, employee: 'James Williams', type: 'Casual', start: offset(6), end: offset(6), status: 'Pending', reason: 'Personal appointment' },
  { id: 8, employee: 'Olivia Patel', type: 'Sick', start: offset(0), end: offset(0), status: 'Approved', reason: 'Medical leave' },
  { id: 9, employee: 'Noah Brooks', type: 'Annual', start: offset(-1), end: offset(1), status: 'Approved', reason: 'Personal travel' },
]

const WORKSPACE_STORAGE_PREFIX = 'virtualhr_workspace_v1:'

function readStoredWorkspace(username: string): { requests: Leave[]; messages: Message[] } {
  try {
    const raw = localStorage.getItem(`${WORKSPACE_STORAGE_PREFIX}${username}`)
    if (!raw) return { requests: seed, messages: [] }
    const parsed = JSON.parse(raw) as { requests?: Leave[]; messages?: Message[] }
    return {
      requests: Array.isArray(parsed.requests) ? parsed.requests : seed,
      messages: Array.isArray(parsed.messages) ? parsed.messages : [],
    }
  } catch {
    return { requests: seed, messages: [] }
  }
}

function writeStoredWorkspace(username: string, requests: Leave[], messages: Message[]): void {
  try {
    localStorage.setItem(
      `${WORKSPACE_STORAGE_PREFIX}${username}`,
      JSON.stringify({ requests, messages, updatedAt: new Date().toISOString() })
    )
  } catch {
    // ignore storage quota errors
  }
}

const staff = [
  ['Alex Morgan', 'Product Designer', 'Design'],
  ['Sarah Chen', 'Engineering Manager', 'Engineering'],
  ['James Williams', 'People Partner', 'People'],
  ['Olivia Patel', 'Product Manager', 'Product'],
  ['Noah Brooks', 'Software Engineer', 'Engineering'],
  ['Maya Johnson', 'UX Researcher', 'Design'],
  ['Daniel Kim', 'Data Analyst', 'Operations'],
  ['Isabel Rivera', 'Content Designer', 'Design'],
  ['Ethan Gray', 'Software Engineer', 'Engineering'],
  ['Amelia Reed', 'Recruiter', 'People'],
  ['Lucas Scott', 'Account Manager', 'Sales'],
  ['Ava Martin', 'Product Designer', 'Design'],
  ['Leo Nguyen', 'Software Engineer', 'Engineering'],
  ['Zoe Adams', 'Marketing Lead', 'Marketing'],
  ['Oscar Lee', 'Operations Manager', 'Operations'],
  ['Mila Evans', 'Product Manager', 'Product'],
  ['Sam Taylor', 'Account Executive', 'Sales'],
  ['Eva Wright', 'Finance Analyst', 'Finance'],
  ['Nina Shah', 'Data Engineer', 'Engineering'],
  ['Liam Davis', 'Support Lead', 'Operations'],
  ['Ella White', 'HR Coordinator', 'People'],
  ['Ben Park', 'Software Engineer', 'Engineering'],
  ['Jade Wilson', 'Marketing Associate', 'Marketing'],
  ['Adam Miller', 'Finance Manager', 'Finance'],
]

const announcements: { title: string; detail: string; icon: IconName; tone: string; date: string }[] = [
  { title: 'Quarterly all-hands', detail: 'Company updates, team wins, and a live Q&A.', icon: 'megaphone', tone: 'indigo', date: offset(6) },
  { title: 'Holiday calendar updated', detail: 'Check the latest company holidays before planning your time off.', icon: 'calendar', tone: 'blue', date: offset(-2) },
  { title: 'Employee handbook refresh', detail: 'The latest flexible work guidelines are now available.', icon: 'book', tone: 'green', date: offset(-5) },
]

const policies = [
  {
    prompt: 'What is the sick leave policy?',
    text: 'Employees in this demo handbook receive 10 paid sick days per year. Let your manager know as soon as you can, then submit a Sick Leave request in VirtualHR. For absences of three or more consecutive days, HR may ask for supporting documentation.',
    source: '§2.1',
    match: /sick|illness|medical/i,
  },
  {
    prompt: 'How do I request remote work?',
    text: 'Share your proposed remote work dates and working hours with your manager before making plans. For an ongoing arrangement, your manager and the People team will review the request together.',
    source: '§4.2',
    match: /remote|flexible|home/i,
  },
  {
    prompt: 'How many parental leave days are offered?',
    text: 'The demo handbook offers 60 paid days of parental leave for eligible employees. Contact the People team to confirm eligibility and plan your leave dates.',
    source: '§3.1',
    match: /parent|maternity|paternity|adoption/i,
  },
  {
    prompt: 'How do I request annual leave?',
    text: 'Select Request Leave and choose Annual Leave. Enter your dates and a short reason, then submit the request for approval. You can track the decision in My Leaves.',
    source: '§2.2',
    match: /annual|vacation|time off|request leave/i,
  },
]

const nav: { page: Page; title: string; icon: IconName }[] = [
  { page: 'dashboard', title: 'Dashboard', icon: 'dashboard' },
  { page: 'leaves', title: 'My Leaves', icon: 'calendar' },
  { page: 'assistant', title: 'AI HR Assistant', icon: 'sparkles' },
  { page: 'directory', title: 'Team Directory', icon: 'users' },
  { page: 'documents', title: 'Policy Documents', icon: 'book' },
]

function Badge({ status, children }: { status: Status; children?: ReactNode }) {
  const tone =
    status === 'Approved' || status === 'Active'
      ? 'green'
      : status === 'Pending' || status === 'On Leave'
        ? 'amber'
        : 'red'
  return (
    <span className={`badge ${tone}`}>
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
      {children || status}
    </span>
  )
}

function Tile({ icon, tone = 'indigo' }: { icon: IconName; tone?: string }) {
  return (
    <span className={`tile ${tone}`}>
      <Icon name={icon} size={19} />
    </span>
  )
}

function Avatar({ name }: { name: string }) {
  if (name === 'Alex Morgan') {
    return (
      <svg aria-hidden="true" className="size-9 shrink-0 rounded-full" viewBox="0 0 40 40">
        <rect width="40" height="40" fill="#dedcef" />
        <path d="M3 41c1-8 8-12 16-12s16 4 18 12" fill="#44418f" />
        <path d="M16 24h8v9l-4 3-4-3Z" fill="#bd785a" />
        <path d="M11 16c0-8 4-11 10-11 6 0 10 5 9 12l-2 8H12Z" fill="#302336" />
        <path d="M13 16c3 1 8-2 10-5 1 3 3 5 5 5l-1 8c-1 4-4 6-7 6-4 0-7-4-7-8Z" fill="#d79a7a" />
        <path d="M17 20h.01M23 20h.01m-5 5c1 1 3 1 4 0" stroke="#50333a" strokeWidth="1.2" strokeLinecap="round" />
      </svg>
    )
  }
  const tones = [
    'bg-indigo-100 text-indigo-800',
    'bg-emerald-100 text-emerald-800',
    'bg-sky-100 text-sky-800',
    'bg-rose-100 text-rose-800',
  ]
  const initials = name
    .trim()
    .split(/[\s_]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(n => n[0]?.toUpperCase() || '')
    .join('')
  return (
    <span
      aria-hidden="true"
      className={`grid size-9 shrink-0 place-items-center rounded-full text-xs font-semibold ${tones[(name.charCodeAt(0) + name.length) % tones.length]}`}
    >
      {initials || 'U'}
    </span>
  )
}

function Metric({
  icon,
  tone,
  title,
  value,
  unit,
  footer,
  ring,
}: {
  icon: IconName
  tone: string
  title: string
  value: number
  unit: string
  footer: ReactNode
  ring?: number
}) {
  return (
    <article className="panel relative flex min-h-[157px] flex-col justify-between gap-3 p-5">
      <div className="flex items-center gap-3">
        <Tile icon={icon} tone={tone} />
        <h2 className="font-semibold">{title}</h2>
      </div>
      <div className="flex flex-wrap items-baseline gap-x-2">
        <strong className="display-type text-[34px] leading-none font-bold tracking-[-0.02em] text-slate-900 tabular-nums">
          {value}
        </strong>
        <span className="text-sm muted">{unit}</span>
      </div>
      <div className="text-sm muted tabular-nums">{footer}</div>
      {ring !== undefined && (
        <div
          className="absolute right-5 bottom-5 hidden size-[65px] items-center justify-center min-[360px]:flex md:hidden min-[1150px]:flex"
          aria-hidden="true"
        >
          <svg className="absolute inset-0 -rotate-90" viewBox="0 0 64 64">
            <circle cx="32" cy="32" r="27" fill="none" stroke="#eeedf9" strokeWidth="5" />
            <circle
              cx="32"
              cy="32"
              r="27"
              fill="none"
              stroke="#4b43bd"
              strokeWidth="5"
              pathLength="100"
              strokeDasharray={`${ring} 100`}
              strokeLinecap="round"
            />
          </svg>
          <span className="text-sm font-semibold text-indigo-800 tabular-nums">{ring}%</span>
        </div>
      )}
    </article>
  )
}

function LeaveTable({ requests, go, full = false }: { requests: Leave[]; go: () => void; full?: boolean }) {
  const [filter, setFilter] = useState('All statuses')
  const shown = full
    ? requests.filter(l => filter === 'All statuses' || l.status === filter)
    : requests.slice(0, 5)
  return (
    <section className="panel overflow-hidden">
      <div className="section-head">
        <div>
          <h2>My Leave Requests</h2>
          <p>Track the status of your time-off requests.</p>
        </div>
        {full ? (
          <select
            className="control"
            aria-label="Filter requests by status"
            value={filter}
            onChange={e => setFilter(e.target.value)}
          >
            {['All statuses', 'Pending', 'Approved', 'Rejected'].map(s => (
              <option key={s}>{s}</option>
            ))}
          </select>
        ) : (
          <button onClick={go} className="button secondary">
            View all <Icon name="arrow" size={16} />
          </button>
        )}
      </div>
      <table className="data-table mobile-table">
        <thead>
          <tr>
            {['Leave type', 'Date range', 'Days', 'Status'].map(c => (
              <th key={c} scope="col">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map(l => (
            <tr key={l.id}>
              <td data-label="Leave type">
                <span className="flex items-center gap-3 font-semibold">
                  <Tile
                    icon={l.type === 'Annual' ? 'calendar' : l.type === 'Sick' ? 'calendarCheck' : 'clock'}
                    tone={l.type === 'Annual' ? 'indigo' : l.type === 'Sick' ? 'blue' : 'neutral'}
                  />
                  {l.type} Leave
                </span>
              </td>
              <td data-label="Date range">{range(l.start, l.end)}</td>
              <td data-label="Days">{days(l)}</td>
              <td data-label="Status">
                <Badge status={l.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!shown.length && <p className="p-6 text-sm muted">No requests match this filter.</p>}
      <div className="border-t border-slate-200 px-5 py-3.5 text-sm muted">
        Showing {shown.length} of {requests.length} requests
      </div>
    </section>
  )
}

function Announcements() {
  return (
    <section className="panel">
      <div className="section-head !pb-2">
        <div>
          <h2>Company Announcements</h2>
          <p>What’s new around the company.</p>
        </div>
      </div>
      <div className="divide-y divide-slate-100 px-5">
        {announcements.map(item => (
          <article key={item.title} className="flex gap-3 py-3.5">
            <Tile icon={item.icon} tone={item.tone} />
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                <h3 className="font-semibold">{item.title}</h3>
                <time className="muted" dateTime={item.date}>
                  {shortDate(item.date)}
                </time>
              </div>
              <p className="mt-1 leading-relaxed muted">{item.detail}</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}

function AssistantShortcut({ open }: { open: () => void }) {
  return (
    <section className="relative isolate overflow-hidden rounded-xl bg-[#242056] p-5 text-white shadow-sm [--heading-color:white]">
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute -right-10 -top-[72px] -z-10 h-[265px] w-[250px] text-[#6454ca]"
        viewBox="0 0 250 265"
        fill="none"
      >
        <defs>
          <radialGradient id="glow">
            <stop stopColor="#5843b9" stopOpacity=".65" />
            <stop offset="1" stopColor="#5843b9" stopOpacity="0" />
          </radialGradient>
        </defs>
        <ellipse cx="170" cy="120" rx="125" ry="120" fill="url(#glow)" />
        {[0, 1, 2, 3, 4, 5, 6, 7, 8].map(n => (
          <ellipse
            key={n}
            cx="174"
            cy="115"
            rx={53 + n * 9}
            ry={19 + n * 7}
            transform="rotate(-40 174 115)"
            stroke="currentColor"
            strokeOpacity={0.66 - n * 0.045}
          />
        ))}
        <path
          d="m158 105 4 11 11 4-11 4-4 11-4-11-11-4 11-4zM206 82l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"
          fill="#c1b8ff"
        />
      </svg>
      <div className="mb-2 flex items-center gap-2 font-semibold text-indigo-100">
        <Icon name="sparkles" size={17} /> HR POLICY ASSISTANT
      </div>
      <h2 className="text-lg font-semibold">Ask HR Policy AI</h2>
      <p className="mt-1 max-w-[280px] text-indigo-100">
        Get quick answers from the company handbook.
      </p>
      <button className="button mt-3 bg-white text-indigo-900 hover:bg-indigo-100" onClick={open}>
        Open assistant <Icon name="arrow" size={16} />
      </button>
    </section>
  )
}

function Directory({ onLeave }: { onLeave: Set<string> }) {
  const [query, setQuery] = useState('')
  const results = staff.filter(person =>
    person.join(' ').toLowerCase().includes(query.trim().toLowerCase())
  )
  return (
    <section className="panel overflow-hidden">
      <div className="section-head">
        <div>
          <h2>Employee Directory</h2>
          <p>
            {results.length} {results.length === 1 ? 'employee' : 'employees'} listed
          </p>
        </div>
        <label className="control energy-field flex items-center gap-2">
          <Icon name="search" size={17} />
          <input
            aria-label="Search employees"
            placeholder="Search employees…"
            value={query}
            onChange={e => setQuery(e.target.value)}
            className="w-full min-w-0 bg-transparent outline-none"
          />
        </label>
      </div>
      <table className="data-table mobile-table">
        <thead>
          <tr>
            {['Name', 'Role', 'Department', 'Status'].map(c => (
              <th key={c} scope="col">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {results.map(([name, role, department]) => (
            <tr key={name}>
              <td data-label="Name">
                <span className="flex items-center gap-3 font-semibold">
                  <Avatar name={name} />
                  {name}
                </span>
              </td>
              <td data-label="Role">{role}</td>
              <td data-label="Department">{department}</td>
              <td data-label="Status">
                <Badge status={onLeave.has(name) ? 'On Leave' : 'Active'} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!results.length && <p className="p-6 text-sm muted">No employees match your search.</p>}
    </section>
  )
}

function Queue({
  pending,
  decide,
}: {
  pending: Leave[]
  decide: (id: number, status: 'Approved' | 'Rejected') => void
}) {
  return (
    <section className="panel overflow-hidden">
      <div className="section-head">
        <div>
          <h2>Pending Approval Queue</h2>
          <p>Review and respond to employee leave requests.</p>
        </div>
        <Badge status="Pending">{pending.length} pending</Badge>
      </div>
      <table className="data-table mobile-table">
        <thead>
          <tr>
            {['Employee', 'Department', 'Leave dates', 'Reason', 'Actions'].map(c => (
              <th key={c} scope="col">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {pending.map(l => (
            <tr key={l.id}>
              <td data-label="Employee">
                <span className="flex items-center gap-3 font-semibold">
                  <Avatar name={l.employee} />
                  {l.employee}
                </span>
              </td>
              <td data-label="Department">{staff.find(p => p[0] === l.employee)?.[2] ?? 'General'}</td>
              <td data-label="Leave dates">{range(l.start, l.end)}</td>
              <td data-label="Reason" className="break-words">
                {l.reason}
              </td>
              <td data-label="Actions">
                <div className="flex gap-1">
                  <button
                    data-energy-action
                    className="icon-button text-green-800 hover:bg-green-100"
                    aria-label={`Approve request from ${l.employee}`}
                    onClick={() => decide(l.id, 'Approved')}
                  >
                    <Icon name="check" />
                  </button>
                  <button
                    data-energy-action
                    className="icon-button text-red-800 hover:bg-red-100"
                    aria-label={`Reject request from ${l.employee}`}
                    onClick={() => decide(l.id, 'Rejected')}
                  >
                    <Icon name="x" />
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!pending.length && (
        <p className="p-6 text-sm muted">You’re all caught up. No leave requests need review.</p>
      )}
    </section>
  )
}

type BackendMetrics = {
  chat_requests: number
  cache_hits: number
  cache_misses: number
  cache_hit_rate_percent: number
  llm_requests: number
  total_api_cost_usd: number
  estimated_cost_saved_usd: number
  average_response_time_ms: number
  average_retrieval_time_ms: number
}

function renderInlineMarkdown(value: string): ReactNode[] {
  // Render the common Markdown inline syntax returned by the LLM without
  // injecting HTML into the page. React escapes ordinary text automatically.
  const tokenPattern = /(\[[^\]]+\]\(https?:\/\/[^)\s]+\)|\*\*[^*\n]+?\*\*|__[^_\n]+?__|\*[^*\n]+?\*|_[^_\n]+?_|`[^`\n]+`)/g
  return value.split(tokenPattern).filter(Boolean).map((part, index) => {
    const link = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/)
    if (link) {
      return (
        <a
          key={index}
          href={link[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-indigo-700 underline decoration-indigo-300 underline-offset-2 hover:text-indigo-900"
        >
          {link[1]}
        </a>
      )
    }
    if ((part.startsWith('**') && part.endsWith('**')) || (part.startsWith('__') && part.endsWith('__'))) {
      return <strong key={index} className="font-semibold">{part.slice(2, -2)}</strong>
    }
    if ((part.startsWith('*') && part.endsWith('*')) || (part.startsWith('_') && part.endsWith('_'))) {
      return <em key={index} className="italic">{part.slice(1, -1)}</em>
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return <code key={index} className="rounded bg-slate-100 px-1 py-0.5 text-[0.92em]">{part.slice(1, -1)}</code>
    }
    return <span key={index}>{part}</span>
  })
}

function MarkdownAnswer({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const blocks: ReactNode[] = []
  let paragraph: string[] = []
  let listItems: string[] = []
  let listType: 'ul' | 'ol' | null = null

  const flushParagraph = () => {
    if (!paragraph.length) return
    blocks.push(
      <p key={`p-${blocks.length}`} className="leading-relaxed">
        {paragraph.map((line, index) => (
          <span key={index}>
            {index > 0 && <br />}
            {renderInlineMarkdown(line)}
          </span>
        ))}
      </p>,
    )
    paragraph = []
  }
  const flushList = () => {
    if (!listItems.length || !listType) return
    const items = listItems.map((item, index) => <li key={index}>{renderInlineMarkdown(item)}</li>)
    blocks.push(
      listType === 'ul'
        ? <ul key={`ul-${blocks.length}`} className="ml-5 list-disc space-y-1">{items}</ul>
        : <ol key={`ol-${blocks.length}`} className="ml-5 list-decimal space-y-1">{items}</ol>,
    )
    listItems = []
    listType = null
  }

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) {
      flushParagraph()
      flushList()
      continue
    }

    const unordered = line.match(/^[-*•]\s+(.+)$/)
    const ordered = line.match(/^\d+[.)]\s+(.+)$/)
    if (unordered || ordered) {
      flushParagraph()
      const nextType = unordered ? 'ul' : 'ol'
      if (listType && listType !== nextType) flushList()
      listType = nextType
      listItems.push((unordered || ordered)![1])
      continue
    }

    flushList()
    const heading = line.match(/^(#{1,3})\s+(.+)$/)
    if (heading) {
      flushParagraph()
      const level = heading[1].length
      const className = level === 1 ? 'text-lg font-semibold' : 'font-semibold'
      blocks.push(<p key={`h-${blocks.length}`} className={className}>{renderInlineMarkdown(heading[2])}</p>)
      continue
    }
    paragraph.push(line)
  }

  flushParagraph()
  flushList()
  return <div className="space-y-3">{blocks}</div>
}

function sourceHref(source: MessageSource): string | null {
  const params = new URLSearchParams()
  if (source.document_id) params.set('document_id', source.document_id)
  else if (source.filename) params.set('filename', source.filename)
  else return null
  if (typeof source.page === 'number') params.set('page', String(source.page))
  return `${API_BASE}/source?${params.toString()}`
}

function Assistant({ messages, ask }: { messages: Message[]; ask: (question: string) => void }) {
  const [draft, setDraft] = useState('')
  const thread = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (thread.current) thread.current.scrollTop = thread.current.scrollHeight
  }, [messages])
  function submit(e: FormEvent) {
    e.preventDefault()
    if (draft.trim()) {
      ask(draft.trim())
      setDraft('')
    }
  }
  return <section className="panel mx-auto max-w-[800px] overflow-hidden">
    <div className="section-head border-b border-slate-200"><div className="flex items-center gap-3"><Tile icon="sparkles"/><div><h2>Virtual HR Assistant</h2><p>Ask a question about your workplace policies.</p></div></div><span className="badge indigo flex-wrap"><Icon name="shield" size={14}/>Grounded in Company HR Policy</span></div>
    <div className="bg-slate-50/65 p-5">
      <div className="flex flex-wrap gap-2">{policies.slice(0, 3).map(p => <button key={p.prompt} onClick={() => ask(p.prompt)} className="button secondary max-w-full py-2 text-indigo-900">{p.prompt}</button>)}</div>
      <div ref={thread} role="log" aria-label="Policy conversation" className="mt-5 flex max-h-[440px] flex-col gap-5 overflow-y-auto py-1">{messages.map((m, i) => <div key={i} className="flex flex-col gap-3">
        <p className="ml-auto max-w-[86%] break-words rounded-xl rounded-tr-sm bg-[#3730A3] px-4 py-3 text-white">{m.question}</p>
        <div className="flex items-start gap-2"><Tile icon="sparkles"/><div className="panel max-w-[88%] p-4">
          <MarkdownAnswer text={m.text} />
          {(m.provider || m.model || m.usage || typeof m.cache_hit === 'boolean') && <div className="mt-3 flex flex-wrap gap-2">
            {m.provider && <span className="badge indigo">{m.provider}</span>}
            {m.model && <span className="badge">{m.model}</span>}
            {typeof m.cache_hit === 'boolean' && <span className="badge">{m.cache_hit ? 'Semantic cache hit' : 'LLM response'}</span>}
          </div>}
          {m.usage && <div className="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
            <p className="mb-2 font-semibold text-slate-700">Token usage</p>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {typeof m.usage.input_tokens === 'number' && <span>Input: {m.usage.input_tokens}</span>}
              {typeof m.usage.visible_output_tokens === 'number' && <span>Output: {m.usage.visible_output_tokens}</span>}
              {typeof m.usage.thinking_tokens === 'number' && <span>Thinking: {m.usage.thinking_tokens}</span>}
              {typeof m.usage.total_tokens === 'number' && <span>Total: {m.usage.total_tokens}</span>}
            </div>
            {typeof m.usage.estimated_cost_usd === 'number' && <p className="mt-2 font-medium text-slate-700">Estimated cost: ${m.usage.estimated_cost_usd.toFixed(6)} USD</p>}
          </div>}
          {m.sources && m.sources.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-x-3 gap-y-2 text-sm">
              {m.sources.map((source, sourceIndex) => {
                const href = sourceHref(source)
                if (!href) return null
                const label = `${source.filename || 'HR policy'}${typeof source.page === 'number' ? ` · p. ${source.page}` : ''}`
                return (
                  <a
                    key={`${source.document_id || source.filename || 'source'}-${source.page ?? sourceIndex}`}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-indigo-700 underline decoration-indigo-300 underline-offset-2 hover:text-indigo-900"
                  >
                    {label}
                  </a>
                )
              })}
            </div>
          )}
        </div></div>
      </div>)}</div>
    </div>
    <form onSubmit={submit} className="border-t border-slate-200 p-4"><div className="flex gap-2"><span className="energy-field min-w-0 flex-1"><input aria-label="Your policy question" className="control block w-full" placeholder="Ask about an HR policy…" value={draft} onChange={e => setDraft(e.target.value)} maxLength={500}/></span><button type="submit" className="button primary" disabled={!draft.trim()} aria-label="Send question"><Icon name="send" size={18}/></button></div><p className="mt-2 text-sm muted">Connected to the HR policy assistant · Answers retrieved from your uploaded handbook.</p></form>
  </section>
}

function RequestDialog({
  employeeName,
  close,
  save,
}: {
  employeeName: string
  close: () => void
  save: (leave: Leave) => void
}) {
  const modal = useRef<HTMLDialogElement>(null)
  const [start, setStart] = useState('')
  useEffect(() => {
    modal.current?.showModal()
  }, [])
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const reason = String(data.get('reason') || '').trim()
    if (!reason) {
      const field = e.currentTarget.elements.namedItem('reason') as HTMLTextAreaElement
      field.setCustomValidity('Enter a reason for your leave request.')
      field.reportValidity()
      return
    }
    save({
      id: Date.now(),
      employee: employeeName,
      type: data.get('type') as LeaveType,
      start,
      end: String(data.get('end')),
      reason,
      status: 'Pending',
    })
  }
  return (
    <dialog
      ref={modal}
      aria-labelledby="request-title"
      onCancel={e => {
        e.preventDefault()
        close()
      }}
      onClick={e => {
        if (e.target === e.currentTarget) close()
      }}
      className="m-auto w-[calc(100%-32px)] max-w-[480px] overflow-visible rounded-xl border border-slate-200 bg-white text-slate-900 shadow-xl backdrop:bg-slate-900/45"
    >
      <form onSubmit={submit} className="p-5 sm:p-6">
        <div className="mb-5 flex items-start justify-between gap-2">
          <div>
            <Tile icon="calendar" />
            <h2 id="request-title" className="mt-3 text-xl font-semibold">
              Request Leave
            </h2>
            <p className="mt-1 text-sm muted">Fill in your details to submit a time-off request.</p>
          </div>
          <button
            type="button"
            className="icon-button secondary"
            aria-label="Close leave request"
            onClick={close}
          >
            <Icon name="x" />
          </button>
        </div>
        <div className="grid gap-4">
          <label className="grid gap-1.5 font-semibold">
            Leave type
            <select autoFocus name="type" className="control font-normal" required defaultValue="">
              <option value="" disabled>
                Select a leave type
              </option>
              {['Annual', 'Sick', 'Casual'].map(t => (
                <option key={t} value={t}>
                  {t} Leave
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="grid min-w-0 gap-1.5 font-semibold">
              Start date
              <span className="energy-field min-w-0">
                <input
                  name="start"
                  type="date"
                  value={start}
                  min={offset(0)}
                  required
                  onChange={e => setStart(e.target.value)}
                  className="control block w-full min-w-0 font-normal"
                />
              </span>
            </label>
            <label className="grid min-w-0 gap-1.5 font-semibold">
              End date
              <span className="energy-field min-w-0">
                <input
                  name="end"
                  type="date"
                  min={start || offset(0)}
                  required
                  className="control block w-full min-w-0 font-normal"
                />
              </span>
            </label>
          </div>
          <label className="grid gap-1.5 font-semibold">
            Reason
            <span className="energy-field">
              <textarea
                name="reason"
                required
                maxLength={500}
                rows={3}
                onChange={e => e.currentTarget.setCustomValidity('')}
                className="control block w-full resize-y font-normal"
                placeholder="Briefly describe the reason for your request…"
              />
            </span>
          </label>
        </div>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={close} className="button secondary">
            Cancel
          </button>
          <button type="submit" className="button primary">
            Submit request
          </button>
        </div>
      </form>
    </dialog>
  )
}

type EnergyBurst = { id: number; top: number; left: number; width: number; height: number }
const allowsEnergyMotion = () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches

export default function App() {
  const initialUser = getActiveUser()
  const [activeUser, setActiveUser] = useState<ActiveUser | null>(initialUser)
  const [view, setView] = useState<'landing' | 'dashboard'>('landing')
  const [page, setPage] = useState<Page>('dashboard')
  const [role, setRole] = useState<WorkspaceRole>(() => initialUser?.role ?? 'employee')

  const [requests, setRequests] = useState<Leave[]>(() =>
    initialUser ? readStoredWorkspace(initialUser.username).requests : seed
  )
  const [requestOpen, setRequestOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [notifications, setNotifications] = useState(false)
  const [unread, setUnread] = useState(true)
  const [decisionIds, setDecisionIds] = useState<number[]>([])
  const [notice, setNotice] = useState('')
  const [burst, setBurst] = useState<EnergyBurst | null>(null)
  const energySequence = useRef(0)
  const [messages, setMessages] = useState<Message[]>(() =>
    initialUser ? readStoredWorkspace(initialUser.username).messages : []
  )
  const loadedUserRef = useRef<string | null>(initialUser?.username ?? null)
  const [latestCost, setLatestCost] = useState<QueryDiagnostics | null>(null)
  const [backendMetrics, setBackendMetrics] = useState<BackendMetrics | null>(null)
  const [metricsError, setMetricsError] = useState(false)

  const requestButton = useRef<HTMLButtonElement>(null)
  const menuButton = useRef<HTMLButtonElement>(null)
  const notificationButton = useRef<HTMLButtonElement>(null)
  const navFirst = useRef<HTMLButtonElement>(null)
  const dismissNotifications = useRef<HTMLButtonElement>(null)

  const admin = role === 'admin'
  const currentUserName = activeUser?.name || (admin ? 'HR Admin' : 'Alex Morgan')
  const mine = requests.filter(
    l => l.employee === 'Alex Morgan' || l.employee === currentUserName
  )
  const pending = requests.filter(l => l.status === 'Pending')
  const myPending = mine.filter(l => l.status === 'Pending').length
  const today = offset(0)
  const taken = mine
    .filter(l => l.status === 'Approved' && l.start <= today)
    .reduce((sum, l) => sum + days({ ...l, end: l.end < today ? l.end : today }), 0)
  const balance = Math.max(
    0,
    21 -
    mine
      .filter(l => l.status === 'Approved' && l.type === 'Annual')
      .reduce((sum, l) => sum + days(l), 0)
  )
  const onLeave = new Set(
    requests
      .filter(l => l.status === 'Approved' && l.start <= offset(0) && l.end >= offset(0))
      .map(l => l.employee)
  )
  const recentDecisions = decisionIds.flatMap(id => mine.filter(r => r.id === id))
  const greetingDate = current.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  })

  useEffect(() => {
    if (!activeUser) return
    if (loadedUserRef.current !== activeUser.username) {
      const stored = readStoredWorkspace(activeUser.username)
      loadedUserRef.current = activeUser.username
      setRequests(stored.requests)
      setMessages(stored.messages)
      return
    }
    writeStoredWorkspace(activeUser.username, requests, messages)
  }, [activeUser, requests, messages])

  useEffect(() => {
    let active = true
    async function loadMetrics() {
      try {
        const response = await fetch(`${API_BASE}/metrics`)
        if (!response.ok) throw new Error('Metrics unavailable')
        const data: BackendMetrics = await response.json()
        if (active) {
          setBackendMetrics(data)
          setMetricsError(false)
        }
      } catch {
        if (active) setMetricsError(true)
      }
    }
    loadMetrics()
    const interval = window.setInterval(loadMetrics, 10000)
    return () => {
      active = false
      window.clearInterval(interval)
    }
  }, [])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 4200)
    return () => window.clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    if (menuOpen) navFirst.current?.focus()
  }, [menuOpen])

  useEffect(() => {
    if (notifications) dismissNotifications.current?.focus()
  }, [notifications])

  useEffect(() => {
    if (!burst) return
    const timer = window.setTimeout(() => setBurst(null), 800)
    return () => window.clearTimeout(timer)
  }, [burst])

  function energizeAction(target: Element) {
    if (!allowsEnergyMotion()) return
    const { top, left, width, height } = target.getBoundingClientRect()
    setBurst({ id: ++energySequence.current, top, left, width, height })
  }

  function go(next: Page) {
    setPage(next)
    if (menuOpen) menuButton.current?.focus()
    setMenuOpen(false)
    setNotifications(false)
    window.scrollTo(0, 0)
  }

  function closeRequest() {
    setRequestOpen(false)
    requestAnimationFrame(() => requestButton.current?.focus())
  }

  function closeNotifications() {
    setNotifications(false)
    notificationButton.current?.focus()
  }

  function handleLogout() {
    clearActiveUser()
    loadedUserRef.current = null
    setActiveUser(null)
    setMenuOpen(false)
    setNotifications(false)
    setView('landing')
    window.scrollTo(0, 0)
  }

  async function ask(question: string) {
    const userSessionId = `virtualhr_user_${activeUser?.username || 'alex_morgan'}`
    try {
      const response = await fetch(`${API_BASE}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question, session_id: userSessionId }),
      })

      const data = await response.json()
      if (!response.ok) {
        const detail =
          typeof data.detail === 'string' ? data.detail : `Backend error: ${response.status}`
        throw new Error(detail)
      }

      // The current backend returns usage and performance directly; it does
      // not return the legacy seven-stage `cost_breakdown` object.
      setLatestCost({
        provider: String(data.provider ?? data.usage?.provider ?? 'Unknown provider'),
        model: String(data.model ?? data.usage?.model ?? 'Unknown model'),
        cache_hit: Boolean(data.cache_hit),
        usage: data.usage ?? {},
        performance: data.performance ?? {},
      })

      const sources: MessageSource[] = Array.isArray(data.sources)
        ? data.sources.filter((source: unknown): source is MessageSource =>
            Boolean(source && typeof source === 'object' && (
              typeof (source as MessageSource).document_id === 'string' ||
              typeof (source as MessageSource).filename === 'string'
            ))
          )
        : []

      setMessages(previous => [...previous, {
        question,
        text: data.answer ?? 'No answer was returned by the assistant.',
        sources,
        provider: data.provider,
        model: data.model,
        usage: data.usage,
        cache_hit: data.cache_hit,
      }])
    } catch (error) {
      setMessages(previous => [
        ...previous,
        {
          question,
          text:
            error instanceof Error
              ? `Connection error: ${error.message}`
              : 'Could not connect to the HR assistant.',
        },
      ])
    }
  }

  function decide(id: number, status: 'Approved' | 'Rejected') {
    setRequests(previous => previous.map(l => (l.id === id ? { ...l, status } : l)))
    setNotice(`Leave request ${status.toLowerCase()}.`)
    setDecisionIds(previous => [id, ...previous])
    if (mine.some(l => l.id === id)) setUnread(true)
  }

  const title =
    page === 'dashboard'
      ? admin
        ? 'HR Admin Dashboard'
        : 'Dashboard Overview'
      : page === 'leaves'
        ? 'My Leaves'
        : page === 'directory'
          ? 'Team Directory'
          : page === 'documents'
            ? 'Policy Documents'
            : 'AI HR Assistant'

  const description =
    page === 'dashboard'
      ? admin
        ? 'Manage your people, review requests, and see who’s away.'
        : 'Here’s what’s happening with your leave and company updates.'
      : page === 'leaves'
        ? 'View your time off and manage your leave requests.'
        : page === 'directory'
          ? 'Find colleagues across the company.'
          : page === 'documents'
            ? 'Upload, review, and remove indexed HR policy PDFs.'
            : 'Find answers in your company’s HR handbook.'

  if (view === 'landing' || !activeUser) {
    return (
      <LandingPage
        activeUser={activeUser}
        onLogout={handleLogout}
        onGoHome={() => {
          setView('landing')
          window.scrollTo(0, 0)
        }}
        onOpenDashboard={user => {
          const stored = readStoredWorkspace(user.username)
          loadedUserRef.current = user.username
          setRequests(stored.requests)
          setMessages(stored.messages)
          setActiveUser(user)
          setRole(user.role)
          setPage('dashboard')
          setView('dashboard')
          window.scrollTo(0, 0)
        }}
      />
    )
  }

  const displayName = activeUser.name || (admin ? 'HR Admin' : 'Alex Morgan')
  const displayUsername = activeUser.username || (admin ? 'hr_admin' : 'alex_morgan')

  return (
    <div
      className="min-h-screen"
      onInputCapture={e => {
        if (!(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement))
          return
        if (allowsEnergyMotion())
          e.target.closest('.energy-field')?.setAttribute('data-energized', '')
      }}
      onAnimationEndCapture={e => {
        if (e.animationName === 'energy-field-sweep' && e.target instanceof HTMLElement)
          e.target.removeAttribute('data-energized')
      }}
      onClickCapture={e => {
        if (!(e.target instanceof Element)) return
        const button = e.target.closest<HTMLButtonElement>(
          'button.primary, button[data-energy-action]'
        )
        if (button && !button.disabled && !(button.form && button.type === 'submit'))
          energizeAction(button)
      }}
      onSubmitCapture={e => {
        const submitter = (e.nativeEvent as SubmitEvent).submitter
        if (submitter?.matches('button.primary')) energizeAction(submitter)
      }}
      onKeyDown={e => {
        if (e.key !== 'Escape') return
        if (notifications) closeNotifications()
        if (menuOpen) {
          setMenuOpen(false)
          menuButton.current?.focus()
        }
      }}
    >
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <span className="ambient-orb--indigo" />
        <span className="ambient-orb--gold">
          {burst && <span key={burst.id} className="ambient-orb-pulse" />}
        </span>
      </div>

      {menuOpen && (
        <button
          aria-label="Close navigation"
          className="fixed top-16 right-0 bottom-0 left-[240px] z-30 bg-slate-900/35 md:hidden"
          onClick={() => {
            setMenuOpen(false)
            menuButton.current?.focus()
          }}
        />
      )}

      <aside
        id="sidebar"
        aria-label="Workspace navigation"
        className={`${menuOpen ? 'flex' : 'hidden'} glass-surface fixed left-0 top-16 bottom-0 z-40 w-[240px] flex-col border-r md:top-0 md:flex`}
      >
        <button
          onClick={() => {
            setView('landing')
            setMenuOpen(false)
            window.scrollTo(0, 0)
          }}
          className="hidden h-16 shrink-0 items-center gap-2.5 border-b border-slate-200 px-6 text-left md:flex"
          aria-label="Back to VirtualHR Home (stays signed in)"
        >
          <Brand />
        </button>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3.5 pt-7">
          <p className="mb-2 px-3 text-sm font-semibold tracking-[0.06em] text-slate-600">GENERAL</p>
          <nav className="grid gap-1">
            {nav.filter(item => item.page !== 'documents' || admin).map((item, i) => (
              <button
                key={item.page}
                ref={i === 0 ? navFirst : undefined}
                aria-current={page === item.page ? 'page' : undefined}
                onClick={() => go(item.page)}
                className={`nav-item ${page === item.page ? 'selected' : ''}`}
              >
                <Icon name={item.icon} />
                {item.title}
              </button>
            ))}
          </nav>
          <div className="mt-auto pb-3 pt-4">
            <button onClick={() => go('assistant')} className="nav-item w-full">
              <Icon name="help" />
              Help &amp; Support
            </button>
          </div>
        </div>
        <div className="border-t border-slate-200 p-3.5">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-2.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <Avatar name={displayName} />
              <div className="min-w-0">
                <p className="truncate font-semibold text-slate-900">@{displayUsername}</p>
                {displayName.toLowerCase() !== displayUsername.toLowerCase() && (
                  <p className="truncate text-xs text-slate-500">{displayName}</p>
                )}
                <span className="badge indigo mt-1">{admin ? 'HR Admin' : 'Employee'}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setView('landing')
                setMenuOpen(false)
                window.scrollTo(0, 0)
              }}
              className="icon-button secondary shrink-0"
              title="Back to Home"
              aria-label="Back to Home"
            >
              <Icon name="arrow" size={16} />
            </button>
          </div>
        </div>
      </aside>

      <div className="md:ml-[240px]">
        <header className="glass-surface sticky top-0 z-20 flex h-16 items-center justify-between gap-1 border-b px-3 sm:gap-3 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-1.5 text-slate-900">
            <button
              ref={menuButton}
              className="icon-button md:hidden"
              aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
              aria-expanded={menuOpen}
              aria-controls="sidebar"
              onClick={() => setMenuOpen(!menuOpen)}
            >
              <Icon name={menuOpen ? 'x' : 'menu'} />
            </button>
            <p className="font-semibold">
              Hi, {displayName}!{' '}
              <span className="ml-1 hidden font-normal muted sm:inline">Welcome back.</span>
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <span className="badge indigo hidden sm:inline-flex">
              <Icon name="shield" size={13} />
              {admin ? 'HR Admin Workspace' : 'Employee Workspace'}
            </span>
            <div className="relative">
              <button
                ref={notificationButton}
                className="icon-button secondary relative"
                aria-label={unread ? 'Notifications, unread updates' : 'Notifications'}
                aria-expanded={notifications}
                onClick={() => {
                  if (notifications) closeNotifications()
                  else {
                    setNotifications(true)
                    setUnread(false)
                  }
                }}
              >
                <Icon name="bell" />
                {unread && (
                  <span className="absolute right-2.5 top-2.5 size-2 rounded-full border-2 border-white bg-indigo-600" />
                )}
              </button>
              {notifications && (
                <section
                  aria-label="Notifications"
                  className="panel fixed right-3 top-[70px] w-[calc(100%-24px)] max-w-[340px] p-4 sm:absolute sm:right-0 sm:top-[52px] sm:w-[340px]"
                >
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-semibold">Notifications</h2>
                    <button
                      ref={dismissNotifications}
                      className="icon-button"
                      onClick={closeNotifications}
                      aria-label="Close notifications"
                    >
                      <Icon name="x" />
                    </button>
                  </div>
                  <div className="grid gap-3">
                    {recentDecisions.slice(0, 2).map(r => (
                      <p key={r.id}>
                        Your {r.type.toLowerCase()} leave for {range(r.start, r.end)} was{' '}
                        {r.status.toLowerCase()}.
                      </p>
                    ))}
                    <p className="muted">The company holiday calendar was updated.</p>
                    <p className="muted">
                      The quarterly all-hands is on {shortDate(announcements[0].date)}.
                    </p>
                  </div>
                </section>
              )}
            </div>
            <button
              ref={requestButton}
              className="button primary whitespace-nowrap"
              aria-label="Request Leave"
              onClick={() => {
                setRequestOpen(true)
                setNotifications(false)
              }}
            >
              <Icon name="plus" size={17} />
              <span>
                Request<span className="hidden min-[430px]:inline"> Leave</span>
              </span>
            </button>
          </div>
        </header>

        <main className="relative z-10 mx-auto max-w-[1600px] px-4 pt-6 pb-8 sm:px-6 lg:px-8 lg:pt-8">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
            <div>
              <h1 className="display-type text-[27px] leading-tight font-extrabold sm:text-[30px]">
                {title}
              </h1>
              <p className="mt-1.5 text-sm muted">{description}</p>
            </div>
            {page === 'dashboard' && (
              <div className="control flex w-fit items-center gap-2 font-medium text-slate-700">
                <Icon name="calendar" size={17} />
                <time dateTime={offset(0)}>{greetingDate}</time>
              </div>
            )}
          </div>

          {page === 'dashboard' && (
            <div className="grid gap-5">
              <div className="grid gap-4 md:grid-cols-3 lg:gap-5">
                {admin ? (
                  <>
                    <Metric
                      icon="users"
                      tone="indigo"
                      title="Total Employees"
                      value={staff.length}
                      unit="Employees"
                      footer="Across all departments"
                    />
                    <Metric
                      icon="clock"
                      tone="amber"
                      title="Pending Leave Approvals"
                      value={pending.length}
                      unit={pending.length === 1 ? 'Request' : 'Requests'}
                      footer={<Badge status="Pending">Awaiting review</Badge>}
                    />
                    <Metric
                      icon="calendarCheck"
                      tone="green"
                      title="On Leave Today"
                      value={onLeave.size}
                      unit={onLeave.size === 1 ? 'Employee' : 'Employees'}
                      footer={<Badge status="On Leave" />}
                    />
                  </>
                ) : (
                  <>
                    <Metric
                      icon="calendar"
                      tone="indigo"
                      title="Annual Leave Balance"
                      value={balance}
                      unit="Days remaining"
                      footer="of 21 annual leave days"
                      ring={Math.round((balance / 21) * 100)}
                    />
                    <Metric
                      icon="clock"
                      tone="amber"
                      title="Pending Requests"
                      value={myPending}
                      unit={myPending === 1 ? 'Request' : 'Requests'}
                      footer={<Badge status="Pending">Awaiting approval</Badge>}
                    />
                    <Metric
                      icon="calendarCheck"
                      tone="green"
                      title="Approved Leaves"
                      value={taken}
                      unit={taken === 1 ? 'Day taken' : 'Days taken'}
                      footer={<Badge status="Approved" />}
                    />
                  </>
                )}
              </div>

              <section className="panel overflow-hidden">
                <div className="section-head">
                  <div>
                    <h2>AI Assistant Performance</h2>
                    <p>Live backend metrics · refreshes every 10 seconds</p>
                  </div>
                  <span className={`badge ${metricsError ? 'amber' : 'green'}`}>
                    {metricsError
                      ? 'Backend unavailable'
                      : backendMetrics
                        ? 'Live metrics'
                        : 'Loading metrics'}
                  </span>
                </div>
                {backendMetrics ? (
                  <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 lg:grid-cols-4">
                    {[
                      ['Chat requests', backendMetrics.chat_requests.toLocaleString()],
                      ['Cache hit rate', `${backendMetrics.cache_hit_rate_percent.toFixed(1)}%`],
                      ['Cache hits / misses', `${backendMetrics.cache_hits} / ${backendMetrics.cache_misses}`],
                      ['LLM requests', backendMetrics.llm_requests.toLocaleString()],
                      ['API cost', `$${backendMetrics.total_api_cost_usd.toFixed(6)}`],
                      ['Estimated savings', `$${backendMetrics.estimated_cost_saved_usd.toFixed(6)}`],
                      ['Avg. response', `${backendMetrics.average_response_time_ms.toFixed(0)} ms`],
                      ['Avg. retrieval', `${backendMetrics.average_retrieval_time_ms.toFixed(1)} ms`],
                    ].map(([label, value]) => (
                      <div key={label} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                        <p className="text-xs font-medium muted">{label}</p>
                        <p className="mt-2 break-words text-xl font-bold tabular-nums text-slate-900">
                          {value}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="px-5 pb-5 text-sm muted">
                    {metricsError
                      ? 'Could not load metrics. Make sure the FastAPI backend is running on port 8000.'
                      : 'Fetching performance metrics…'}
                  </p>
                )}
              </section>

              {admin ? (
                <>
                  <Queue pending={pending} decide={decide} />
                  <Directory onLeave={onLeave} />
                </>
              ) : (
                <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.86fr)_minmax(0,1fr)]">
                  <LeaveTable requests={mine} go={() => go('leaves')} />
                  <div className="grid gap-5 sm:grid-cols-2 md:grid-cols-1 min-[940px]:grid-cols-2 xl:grid-cols-1">
                    <Announcements />
                    <AssistantShortcut open={() => go('assistant')} />
                  </div>
                </div>
              )}
            </div>
          )}

          {page === 'leaves' && <LeaveTable requests={mine} go={() => go('leaves')} full />}
          {page === 'directory' && <Directory onLeave={onLeave} />}
          {page === 'documents' && admin && <PolicyDocuments />}
          {page === 'assistant' && (
            <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(300px,1fr)]">
              <Assistant messages={messages} ask={ask} />
              <CostBreakdownCard data={latestCost} />
            </div>
          )}
        </main>
      </div>

      {burst && (
        <span
          key={burst.id}
          aria-hidden="true"
          className="energy-action-sweep"
          style={{ top: burst.top, left: burst.left, width: burst.width, height: burst.height }}
        />
      )}

      <div
        role="status"
        className={
          notice
            ? 'panel fixed right-4 bottom-4 z-50 max-w-[calc(100%-32px)] px-4 py-3 font-medium text-indigo-900'
            : 'sr-only'
        }
      >
        {notice}
      </div>

      {requestOpen && (
        <RequestDialog
          employeeName={displayName}
          close={closeRequest}
          save={leave => {
            setRequests(prev => [leave, ...prev])
            setNotice('Leave request submitted for approval.')
            closeRequest()
          }}
        />
      )}
    </div>
  )
}