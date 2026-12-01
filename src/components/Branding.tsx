import { useEffect, useState } from 'react'
import { brandVars } from '../lib/brand'
import { publicImage } from '../lib/supabase'

export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <div className="flex items-center gap-2">
        <input type="color" aria-label={label} className="h-11 w-14 shrink-0 cursor-pointer rounded-lg border border-slate-300 bg-white p-1" value={value} onChange={(e) => onChange(e.target.value.toUpperCase())} />
        <input className="input font-mono" value={value} maxLength={7} onChange={(e) => onChange(e.target.value)} />
      </div>
    </label>
  )
}

export function ImagePicker({
  label,
  hint,
  currentPath,
  placeholderSrc,
  wide,
  file,
  onFile,
}: {
  label: string
  hint?: string
  currentPath?: string | null
  placeholderSrc?: string
  /** Show a 16:9 preview, for banners. */
  wide?: boolean
  file: File | null
  onFile: (f: File | null) => void
}) {
  const [preview, setPreview] = useState<string | null>(null)
  useEffect(() => {
    if (!file) return setPreview(null)
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])
  const shown = preview ?? publicImage(currentPath) ?? placeholderSrc ?? null
  return (
    <div>
      <span className="label">{label}</span>
      <div className="flex items-center gap-3">
        <div className={`flex shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-50 ${wide ? 'aspect-video w-32' : 'h-16 w-16'}`}>
          {shown ? <img src={shown} alt="" className={`h-full w-full ${wide ? 'object-cover' : 'object-contain'}`} /> : <span className="text-xs text-slate-400">None</span>}
        </div>
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="block w-full text-sm file:mr-3 file:min-h-[44px] file:rounded-xl file:border-0 file:bg-slate-100 file:px-4 file:font-semibold"
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null
            if (f && f.size > 2 * 1024 * 1024) {
              alert('Please choose an image under 2 MB.')
              return
            }
            onFile(f)
          }}
        />
      </div>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  )
}

/** Shows how club colours will brand buttons and headers. */
export function BrandPreview({ primary, secondary, name }: { primary: string; secondary: string; name: string }) {
  return (
    <div style={brandVars(primary, secondary)} className="overflow-hidden rounded-xl border border-slate-200">
      <div className="bg-brand px-4 py-3 font-extrabold text-onbrand">{name || 'Your club'}</div>
      <div className="flex gap-2 bg-white p-3">
        <span className="btn-primary min-h-[40px]">Buy tickets</span>
        <span className="btn-accent min-h-[40px]">Follow</span>
      </div>
    </div>
  )
}
