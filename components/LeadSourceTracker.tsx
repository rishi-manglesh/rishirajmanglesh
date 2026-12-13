'use client'

import { useEffect } from 'react'
import { trackFirstTouch } from '@/lib/lead-source'

/** Records where the visitor came from, for the book sample form (lib/lead-source.ts). Renders nothing. */
export default function LeadSourceTracker() {
  useEffect(() => {
    trackFirstTouch()
  }, [])
  return null
}
