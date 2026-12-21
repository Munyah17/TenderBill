'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { ExternalLink, FilePlus2, FolderOpen, Trash2 } from 'lucide-react'
import { useAuth } from '@/components/auth-provider'
import { ManagedRequests } from '@/components/managed-requests'
import { WorkspaceBids } from '@/components/workspace-bids'
import { WorkspaceNotice } from '@/components/workspace-ui'
import { loadBids, loadProfile, removeBid, saveBid, type CompanyProfile, type SavedBid } from '@/lib/client'
import { Card, Spinner } from '@/components/ui'
import { cn } from '@/lib/utils'

const STATUS_STYLES: Record<SavedBid['status'], string> = {
  preparing: 'bg-amber-50 text-amber-700',
  ready: 'bg-brand-100 text-brand-800',
  submitted: 'bg-blue-50 text-blue-700',
}

export default function BidsPage() {
  const { configured, auth, loading, can } = useAuth()
  if (!configured) return <LocalBids />
  if (loading) return <div className="p-6"><Spinner label="Loading workspace…" /></div>
  if (!auth.user || !can('bids.view')) {
    return <div className="p-6"><WorkspaceNotice title="Access restricted">You do not have permission to view bids in this workspace.</WorkspaceNotice></div>
  }
  return (
    <>
      <WorkspaceBids key={`${auth.user.id}:${auth.activeOrgId}`} />
      <div className="workspace-container -mt-1 pt-0 sm:pt-0 xl:pt-0">
        <ManagedRequests />
      </div>
    </>
  )
}

function LocalBids() {
  const [bids, setBids] = useState<SavedBid[]>([])
  const [profile, setProfile] = useState<CompanyProfile | null>(null)

  useEffect(() => {
    setBids(loadBids())
    setProfile(loadProfile())
  }, [])

  const setStatus = (bid: SavedBid, status: SavedBid['status']) => {
    saveBid({ ...bid, status })
    setBids(loadBids())
  }

  return (
    <div className="workspace-container space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">My Bids</h1>
        <p className="text-sm text-slate-500">Tender documents you are preparing</p>
      </div>

      {profile && !profile.name && (
        <Card className="p-4 border-amber-200 bg-amber-50 text-sm text-amber-800">
          Tip: open a tender and use <b>Prepare Bid Document</b> to save your company profile once — it will auto-fill every bid.
        </Card>
      )}

      {bids.length === 0 ? (
        <Card className="p-12 text-center">
          <FolderOpen className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="text-slate-500 text-sm">No bids yet. Browse tenders and click <b>Prepare Bid Document</b>.</p>
          <Link href="/tenders" className="inline-flex items-center gap-1.5 mt-4 px-4 py-2 rounded-lg bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700">
            <FilePlus2 className="w-4 h-4" /> Browse tenders
          </Link>
        </Card>
      ) : (
        <Card>
          <div className="divide-y divide-slate-100">
            {bids.map((b) => (
              <div key={b.tenderId} className="px-5 py-4 flex items-center gap-4 flex-wrap">
                <div className="min-w-0 flex-1">
                  <Link href={`/tenders/${b.tenderId}`} className="text-sm font-medium text-slate-800 hover:text-brand-700 line-clamp-2">{b.title}</Link>
                  <div className="text-xs text-slate-500 mt-0.5">{b.entity} · closes {b.closingDate}</div>
                </div>
                <select
                  value={b.status}
                  onChange={(e) => setStatus(b, e.target.value as SavedBid['status'])}
                  className={cn('text-xs font-semibold rounded-md px-2 py-1.5 border-0 cursor-pointer', STATUS_STYLES[b.status])}
                >
                  <option value="preparing">Preparing</option>
                  <option value="ready">Ready</option>
                  <option value="submitted">Submitted</option>
                </select>
                <Link href={`/prepare/${b.tenderId}`} className="p-2 rounded-md hover:bg-slate-100 text-slate-500" title="Open preparation">
                  <ExternalLink className="w-4 h-4" />
                </Link>
                <button onClick={() => { removeBid(b.tenderId); setBids(loadBids()) }}
                  className="p-2 rounded-md hover:bg-red-50 text-slate-400 hover:text-red-600" title="Remove">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  )
}
