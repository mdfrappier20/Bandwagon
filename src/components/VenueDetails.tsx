import { FACILITIES, FacilityIcon } from '../lib/venue'
import { RichView, isBlankRich } from './RichText'

/** Everything the club has set up for a venue: address, map, directions, services and rules. */
export default function VenueDetails({ venue: v }: { venue: any }) {
  const offered = FACILITIES.filter((f) => (v.facilities ?? []).includes(f.key))
  return (
          <section className="card min-w-0 space-y-4">
            <div>
              <h2 className="text-xl font-extrabold">{v.name}</h2>
              {v.address && <p className="text-slate-600">{v.address}</p>}
            </div>
            {v.address && (
              <div className="space-y-2">
                <iframe
                  title={`Map of ${v.name}`}
                  className="h-64 w-full rounded-xl border-0 sm:h-80"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  src={`https://www.google.com/maps?q=${encodeURIComponent(`${v.name} ${v.address}`)}&output=embed`}
                />
                <a className="inline-block text-sm font-semibold text-brand underline" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${v.name} ${v.address}`)}`}>
                  Get directions
                </a>
              </div>
            )}
            {offered.length > 0 && (
              <div>
                <h3 className="mb-2 font-bold">Services offered</h3>
                <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {offered.map((f) => (
                    <li key={f.key} className="flex min-w-0 items-center gap-2.5 rounded-xl bg-slate-50 px-3 py-2.5 text-sm font-medium">
                      <FacilityIcon icon={f.icon} className="h-6 w-6 shrink-0 text-brand" />
                      <span className="min-w-0">{f.label}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {!isBlankRich(v.rules_html) && (
              <div>
                <h3 className="mb-1 font-bold">Venue rules</h3>
                <RichView html={v.rules_html} className="text-[15px] text-slate-700" />
              </div>
            )}
          </section>
  )
}
