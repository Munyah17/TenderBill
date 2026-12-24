import { Landing } from '@/components/landing'
import { listPublicHeroBanners } from '@/lib/hero-banners-server'
import { landingStats } from '@/lib/server-tenders'

export const revalidate = 60

// The public homepage is always the landing page. Signed-in users get a
// dashboard shortcut in the header; the portal itself lives at /dashboard.
export default async function Home() {
  const [banners, stats] = await Promise.all([
    listPublicHeroBanners().catch(() => []),
    landingStats().catch(() => null),
  ])
  return <Landing banners={banners} stats={stats} />
}
