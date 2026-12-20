import { Landing } from '@/components/landing'
import { listPublicHeroBanners } from '@/lib/hero-banners-server'

export const revalidate = 60

// The public homepage is always the landing page. Signed-in users get a
// dashboard shortcut in the header; the portal itself lives at /dashboard.
export default async function Home() {
  const banners = await listPublicHeroBanners().catch(() => [])
  return <Landing banners={banners} />
}
