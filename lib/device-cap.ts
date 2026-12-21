import 'server-only'

import { cookies } from 'next/headers'
import { createAdminClient } from '@/lib/supabase/admin'

export const DEVICE_COOKIE = 'tb_device'
export const MAX_DEVICES = 2
// Keep this in sync with the copy shown for ?error=device_limit on /login.
export const DEVICE_LIMIT_MESSAGE =
  `Device limit reached: your plan supports up to ${MAX_DEVICES} signed-in devices. ` +
  'Sign out on another device first, or upgrade your account for more seats.'

const DEVICE_KEY_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type DeviceCapResult = 'ok' | 'over-limit'

// Registers this sign-in's device and enforces the device cap: a brand-new
// device beyond MAX_DEVICES is rejected — the caller is told to block the
// login and the just-created session is revoked via the provided signOutLocal
// (GoTrue has no session-level revoke on this project version, so a 'local'
// sign-out is what drops the new session's refresh token and cookies).
// Fail-open: enforcement errors never block an otherwise valid sign-in.
export async function enforceDeviceCap(params: {
  userId: string
  request: Request
  signOutLocal: () => Promise<unknown>
}): Promise<DeviceCapResult> {
  const { userId, request, signOutLocal } = params
  const admin = createAdminClient()
  if (!admin) return 'ok'
  try {
    const cookieStore = await cookies()
    const existing = cookieStore.get(DEVICE_COOKIE)?.value
    const deviceKey = existing && DEVICE_KEY_RE.test(existing) ? existing : null

    const { data: rows } = await admin.from('user_devices').select('device_key').eq('user_id', userId)
    const registered = new Set((rows ?? []).map((r) => r.device_key))

    if (deviceKey && registered.has(deviceKey)) {
      await admin.from('user_devices')
        .update({ last_seen: new Date().toISOString() })
        .eq('user_id', userId)
        .eq('device_key', deviceKey)
      return 'ok'
    }

    if (registered.size >= MAX_DEVICES) {
      await signOutLocal()
      return 'over-limit'
    }

    const key = deviceKey ?? crypto.randomUUID()
    cookieStore.set(DEVICE_COOKIE, key, {
      httpOnly: true,
      sameSite: 'lax',
      secure: request.url.startsWith('https'),
      path: '/',
      maxAge: 60 * 60 * 24 * 365,
    })
    const agent = (request.headers.get('user-agent') ?? '').slice(0, 300)
    await admin.from('user_devices').upsert(
      { user_id: userId, device_key: key, user_agent: agent, last_seen: new Date().toISOString() },
      { onConflict: 'user_id,device_key' },
    )
    return 'ok'
  } catch {
    // enforcement failure must not block a valid login
    return 'ok'
  }
}

// Frees this browser's device slot so a deliberate sign-out lets the user log
// in elsewhere. Best-effort — a stale row only means the slot stays occupied.
export async function releaseDevice(userId: string) {
  const admin = createAdminClient()
  if (!admin) return
  try {
    const cookieStore = await cookies()
    const deviceKey = cookieStore.get(DEVICE_COOKIE)?.value
    if (!deviceKey) return
    await admin.from('user_devices').delete().eq('user_id', userId).eq('device_key', deviceKey)
    cookieStore.delete(DEVICE_COOKIE)
  } catch {
    // releasing a device slot must never break sign-out
  }
}
