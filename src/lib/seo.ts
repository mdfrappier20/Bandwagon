import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { canonicalUrl, DEFAULT_IMAGE, isPrivatePath, pageMeta, SITE_NAME, type Meta } from './seoPages'

/** Updates the tab title, description, canonical link, robots rule and link-preview tags for the page shown. */
export function applyMeta(m: Meta) {
  const url = canonicalUrl(m.path)
  const image = m.image || DEFAULT_IMAGE
  document.title = m.title
  const ensure = (key: 'name' | 'property', name: string, content: string) => {
    let el = document.head.querySelector(`meta[${key}="${name}"]`) as HTMLMetaElement | null
    if (!el) {
      el = document.createElement('meta')
      el.setAttribute(key, name)
      document.head.appendChild(el)
    }
    el.setAttribute('content', content)
  }
  ensure('name', 'description', m.description)
  ensure('name', 'robots', m.noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large, max-snippet:-1')
  ensure('property', 'og:site_name', SITE_NAME)
  ensure('property', 'og:type', m.type ?? 'website')
  ensure('property', 'og:title', m.title)
  ensure('property', 'og:description', m.description)
  ensure('property', 'og:url', url)
  ensure('property', 'og:image', image)
  ensure('name', 'twitter:card', m.smallCard ? 'summary' : 'summary_large_image')
  ensure('name', 'twitter:title', m.title)
  ensure('name', 'twitter:description', m.description)
  ensure('name', 'twitter:image', image)
  let link = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null
  if (!link) {
    link = document.createElement('link')
    link.rel = 'canonical'
    document.head.appendChild(link)
  }
  link.href = url
  // Structured data added by the server belongs to the page that was loaded, not to later in-app pages.
  document.head.querySelectorAll('script[data-seo-ld]').forEach((s) => {
    if (s.getAttribute('data-seo-ld') !== m.path) s.remove()
  })
}

/** Pages whose details come from data (a club, a game) call this once the data is in. */
export function useSeo(m: Meta | null) {
  const key = m ? JSON.stringify(m) : ''
  useEffect(() => {
    if (m) applyMeta(m)
  }, [key])
}

const DYNAMIC = /^\/(club|fixture)\//

/** Sets metadata for every fixed page, and marks private areas as not to be indexed. */
export function RouteSeo() {
  const { pathname } = useLocation()
  useEffect(() => {
    if (DYNAMIC.test(pathname)) return // the club and game pages set their own
    const m = pageMeta(pathname)
    applyMeta({ ...m, noindex: m.noindex || isPrivatePath(pathname) })
  }, [pathname])
  return null
}
