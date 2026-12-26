import 'server-only'

import { NextResponse } from 'next/server'
import { requireAuth, type SignedInAuth } from '@/lib/auth'

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

export function json<T>(data: T, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

export function api<T extends unknown[]>(handler: (...args: T) => Promise<Response>) {
  return async (...args: T) => {
    try {
      return await handler(...args)
    } catch (error) {
      if (error instanceof ApiError) return json({ error: error.message }, error.status)
      console.error('Workspace request failed')
      return json({ error: 'Could not complete this request' }, 500)
    }
  }
}

export function dbData<T>({ data, error }: { data: T; error: { code: string } | null }): T {
  if (!error) return data
  if (error.code === '42501') throw new ApiError(403, 'This operation is not allowed by the workspace access policy')
  if (error.code === '23505') throw new ApiError(409, 'This record already exists')
  if (error.code === '23503') throw new ApiError(400, 'A referenced record does not exist')
  console.error('Workspace database request failed:', error.code)
  throw new ApiError(502, 'Could not complete the database request')
}

export function found<T>(row: T, label = 'Record'): NonNullable<T> {
  if (row == null) throw new ApiError(404, `${label} not found`)
  return row
}

export async function bodyObject(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => null)
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ApiError(400, 'Expected a JSON object')
  return body as Record<string, unknown>
}

type Validator = (value: unknown, key: string) => unknown

export function fields<T extends Record<string, Validator>>(body: Record<string, unknown>, validators: T) {
  const result: Record<string, unknown> = {}
  for (const [name, validate] of Object.entries(validators)) {
    if (name in body) result[name] = validate(body[name], name)
  }
  return result as { [K in keyof T]?: ReturnType<T[K]> }
}

export function nonempty<T extends object>(update: T): T {
  if (!Object.keys(update).length) throw new ApiError(400, 'No supported fields were provided')
  return update
}

export function text(value: unknown, key: string): string {
  if (typeof value !== 'string' || value.includes('\0')) throw new ApiError(400, `${key} must be text`)
  return value.trim()
}

export function requiredText(value: unknown, key: string): string {
  const result = text(value, key)
  if (!result) throw new ApiError(400, `${key} is required`)
  return result
}

export function email(value: unknown, key: string): string {
  const result = requiredText(value, key).toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result) || result.length > 254) {
    throw new ApiError(400, 'Enter a valid email address')
  }
  return result
}

export function uuid(value: unknown, key: string): string {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)) {
    throw new ApiError(400, `${key} must be a UUID`)
  }
  return value.toLowerCase()
}

export function flag(value: unknown, key: string): boolean {
  if (typeof value !== 'boolean') throw new ApiError(400, `${key} must be true or false`)
  return value
}

export function int(value: unknown, key: string, bounds: { min?: number; max?: number } = {}): number {
  const num = typeof value === 'string' && value.trim() !== '' ? Number(value) : value
  if (typeof num !== 'number' || !Number.isInteger(num)) throw new ApiError(400, `${key} must be a whole number`)
  if (bounds.min !== undefined && num < bounds.min) throw new ApiError(400, `${key} must be at least ${bounds.min}`)
  if (bounds.max !== undefined && num > bounds.max) throw new ApiError(400, `${key} must be at most ${bounds.max}`)
  return num
}

export function oneOf<T extends string>(options: readonly T[]) {
  return (value: unknown, key: string): T => {
    if (!options.includes(value as T)) throw new ApiError(400, `Invalid ${key}`)
    return value as T
  }
}

export function nullable<T>(validate: (value: unknown, key: string) => T) {
  return (value: unknown, key: string) => value === null || value === '' ? null : validate(value, key)
}

export function date(value: unknown, key: string): string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) {
    throw new ApiError(400, `${key} must be a calendar date`)
  }
  const timestamp = new Date(`${value}T00:00:00Z`)
  if (Number.isNaN(timestamp.getTime()) || timestamp.toISOString().slice(0, 10) !== value) {
    throw new ApiError(400, `${key} must be a calendar date`)
  }
  return value
}

export function activeOrg(ctx: SignedInAuth): string {
  if (!ctx.activeOrgId) throw new ApiError(409, 'Select an organisation workspace first')
  return ctx.activeOrgId
}

export function scopeWorkspace<T extends { filter: (column: string, operator: string, value: unknown) => unknown }>(
  query: T, ctx: SignedInAuth,
): T {
  if (ctx.activeOrgId) {
    query.filter('org_id', 'eq', ctx.activeOrgId)
  } else {
    query.filter('org_id', 'is', null)
    query.filter('user_id', 'eq', ctx.user.id)
  }
  return query
}

export type UserClient = Extract<Awaited<ReturnType<typeof requireAuth>>, { ok: true }>['supabase']
export type IdContext = { params: Promise<{ id: string }> }
