import { useEffect, useRef, useState, type FormEvent } from 'react'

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
  onGoHome: () => void
  onOpenDashboard: (role?: 'employee' | 'admin') => void
}

function LoginModal({
  close,
  onSuccess,
}: {
  close: () => void
  onSuccess: (role: 'employee' | 'admin') => void
}) {
  const modalRef = useRef<HTMLDialogElement>(null)
  const [selectedRole, setSelectedRole] = useState<'employee' | 'admin'>('employee')
  const [email, setEmail] = useState('alex.morgan@virtualhr.demo')

  useEffect(() => {
    modalRef.current?.showModal()
  }, [])

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    onSuccess(selectedRole)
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
      className="m-auto w-[calc(100%-32px)] max-w-[420px] overflow-visible rounded-2xl border border-emerald-200/80 bg-white/95 text-slate-900 shadow-2xl backdrop-blur-xl backdrop:bg-slate-950/40"
    >
      <form onSubmit={handleSubmit} className="p-6">
        <div className="mb-5 flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
              Workspace Sign In
            </span>
            <h2 id="login-modal-title" className="display-type mt-2.5 text-xl font-bold text-slate-900">
              Sign in to VirtualHR
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Choose a workspace role to launch your dashboard.
            </p>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Close login modal"
            className="inline-grid size-9 shrink-0 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50"
          >
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <path d="m6 6 12 12M18 6 6 18" />
            </svg>
          </button>
        </div>

        <div className="grid gap-4">
          <label className="grid gap-1.5 text-sm font-semibold text-slate-800">
            Work email
            <input
              type="email"
              required
              value={email}
              onChange={e => setEmail(e.target.value)}
              className="min-h-11 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-normal text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-400/30"
              placeholder="name@company.com"
            />
          </label>

          <fieldset className="grid gap-2">
            <legend className="text-sm font-semibold text-slate-800">Workspace role</legend>
            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  { id: 'employee', title: 'Employee', hint: 'Leaves & handbook' },
                  { id: 'admin', title: 'HR Admin', hint: 'Approvals & team' },
                ] as const
              ).map(option => {
                const active = selectedRole === option.id
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setSelectedRole(option.id)}
                    className={`rounded-xl border p-3 text-left transition ${
                      active
                        ? 'border-emerald-500 bg-emerald-50/80 ring-2 ring-emerald-400/30'
                        : 'border-slate-200 bg-white hover:border-emerald-200'
                    }`}
                  >
                    <p className="text-sm font-semibold text-slate-900">{option.title}</p>
                    <p className="mt-0.5 text-xs text-slate-600">{option.hint}</p>
                  </button>
                )
              })}
            </div>
          </fieldset>
        </div>

        <div className="mt-6 flex items-center justify-end gap-2.5">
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
            Continue to Dashboard
          </button>
        </div>
      </form>
    </dialog>
  )
}

export default function LandingPage({ onGoHome, onOpenDashboard }: LandingPageProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [isPlaying, setIsPlaying] = useState(true)
  const [isMuted, setIsMuted] = useState(true)
  const [isLoaded, setIsLoaded] = useState(false)
  const [hasError, setHasError] = useState(false)
  const [loginOpen, setLoginOpen] = useState(false)

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    video.defaultMuted = true
    video.muted = true
    if (video.readyState >= 2) {
      setIsLoaded(true)
    }
    video.play().catch(() => {})
  }, [])

  function togglePlayPause() {
    const video = videoRef.current
    if (!video || hasError) return
    if (video.paused) {
      video.play().catch(() => {})
    } else {
      video.pause()
    }
  }

  function toggleMute() {
    const video = videoRef.current
    if (!video || hasError) return
    const nextMuted = !isMuted
    video.muted = nextMuted
    setIsMuted(nextMuted)
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-gradient-to-b from-white via-emerald-50/75 to-[#39FF14]/25 text-slate-900">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 bg-[radial-gradient(ellipse_at_bottom,_rgba(57,255,20,0.24),_rgba(16,185,129,0.08)_52%,_transparent_78%)]"
      />

      <header className="sticky top-0 z-30 border-b border-emerald-100/90 bg-white/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => {
              onGoHome()
              window.scrollTo({ top: 0, behavior: 'smooth' })
            }}
            className="flex items-center gap-2.5 rounded-lg py-1 text-left transition hover:opacity-90"
            aria-label="VirtualHR Home"
          >
            <Brand />
          </button>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => setLoginOpen(true)}
              className="inline-flex min-h-10 items-center justify-center rounded-xl border border-emerald-200 bg-white/90 px-4 text-sm font-semibold text-slate-800 shadow-xs transition hover:border-emerald-300 hover:bg-emerald-50/70"
            >
              Login
            </button>
            <button
              type="button"
              onClick={() => onOpenDashboard()}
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
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-6xl px-4 pt-12 pb-20 sm:px-6 sm:pt-16 lg:px-8">
        <section className="mx-auto max-w-3xl text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200/90 bg-white/85 px-3.5 py-1 text-xs font-semibold tracking-wide text-emerald-800 shadow-xs backdrop-blur-md">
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

          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg">
            Streamline leave approvals, answer employee handbook questions in seconds, and keep your
            entire team aligned in one calm workspace.
          </p>

          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onOpenDashboard()}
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
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-emerald-200/90 bg-white/85 px-5 text-sm font-semibold text-slate-800 shadow-xs backdrop-blur-md transition hover:bg-white"
            >
              Sign in as Employee or Admin
            </button>
          </div>
        </section>

        <section aria-label="Product showcase video" className="mt-12 sm:mt-14">
          <div className="relative max-w-5xl mx-auto rounded-2xl overflow-hidden border border-emerald-200/80 shadow-2xl bg-white/70 backdrop-blur-xl">
            <div className="relative aspect-video w-full bg-gradient-to-br from-white via-emerald-50 to-[#39FF14]/20">
              {(!isLoaded || hasError) && (
                <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-gradient-to-br from-white via-emerald-50/90 to-[#39FF14]/25 p-6 text-center">
                  <div className="flex size-12 items-center justify-center rounded-2xl border border-emerald-200 bg-white/90 text-emerald-700 shadow-sm">
                    <svg
                      aria-hidden="true"
                      width="24"
                      height="24"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <polygon points="6 4 20 12 6 20 6 4" />
                    </svg>
                  </div>
                  <p className="display-type mt-4 text-lg font-bold text-slate-900">
                    {hasError ? 'VirtualHR Workspace Preview' : 'Loading VirtualHR Preview…'}
                  </p>
                  <p className="mt-1.5 max-w-md text-sm text-slate-600">
                    {hasError
                      ? 'The hero video could not be loaded right now. Jump straight into the interactive dashboard to explore VirtualHR.'
                      : 'Preparing high-definition workspace walkthrough.'}
                  </p>
                  {hasError && (
                    <button
                      type="button"
                      onClick={() => onOpenDashboard()}
                      className="mt-4 inline-flex min-h-10 items-center justify-center rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700"
                    >
                      Launch Dashboard
                    </button>
                  )}
                </div>
              )}

              <video
                ref={videoRef}
                src="/hero-video.mp4"
                autoPlay
                loop
                muted={isMuted}
                playsInline
                preload="auto"
                onLoadedData={() => setIsLoaded(true)}
                onCanPlay={() => setIsLoaded(true)}
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                onError={() => setHasError(true)}
                className={`block h-full w-full object-cover transition-opacity duration-500 ${
                  isLoaded && !hasError ? 'opacity-100' : 'opacity-0'
                }`}
              />

              {!hasError && (
                <div className="absolute right-3 bottom-3 z-20 flex items-center gap-1 rounded-full border border-emerald-200/80 bg-white/80 px-2 py-1 text-xs font-semibold text-slate-800 shadow-lg backdrop-blur-md">
                  <button
                    type="button"
                    onClick={togglePlayPause}
                    aria-label={isPlaying ? 'Pause preview video' : 'Play preview video'}
                    className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 transition hover:bg-emerald-100/80"
                  >
                    {isPlaying ? (
                      <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
                        <rect x="6" y="4" width="4" height="16" rx="1" />
                        <rect x="14" y="4" width="4" height="16" rx="1" />
                      </svg>
                    ) : (
                      <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
                        <polygon points="6 4 20 12 6 20 6 4" />
                      </svg>
                    )}
                    <span>{isPlaying ? 'Pause' : 'Play'}</span>
                  </button>

                  <span aria-hidden="true" className="h-3.5 w-px bg-emerald-200/90" />

                  <button
                    type="button"
                    onClick={toggleMute}
                    aria-label={isMuted ? 'Unmute preview video' : 'Mute preview video'}
                    className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 transition hover:bg-emerald-100/80"
                  >
                    {isMuted ? (
                      <svg
                        aria-hidden="true"
                        width="13"
                        height="13"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                        <line x1="22" y1="9" x2="16" y2="15" />
                        <line x1="16" y1="9" x2="22" y2="15" />
                      </svg>
                    ) : (
                      <svg
                        aria-hidden="true"
                        width="13"
                        height="13"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                        <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                        <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                      </svg>
                    )}
                    <span>{isMuted ? 'Unmute' : 'Mute'}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>

        <section aria-label="Core capabilities" className="mx-auto mt-14 grid max-w-5xl gap-4 sm:grid-cols-3">
          {[
            {
              title: 'Leave Tracking',
              detail: 'Submit time-off requests, monitor balances, and review pending approvals in real time.',
            },
            {
              title: 'AI Policy Assistant',
              detail: 'Ask questions directly against your uploaded HR handbook with cited policy sources.',
            },
            {
              title: 'Team Directory',
              detail: 'Search employees across departments and see who is active or on leave today.',
            },
          ].map(card => (
            <article
              key={card.title}
              className="rounded-2xl border border-emerald-200/75 bg-white/75 p-5 shadow-sm backdrop-blur-md"
            >
              <h2 className="display-type text-base font-bold text-slate-900">{card.title}</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{card.detail}</p>
            </article>
          ))}
        </section>
      </main>

      {loginOpen && (
        <LoginModal
          close={() => setLoginOpen(false)}
          onSuccess={selectedRole => {
            setLoginOpen(false)
            onOpenDashboard(selectedRole)
          }}
        />
      )}
    </div>
  )
}
