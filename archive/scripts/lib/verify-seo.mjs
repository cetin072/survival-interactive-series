import {readFileSync} from 'node:fs'
import {join} from 'node:path'

const entities = {amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' '}
function decode(value) {
  return value.replace(/&(#x[0-9a-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi, (entity, code) => {
    if (!code.startsWith('#')) return entities[code.toLowerCase()]
    const cp = code[1].toLowerCase() === 'x' ? Number.parseInt(code.slice(2), 16) : Number(code.slice(1))
    return cp <= 0x10ffff ? String.fromCodePoint(cp) : entity
  })
}
const tags = (markup, name) => markup.match(new RegExp(`<${name}\\b(?:[^"'<>]|"[^"]*"|'[^']*')*>`, 'gi')) || []
function attributes(tag) {
  return Object.fromEntries([...tag.matchAll(/([^\s=<>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)]
    .map(([, key, double, single, bare]) => [key.toLowerCase(), decode(double ?? single ?? bare)]))
}
const length = value => [...(value || '').trim().replace(/\s+/g, ' ')].length

export function readSeo(html) {
  const head = html.match(/<head(?:\s[^>]*)?>([\s\S]*?)<\/head>/i)?.[1] || ''
  const meta = tags(head, 'meta').map(attributes)
  const values = name => meta.filter(tag => (tag.name || tag.property)?.toLowerCase() === name).map(tag => tag.content)
  const canonical = tags(head, 'link').map(attributes).filter(x => x.rel?.toLowerCase().split(/\s+/).includes('canonical')).map(x => x.href)
  const schemas = [...html.matchAll(/(<script\b[^>]*>)([\s\S]*?)<\/script>/gi)]
    .filter(([, tag]) => attributes(tag).type?.toLowerCase() === 'application/ld+json')
    .map(([, , body]) => JSON.parse(body))
  return {
    titles: [...head.matchAll(/<title>([\s\S]*?)<\/title>/gi)].map(([, title]) => decode(title)),
    descriptions: values('description'),
    canonical,
    images: values('og:image'),
    schemas,
    noindex: /\bnoindex\b/i.test(values('robots').join(',')),
    refresh: meta.some(tag => tag['http-equiv']?.toLowerCase() === 'refresh'),
  }
}
const isHttps = value => /^https:\/\//i.test(value || '') && URL.canParse(value) && new URL(value).protocol === 'https:'

export function verifySeo({directory, origin, paths, allowNoindex = false}) {
  const expected = new Set(paths.map(path => new URL(path, origin).href))
  const xml = readFileSync(join(directory, 'sitemap.xml'), 'utf8')
  const listed = [...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map(([, url]) => decode(url))
  const sitemap = new Set(listed)
  const errors = []
  if (!paths.length) errors.push('Expected at least one public path')
  if (!/<urlset\b/.test(xml) || listed.length !== sitemap.size) errors.push('Invalid or duplicate sitemap URLs')
  for (const url of sitemap) if (!expected.has(url)) errors.push('Unexpected sitemap URL ' + url)
  for (const path of paths) {
    try {
      const url = new URL(path, origin)
      if (!path.startsWith('/') || url.origin !== origin || url.pathname !== path) throw Error('Invalid public path')
      const html = readFileSync(join(directory, path, path.endsWith('/') ? 'index.html' : ''), 'utf8')
      const seo = readSeo(html)
      const check = (ok, message) => { if (!ok) errors.push(path + ' · ' + message) }
      check(seo.titles.length === 1 && length(seo.titles[0]) >= 2 && length(seo.titles[0]) <= 75, 'title length 2–75')
      check(seo.descriptions.length === 1 && length(seo.descriptions[0]) >= 20 && length(seo.descriptions[0]) <= 180, 'description length 20–180')
      check(seo.canonical.length === 1 && seo.canonical[0] === url.href, 'canonical must equal the public URL')
      check(seo.images.length === 1 && isHttps(seo.images[0]), 'og:image must be an absolute HTTPS URL')
      check(seo.schemas.length > 0 && seo.schemas.every(node => node && typeof node === 'object' && Object.keys(node).length > 0), 'JSON-LD is required')
      check(sitemap.has(url.href), 'missing from sitemap')
      check(!seo.refresh && (allowNoindex || !seo.noindex), 'public page must be indexable')
      check(!/(?:\/\/)[a-z0-9.-]*netlify\.app(?:[:\/?#"'<\s]|$)/i.test(decode(html)), 'Netlify link')
    } catch (error) {
      errors.push(path + ' · ' + error.message)
    }
  }
  if (errors.length) throw Error('SEO verification failed\n' + errors.join('\n'))
  console.log('PASS SEO · ' + paths.length + ' public pages')
}
