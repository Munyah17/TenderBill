export function safeNextPath(path: string | null): string {
  if (!path?.startsWith('/') || path.startsWith('//') || path.includes('\\') || /[\t\r\n]/.test(path)) {
    return '/dashboard'
  }
  const { pathname, search, hash } = new URL(path, 'https://localhost')
  return pathname.startsWith('//') ? '/dashboard' : `${pathname}${search}${hash}`
}
