import { Card } from '@/components/ui'
import { cn } from '@/lib/utils'

export const WORKSPACE_INPUT = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-50 disabled:text-slate-600'
export const WORKSPACE_BUTTON = 'rounded-lg bg-brand-600 px-3 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50'
export const WORKSPACE_SECONDARY = 'rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50'
export const WORKSPACE_TABLE = 'w-full text-left text-sm [&_td]:px-4 [&_td]:py-3 [&_th]:px-4 [&_th]:py-3'

export function WorkspaceNotice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card className="space-y-2 p-6">
      <h1 className="text-lg font-semibold text-slate-900">{title}</h1>
      <div className="text-sm text-slate-600">{children}</div>
    </Card>
  )
}

export function WorkspaceError({ message }: { message: string }) {
  return message ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{message}</p> : null
}

export function WorkspaceTabs<T extends string>({ items, selected, onChange }: {
  items: { id: T; label: string }[]
  selected: T
  onChange: (tab: T) => void
}) {
  return (
    <nav aria-label="Workspace sections" className="flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1.5 w-fit">
      {items.map(({ id, label }) => (
        <button key={id} type="button" aria-current={selected === id ? 'true' : undefined} onClick={() => onChange(id)}
          className={cn('rounded-lg px-3 py-2 text-sm font-medium', selected === id ? 'bg-brand-600 text-white' : 'text-slate-600 hover:bg-slate-100')}>
          {label}
        </button>
      ))}
    </nav>
  )
}
