import type { ReactNode } from 'react'

export const FACILITIES: { key: string; label: string; icon: ReactNode }[] = [
  { key: 'food', label: 'Food and drink', icon: <path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 1.5-3 4-3 7h3v11" /> },
  { key: 'merch', label: 'Merchandise', icon: <path d="M8 3 3 6l2 4 2-1v12h10V9l2 1 2-4-5-3a4 4 0 0 1-8 0Z" /> },
  { key: 'parking', label: 'Parking', icon: <><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M10 16V8h3a2.5 2.5 0 0 1 0 5h-3" /></> },
  { key: 'accessible_entrance', label: 'Accessible entrances', icon: <><circle cx="12" cy="4.5" r="1.5" /><path d="M12 7v6h4l2 5M12 10h4M8.5 11.5a5 5 0 1 0 6.5 7" /></> },
  { key: 'accessible_toilets', label: 'Accessible toilets', icon: <><circle cx="9" cy="4.5" r="1.5" /><path d="M9 7v5h4l2 4M9 9.5h3M6 12a4 4 0 1 0 6 5M17 4v7M20 4v7M17 8h3" /></> },
  { key: 'atm', label: 'Cash machine', icon: <><rect x="3" y="6" width="18" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" /><path d="M6 9v.01M18 15v.01" /></> },
  { key: 'wifi', label: 'Internet', icon: <path d="M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 19.5v.01" /> },
]

export function FacilityIcon({ icon, className = 'h-6 w-6' }: { icon: ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {icon}
    </svg>
  )
}
