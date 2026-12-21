import type { Metadata } from 'next'
import { GlossaryExplorer } from '@/components/glossary-explorer'

export const metadata: Metadata = {
  title: 'Tender Glossary | Tenderpreneur',
  description: 'Plain-English explanations of Zimbabwe eGP, PRAZ and public procurement terms and abbreviations.',
}

export default function GlossaryPage() {
  return <GlossaryExplorer />
}
