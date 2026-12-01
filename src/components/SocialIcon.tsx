import type { SocialKey } from '../lib/social'

/** Simple glyphs for each network, drawn in the current text colour. */
export function SocialIcon({ name, size = 20 }: { name: SocialKey; size?: number }) {
  const common = { width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': true as const, focusable: false as const }
  switch (name) {
    case 'x':
      return (
        <svg {...common} fill="currentColor"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" /></svg>
      )
    case 'instagram':
      return (
        <svg {...common} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="3" width="18" height="18" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
        </svg>
      )
    case 'facebook':
      return (
        <svg {...common} fill="currentColor"><path d="M13.6 22v-8.2h2.8l.5-3.3h-3.3V8.4c0-1 .4-1.7 1.8-1.7H17V3.8c-.3 0-1.300-.2-2.500-.2-2.600 0-4.200 1.500-4.200 4.300v2.600H7.500v3.300h2.800V22z" /></svg>
      )
    case 'youtube':
      return (
        <svg {...common} fill="currentColor"><path fillRule="evenodd" d="M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.200 0-7.800.4A2.500 2.500 0 0 0 2.400 7.200C2 8.800 2 12 2 12s0 3.200.4 4.800a2.500 2.500 0 0 0 1.800 1.800C5.800 19 12 19 12 19s6.200 0 7.800-.4a2.500 2.500 0 0 0 1.800-1.800c.4-1.600.4-4.800.4-4.800s0-3.200-.4-4.800zM10 15V9l5.200 3z" /></svg>
      )
    case 'tiktok':
      return (
        <svg {...common} fill="currentColor"><path d="M16.600 5.800A4.300 4.300 0 0 1 15.500 3h-3.100v12.400a2.600 2.600 0 1 1-2.600-2.600c.3 0 .5 0 .8.1V9.700a5.700 5.700 0 1 0 4.900 5.700V9a7.300 7.300 0 0 0 4.300 1.400V7.300a4.300 4.300 0 0 1-3.200-1.500z" /></svg>
      )
    case 'snapchat':
      return (
        <svg {...common} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3.500c-2.700 0-4.300 1.900-4.300 4.500v2c-.5.200-1.200.100-1.700-.200.100.800.900 1.300 1.700 1.600-.300 1.300-1.200 2.300-2.700 2.800 1 .500 1.900.500 2.200.700.200.500.100 1.300 1 1.100 1-.200 1.700-.200 2.400.400.600.500 1 .700 1.400.700s.800-.200 1.400-.700c.700-.600 1.400-.600 2.400-.400.900.200.800-.600 1-1.100.300-.200 1.200-.200 2.200-.700-1.500-.500-2.400-1.500-2.700-2.800.800-.300 1.600-.800 1.700-1.600-.500.300-1.200.400-1.700.200V8c0-2.600-1.600-4.500-4.300-4.500z" />
        </svg>
      )
  }
}
