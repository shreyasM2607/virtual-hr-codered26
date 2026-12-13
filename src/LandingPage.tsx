import { useEffect, useRef, useState, type FormEvent } from 'react'

export type WorkspaceRole = 'employee' | 'admin'
export type LoginProvider = 'email' | 'linkedin' | 'github'

export interface ActiveUser {
  userId: string
  username: string
  email: string
  githubId?: string
  name: string
  role: WorkspaceRole
  provider: LoginProvider
  lastLoginAt: string
}

export type LoginHistoryEntry = ActiveUser

export interface UserWorkspaceData<TRequest = unknown, TMessage = unknown> {
  requests?: TRequest[]
  messages?: TMessage[]
  updatedAt: string
}

const HISTORY_STORAGE_KEY = 'virtualhr_login_history'
const ACTIVE_USER_STORAGE_KEY = 'virtualhr_active_user'
const USER_DATA_PREFIX = 'virtualhr_user_data:'

export function normalizeUsername(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 24)
}

export function getActiveUser(): ActiveUser | null {
  try {
    const raw = localStorage.getItem(ACTIVE_USER_STORAGE_KEY)
    return raw ? (JSON.parse(raw) as ActiveUser) : null
  } catch {
    return null
  }
}

export function clearActiveUser(): void {
  try {
    localStorage.removeItem(ACTIVE_USER_STORAGE_KEY)
  } catch {
    // ignore storage errors
  }
}

export function loadUserWorkspaceData<TRequest = unknown, TMessage = unknown>(
  username: string
): UserWorkspaceData<TRequest, TMessage> | null {
  try {
    const key = `${USER_DATA_PREFIX}${normalizeUsername(username)}`
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as UserWorkspaceData<TRequest, TMessage>) : null
  } catch {
    return null
  }
}

export function saveUserWorkspaceData<TRequest = unknown, TMessage = unknown>(
  username: string,
  data: { requests?: TRequest[]; messages?: TMessage[] }
): void {
  try {
    const cleanUsername = normalizeUsername(username)
    if (!cleanUsername) return
    const key = `${USER_DATA_PREFIX}${cleanUsername}`
    const existing = loadUserWorkspaceData<TRequest, TMessage>(cleanUsername)
    const payload: UserWorkspaceData<TRequest, TMessage> = {
      requests: data.requests ?? existing?.requests,
      messages: data.messages ?? existing?.messages,
      updatedAt: new Date().toISOString(),
    }
    localStorage.setItem(key, JSON.stringify(payload))
  } catch {
    // ignore storage quota errors
  }
}

function readLoginHistory(): Record<string, ActiveUser> {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_STORAGE_KEY) || '{}')
  } catch {
    return {}
  }
}

function buildUniqueUsername(
  preferred: string,
  userId: string,
  history: Record<string, ActiveUser>
): string {
  const base = normalizeUsername(preferred) || 'user'
  const takenByOther = (candidate: string) =>
    Object.values(history).some(
      acc => acc.userId !== userId && acc.username === candidate
    )

  if (!takenByOther(base)) return base

  let suffix = 2
  while (takenByOther(`${base}_${suffix}`)) {
    suffix += 1
  }
  return `${base}_${suffix}`
}

function saveLoginWithUniqueUsername(params: {
  userId: string
  preferredUsername: string
  email: string
  githubId?: string
  chosenRole: WorkspaceRole
  provider: LoginProvider
  displayName?: string
}): { entry: ActiveUser; lockedToExistingRole: boolean; usernameTakenError?: string } {
  const history = readLoginHistory()
  const previous = history[params.userId]

  const cleanedPreferred = normalizeUsername(params.preferredUsername)
  if (
    !previous &&
    cleanedPreferred &&
    Object.values(history).some(
      acc => acc.userId !== params.userId && acc.username === cleanedPreferred
    )
  ) {
    return {
      entry: previous as ActiveUser,
      lockedToExistingRole: false,
      usernameTakenError: `Username "@${cleanedPreferred}" is already claimed by another user. Choose a different username.`,
    }
  }

  const finalRole: WorkspaceRole = previous ? previous.role : params.chosenRole
  const lockedToExistingRole = Boolean(previous && previous.role !== params.chosenRole)

  const finalUsername = previous
    ? previous.username
    : buildUniqueUsername(
      cleanedPreferred || params.githubId || params.email.split('@')[0],
      params.userId,
      history
    )

  const entry: ActiveUser = {
    userId: params.userId,
    username: finalUsername,
    email: params.email.trim().toLowerCase(),
    githubId: params.githubId?.trim().toLowerCase() || previous?.githubId,
    name:
      params.displayName?.trim() ||
      previous?.name ||
      finalUsername.replace(/_/g, ' '),
    role: finalRole,
    provider: params.provider,
    lastLoginAt: new Date().toISOString(),
  }

  history[params.userId] = entry
  localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history))
  localStorage.setItem(ACTIVE_USER_STORAGE_KEY, JSON.stringify(entry))

  return { entry, lockedToExistingRole }
}

export function Brand() {
  return (
    <>
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#3730A3] text-white shadow-sm">
        <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none">
          <path d="M4 6h4l4 8 4-8h4l-7 13h-2L4 6Z" fill="currentColor" />
          <path d="M14 6h6l-2 4h-6l2-4Z" fill="#a9a4ff" />
        </svg>
      </span>
      <span className="display-type text-[20px] font-bold tracking-[-0.025em] text-[#1e1b4b]">
        Virtual<span className="text-[#4338a1]">HR</span>
      </span>
    </>
  )
}

type LandingPageProps = {
  activeUser?: ActiveUser | null
  onLogout?: () => void
  onGoHome?: () => void
  onOpenDashboard?: (user: ActiveUser) => void
  onLoginSuccess?: (user: ActiveUser) => void
  onEnterDashboard?: (user: ActiveUser) => void
}

function LoginModal({
  close,
  onSuccess,
}: {
  close: () => void
  onSuccess: (entry: ActiveUser) => void
}) {
  const modalRef = useRef<HTMLDialogElement>(null)
  const [selectedRole, setSelectedRole] = useState<WorkspaceRole>('employee')
  const [authMethod, setAuthMethod] = useState<'email' | 'github'>('email')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [githubHandle, setGithubHandle] = useState('')
  const [password, setPassword] = useState('')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [roleNotice, setRoleNotice] = useState<string | null>(null)

  const pastLogins = Object.values(readLoginHistory()).sort((a, b) =>
    b.lastLoginAt.localeCompare(a.lastLoginAt)
  )

  useEffect(() => {
    modalRef.current?.showModal()
  }, [])

  function completeLogin(params: {
    userId: string
    preferredUsername: string
    email: string
    githubId?: string
    provider: LoginProvider
    name?: string
  }) {
    setErrorMsg(null)
    const { entry, lockedToExistingRole, usernameTakenError } =
      saveLoginWithUniqueUsername({
        ...params,
        chosenRole: selectedRole,
      })

    if (usernameTakenError) {
      setErrorMsg(usernameTakenError)
      return
    }

    if (lockedToExistingRole) {
      const label = entry.role === 'admin' ? 'HR Admin' : 'Employee'
      setRoleNotice(
        `@${entry.username} is locked to ${label} from login history. Opening ${label} workspace...`
      )
      window.setTimeout(() => {
        onSuccess(entry)
      }, 900)
    } else {
      onSuccess(entry)
    }
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()

    if (authMethod === 'email') {
      const cleanEmail = email.trim().toLowerCase()
      if (!cleanEmail) return
      const derivedUser = username.trim() || cleanEmail.split('@')[0]
      completeLogin({
        userId: `email:${cleanEmail}`,
        preferredUsername: derivedUser,
        email: cleanEmail,
        provider: 'email',
      })
    } else {
      const cleanGh = githubHandle.trim().toLowerCase().replace(/^@+/, '')
      if (!cleanGh) return
      const derivedUser = username.trim() || cleanGh
      completeLogin({
        userId: `github:${cleanGh}`,
        preferredUsername: derivedUser,
        email: `${cleanGh}@users.noreply.github.com`,
        githubId: cleanGh,
        provider: 'github',
        name: cleanGh,
      })
    }
  }

  return (
    <dialog
      ref={modalRef}
      aria-labelledby="login-modal-title"
      onCancel={e => {
        e.preventDefault()
        close()
      }}
      onClick={e => {
        if (e.target === e.currentTarget) close()
      }}
      className="m-auto w-[calc(100%-32px)] max-w-[440px] overflow-visible rounded-2xl border border-emerald-200/80 bg-white/95 text-slate-900 shadow-2xl backdrop-blur-xl backdrop:bg-slate-950/40"
    >
      <form onSubmit={handleSubmit} className="p-6">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
              Unique Username Identity
            </span>
            <h2 id="login-modal-title" className="display-type mt-2 text-xl font-bold text-slate-900">
              Sign in to VirtualHR
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              Each Email or GitHub ID is linked to a unique @username where your data is stored.
            </p>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Close login modal"
            className="inline-grid size-9 shrink-0 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50"
          >
            <svg
              aria-hidden="true"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            >
              <path d="m6 6 12 12M18 6 6 18" />
            </svg>
          </button>
        </div>

        <div className="grid gap-3.5">
          {/* Role Selector */}
          <fieldset className="grid gap-1.5">
            <legend className="text-xs font-semibold text-slate-800">Workspace role</legend>
            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  { id: 'employee', title: 'Employee', hint: 'Claims & handbook' },
                  { id: 'admin', title: 'HR Admin', hint: 'Approvals & policies' },
                ] as const
              ).map(option => {
                const active = selectedRole === option.id
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setSelectedRole(option.id)}
                    className={`rounded-xl border p-2.5 text-left transition ${active
                        ? 'border-emerald-500 bg-emerald-50/80 ring-2 ring-emerald-400/30'
                        : 'border-slate-200 bg-white hover:border-emerald-200'
                      }`}
                  >
                    <p className="text-sm font-semibold text-slate-900">{option.title}</p>
                    <p className="mt-0.5 text-[11px] text-slate-600">{option.hint}</p>
                  </button>
                )
              })}
            </div>
          </fieldset>

          {/* Login Method Switcher: Email vs GitHub ID */}
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setAuthMethod('email')
                setErrorMsg(null)
              }}
              className={`rounded-lg py-1.5 text-xs font-semibold transition ${authMethod === 'email'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
                }`}
            >
              Email Login
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMethod('github')
                setErrorMsg(null)
              }}
              className={`rounded-lg py-1.5 text-xs font-semibold transition ${authMethod === 'github'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
                }`}
            >
              GitHub ID Login
            </button>
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
              {errorMsg}
            </div>
          )}

          {roleNotice && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
              {roleNotice}
            </div>
          )}

          {/* Unique Username Field */}
          <label className="grid gap-1 text-xs font-semibold text-slate-800">
            Unique Username (@handle)
            <div className="flex min-h-10 items-center rounded-xl border border-slate-200 bg-white px-3 focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-400/30">
              <span className="text-sm font-semibold text-slate-400">@</span>
              <input
                type="text"
                value={username}
                onChange={e => setUsername(e.target.value)}
                className="w-full bg-transparent pl-1 text-sm font-normal text-slate-900 outline-none"
                placeholder="e.g. shreyas_dev (auto-created if blank)"
              />
            </div>
          </label>

          {authMethod === 'email' ? (
            <>
              <label className="grid gap-1 text-xs font-semibold text-slate-800">
                Work email
                <input
                  type="email"
                  required
                  value={email}
                  onChange={e => {
                    setEmail(e.target.value)
                    if (!username) {
                      const prefix = e.target.value.split('@')[0]
                      if (prefix) setUsername(normalizeUsername(prefix))
                    }
                  }}
                  className="min-h-10 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-normal text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-400/30"
                  placeholder="name@company.com"
                />
              </label>

              <label className="grid gap-1 text-xs font-semibold text-slate-800">
                Password
                <input
                  type="password"
                  required
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  className="min-h-10 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-normal text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-400/30"
                  placeholder="Enter password"
                />
              </label>
            </>
          ) : (
            <label className="grid gap-1 text-xs font-semibold text-slate-800">
              GitHub Username / ID
              <input
                type="text"
                required
                value={githubHandle}
                onChange={e => {
                  setGithubHandle(e.target.value)
                  if (!username) {
                    setUsername(normalizeUsername(e.target.value))
                  }
                }}
                className="min-h-10 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-normal text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-400/30"
                placeholder="e.g. shreyasM2607"
              />
            </label>
          )}
        </div>

        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={close}
            className="min-h-10 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="min-h-10 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700"
          >
            {authMethod === 'github' ? 'Continue with GitHub ID' : 'Continue with Email'}
          </button>
        </div>

        {pastLogins.length > 0 && (
          <div className="mt-4 border-t border-slate-100 pt-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Stored User Profiles (Click to Resume Data)
            </p>
            <div className="mt-2 grid gap-1.5">
              {pastLogins.slice(0, 4).map(acc => (
                <button
                  key={acc.userId}
                  type="button"
                  onClick={() =>
                    completeLogin({
                      userId: acc.userId,
                      preferredUsername: acc.username,
                      email: acc.email,
                      githubId: acc.githubId,
                      provider: acc.provider,
                      name: acc.name,
                    })
                  }
                  className="flex items-center justify-between rounded-lg border border-slate-200/80 bg-slate-50 px-3 py-1.5 text-left text-xs transition hover:border-emerald-300 hover:bg-emerald-50"
                >
                  <div className="min-w-0">
                    <span className="font-bold text-emerald-800">@{acc.username}</span>
                    <span className="ml-1.5 truncate text-slate-500">
                      ({acc.githubId ? `github:${acc.githubId}` : acc.email})
                    </span>
                  </div>
                  <span
                    className={`ml-2 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${acc.role === 'admin'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-200 text-slate-700'
                      }`}
                  >
                    {acc.role === 'admin' ? 'HR Admin' : 'Employee'}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </form>
    </dialog>
  )
}

export default function LandingPage({
  activeUser,
  onLogout,
  onGoHome,
  onOpenDashboard,
  onLoginSuccess,
  onEnterDashboard,
}: LandingPageProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [hasError, setHasError] = useState(false)
  const [loginOpen, setLoginOpen] = useState(false)

  const demoUser: ActiveUser = {
    userId: 'email:alex.morgan@virtualhr.demo',
    username: 'alex_morgan',
    email: 'alex.morgan@virtualhr.demo',
    name: 'Alex Morgan',
    role: 'employee',
    provider: 'email',
    lastLoginAt: new Date().toISOString(),
  }

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    video.defaultMuted = true
    video.muted = true
    video.play().catch(() => { })
  }, [])

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-gradient-to-b from-white via-emerald-50/75 to-[#39FF14]/25 text-slate-900">
      <header className="fixed inset-x-0 top-0 z-20 border-b border-emerald-100/80 bg-white/75 backdrop-blur-xl">
        <div className="relative mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => {
              onGoHome?.()
              window.scrollTo({ top: 0, behavior: 'smooth' })
            }}
            className="flex items-center gap-2.5 rounded-lg py-1 text-left transition hover:opacity-90"
            aria-label="VirtualHR Home"
          >
            <Brand />
          </button>

          <div className="flex items-center gap-2.5 sm:gap-3">
            {activeUser ? (
              <>
                <button
                  type="button"
                  onClick={() => onOpenDashboard?.(activeUser)}
                  className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700"
                >
                  @{activeUser.username} · Dashboard
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearActiveUser()
                    onLogout?.()
                  }}
                  className="inline-flex min-h-10 items-center justify-center rounded-xl border border-slate-200 bg-white/90 px-3.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  Log Out
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setLoginOpen(true)}
                  className="inline-flex min-h-10 items-center justify-center rounded-xl border border-emerald-200 bg-white/90 px-4 text-sm font-semibold text-slate-800 shadow-xs transition hover:border-emerald-300 hover:bg-emerald-50/70"
                >
                  Login
                </button>
                <button
                  type="button"
                  onClick={() => onOpenDashboard?.(demoUser)}
                  className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700"
                >
                  Dashboard
                  <svg
                    aria-hidden="true"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M5 12h14m-6-6 6 6-6 6" />
                  </svg>
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        <section className="relative flex min-h-screen w-full flex-col items-center justify-center overflow-hidden px-4 pt-24 pb-16 sm:px-6 lg:px-8">
          {!hasError && (
            <video
              ref={videoRef}
              src="/hero-video.mp4"
              autoPlay
              loop
              muted
              playsInline
              preload="auto"
              aria-hidden="true"
              onError={() => setHasError(true)}
              className="pointer-events-none absolute inset-0 z-0 h-full w-full object-cover"
            />
          )}

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-10 bg-gradient-to-b from-white/85 via-white/70 to-emerald-50/90 backdrop-blur-[2px]"
          />

          <div className="relative z-20 mx-auto max-w-3xl text-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200/90 bg-white/90 px-3.5 py-1 text-xs font-semibold tracking-wide text-emerald-800 shadow-xs backdrop-blur-md">
              <span className="size-2 rounded-full bg-[#22c55e] shadow-[0_0_8px_#39FF14]" />
              AI-POWERED PEOPLE OPERATIONS
            </span>

            <h1 className="display-type mt-5 text-4xl font-extrabold tracking-tight text-slate-950 sm:text-5xl lg:text-[56px] lg:leading-[1.08]">
              Your intelligent{' '}
              <span className="bg-gradient-to-r from-emerald-700 via-emerald-600 to-[#16a34a] bg-clip-text text-transparent">
                Virtual HR
              </span>{' '}
              command center.
            </h1>

            <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-slate-700 sm:text-lg">
              Streamline reimbursement approvals, answer employee policy questions in seconds, and
              keep your entire team aligned in one calm workspace.
            </p>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => onOpenDashboard?.(activeUser ?? demoUser)}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white shadow-md shadow-emerald-600/20 transition hover:bg-emerald-700"
              >
                Open Dashboard
                <svg
                  aria-hidden="true"
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M5 12h14m-6-6 6 6-6 6" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => setLoginOpen(true)}
                className="inline-flex min-h-11 items-center justify-center rounded-xl border border-emerald-200/90 bg-white/90 px-5 text-sm font-semibold text-slate-800 shadow-xs backdrop-blur-md transition hover:bg-white"
              >
                Sign in with Email or GitHub ID
              </button>
            </div>
          </div>
        </section>

        <section
          aria-label="Core capabilities"
          className="relative z-20 border-t border-emerald-100/80 bg-gradient-to-b from-emerald-50/90 via-emerald-50/70 to-[#39FF14]/25 px-4 py-16 sm:px-6 lg:px-8"
        >
          <div className="mx-auto grid max-w-5xl gap-4 sm:grid-cols-3">
            {[
              {
                title: 'Reimbursement & Leave',
                detail: 'Submit claims and time-off requests, monitor limits, and review approvals in real time.',
              },
              {
                title: 'AI Policy Assistant',
                detail: 'Ask questions directly against your uploaded HR policy with cited sources and live cost KPIs.',
              },
              {
                title: 'Team Directory',
                detail: 'Search employees across departments and see who is active or on leave today.',
              },
            ].map(card => (
              <article
                key={card.title}
                className="rounded-2xl border border-emerald-200/75 bg-white/80 p-5 shadow-sm backdrop-blur-md"
              >
                <h2 className="display-type text-base font-bold text-slate-900">{card.title}</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{card.detail}</p>
              </article>
            ))}
          </div>
        </section>
      </main>

      {loginOpen && (
        <LoginModal
          close={() => setLoginOpen(false)}
          onSuccess={entry => {
            setLoginOpen(false)
            onLoginSuccess?.(entry)
            onEnterDashboard?.(entry)
            onOpenDashboard?.(entry)
          }}
        />
      )}
    </div>
  )
}