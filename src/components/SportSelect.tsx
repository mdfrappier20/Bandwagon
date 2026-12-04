import { useEffect, useState } from 'react'
import { knownSport, SPORTS } from '../lib/sports'

const OTHER = '__other'

/** Pick a sport from the list, or choose Other and type one. Values already saved that aren't listed show under Other. */
export default function SportSelect({ value, onChange, optional = false }: { value: string; onChange: (v: string) => void; optional?: boolean }) {
  const known = knownSport(value)
  const [other, setOther] = useState(!!value && !known)

  useEffect(() => {
    if (value && !knownSport(value)) setOther(true)
  }, [value])

  const shown = other ? OTHER : known ?? ''

  return (
    <div className="space-y-2">
      <select
        className="input"
        value={shown}
        onChange={(e) => {
          const v = e.target.value
          if (v === OTHER) {
            setOther(true)
            if (known) onChange('')
          } else {
            setOther(false)
            onChange(v)
          }
        }}
      >
        <option value="">{optional ? 'Not set' : 'Choose a sport…'}</option>
        {SPORTS.map((s) => <option key={s} value={s}>{s}</option>)}
        <option value={OTHER}>Other…</option>
      </select>
      {other && <input className="input" placeholder="Which sport?" aria-label="Other sport" maxLength={40} value={value} onChange={(e) => onChange(e.target.value)} onBlur={() => { const k = knownSport(value); if (k) { onChange(k); setOther(false) } else onChange(value.trim()) }} />}
    </div>
  )
}
