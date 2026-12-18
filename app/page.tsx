import { Landing } from '@/components/landing'

// The public homepage is always the landing page. Signed-in users get a
// dashboard shortcut in the header; the portal itself lives at /dashboard.
export default function Home() {
  return <Landing />
}
