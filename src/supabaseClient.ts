import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const supabase =
  supabaseUrl && supabaseAnonKey ? createClient(supabaseUrl, supabaseAnonKey) : null

export type WorkspaceRole = 'employee' | 'admin'
export type AuthProvider = 'email' | 'github'

export interface LoginRecord {
  id: string
  email: string
  role: WorkspaceRole
  provider: AuthProvider
  lastLoginAt: string
}

const HISTORY_KEY = 'virtualhr_login_history'
const PENDING_OAUTH_ROLE_KEY = 'virtualhr_pending_oauth_role'

export function getLoginHistory(): LoginRecord[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY)
    const parsed = raw ? (JSON.parse(raw) as LoginRecord[]) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function resolveRoleWithHistory(
  email: string,
  requestedRole: WorkspaceRole,
  provider: AuthProvider
): { record: LoginRecord; roleLocked: boolean } {
  const cleanEmail = email.trim().toLowerCase()
  const accountId = `${provider}:${cleanEmail}`
  const history = getLoginHistory()
  const existing = history.find(
    item => item.email === cleanEmail || item.id === accountId
  )

  const resolvedRole: WorkspaceRole = existing ? existing.role : requestedRole
  const roleLocked = Boolean(existing && existing.role !== requestedRole)

  const record: LoginRecord = {
    id: accountId,
    email: cleanEmail,
    role: resolvedRole,
    provider,
    lastLoginAt: new Date().toISOString(),
  }

  const updated = [
    record,
    ...history.filter(item => item.email !== cleanEmail && item.id !== accountId),
  ]
  localStorage.setItem(HISTORY_KEY, JSON.stringify(updated))

  return { record, roleLocked }
}

export function consumePendingOAuthRole(): WorkspaceRole {
  const pending = localStorage.getItem(PENDING_OAUTH_ROLE_KEY)
  localStorage.removeItem(PENDING_OAUTH_ROLE_KEY)
  return pending === 'admin' ? 'admin' : 'employee'
}

export async function signInWithEmail(email: string, password: string) {
  if (!supabase) {
    throw new Error('Supabase keys are missing in .env.local.')
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  })
  if (error) throw error
  return data
}

export async function signUpWithEmail(
  email: string,
  password: string,
  role: WorkspaceRole
) {
  if (!supabase) {
    throw new Error('Supabase keys are missing in .env.local.')
  }

  const { data, error } = await supabase.auth.signUp({
    email: email.trim().toLowerCase(),
    password,
    options: {
      data: { role },
    },
  })
  if (error) throw error
  return data
}

export async function signInWithGitHub(role: WorkspaceRole) {
  if (!supabase) {
    throw new Error('Supabase keys are missing in .env.local.')
  }

  localStorage.setItem(PENDING_OAUTH_ROLE_KEY, role)

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'github',
    options: {
      redirectTo: window.location.origin,
    },
  })
  if (error) throw error
  return data
}

export async function signOutUser() {
  if (supabase) {
    await supabase.auth.signOut()
  }
}