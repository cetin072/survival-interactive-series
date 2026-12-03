import { mkdir, readFile, writeFile, access, copyFile } from 'node:fs/promises'
import { writeBagShell } from './build-bag-pwa.mjs'
import { loadKnowledge } from './lib/knowledge-content.mjs'
import { publicBriefs } from './lib/knowledge-public.mjs'
import { approvedBagArticles } from './lib/bag-item-publication.mjs'
import { esc } from './lib/bag-item-article.mjs'
import { CATALOG } from '../web/public/bag-lab/catalog.mjs'

const dist = new URL('../web/dist/', import.meta.url)
const config = JSON.parse(await readFile(new URL('../web/site-config.json', import.meta.url)))
const aliases = JSON.parse(await readFile(new URL('../web/public/barodaebi/search-aliases.json', import.meta.url)))
const { SITE_NAME, BASE_URL, DESCRIPTION, THEME, CATEGORIES, ADS_ENABLED } = config
const oldOrigin = 'https://survival-diary-archive.netlify.app'
const bagApp = '/bag-lab/alpha.html'
const inventory = '/knowledge/emergency-supplies-inventory/'
const organizationPath = '/knowledge/organizations/'
const bagPath = '/knowledge/bag/'
const bagIntro = '/bag/'
const data = await loadKnowledge()
const general = (await publicBriefs(data)).map(brief => ({
  ...brief, href: `/knowledge/${brief.slug}/`, title: brief.label || brief.title,
  category: brief.topic_id === 'household-emergency-preparedness' ||
    ['K-008', 'K-011', 'K-021', 'K-031', 'K-033', 'K-048'].includes(brief.id)
    ? 'life' : 'organizations',
}))
const items = (await approvedBagArticles()).map(item => ({ ...item, category: 'bag' }))
const all = [...general, ...items]
const life = general.filter(page => page.category === 'life')
const organizations = general.filter(page => page.category === 'organizations')
const dates = all.flatMap(page => [page.published_at, page.updated_at, page.publishedAt]).filter(Boolean).sort()
const edition = dates.at(-1)
const checkedMonth = Number(edition.slice(5, 7))
const read = path => readFile(new URL(path, dist), 'utf8')
const write = async (path, body) => {
  const url = new URL(path, dist)
  await mkdir(new URL('./', url), { recursive: true })
  await writeFile(url, body, 'utf8')
}
const titleLink = (href, label) => `<a href="${esc(href)}">${esc(label)}</a>`
const styles = Object.entries(THEME).map(([key, value]) => `--${key}:${value}`).join(';')
const palette = Object.entries(CATEGORIES).map(([key, color]) =>
  `[data-category="${key}"]{--cat-accent:${color.accent};--cat-accent-strong:${color.accent};--cat-tint:${color.tint};--cat-bg:var(--bg)}`).join('\n')
await write('barodaebi/theme.css', `:root{${styles};--cat-accent:var(--brand);--cat-accent-strong:var(--brand-strong);--cat-tint:var(--brand-tint);--cat-bg:var(--bg)}\n${palette}\n`)

const mainNav = `<header class="site-header"><div class="shell"><a class="wordmark" href="/">${SITE_NAME}</a>
<nav aria-label="주 메뉴">${titleLink('/knowledge/', '생존 지식')}${titleLink(bagPath, '물품 가이드')}${titleLink(bagIntro, '생존가방')}${titleLink(organizationPath, '단체·시설 운영')}</nav></div></header>`
const footer = `<footer class="site-footer"><div class="shell">
${titleLink('/about/', '소개')}${titleLink('/privacy/', '개인정보처리방침')}${titleLink('/contact/', '문의')}${titleLink('/updates/', '업데이트 기록')}</div></footer>`
const css = ['theme', 'site-template-v1', 'site'].map(name =>
  `<link rel="stylesheet" data-static-style href="/barodaebi/${name}.css">`).join('')
const metricScript = '<script type="module" src="/barodaebi/metrics.js"></script>'
const schema = value => `<script type="application/ld+json">${JSON.stringify(value).replaceAll('<', '\\u003c')}</script>`
function unlinkArchive(html) {
  return html.replace(/<a\b[^>]*\bhref="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g, (link, href, label) => {
    let url
    try { url = new URL(href.replaceAll('&amp;', '&'), BASE_URL) }
    catch { return link }
    if (url.origin !== BASE_URL && url.origin !== oldOrigin) return link
    const legacy = (url.pathname === '/' && url.searchParams.has('view')) ||
      /^\/archive-app(?:\.html)?\/?$/.test(url.pathname)
    if (!legacy) return link
    return label === '원문 출처 보기 ↗' ? '' : label
  })
}
function page({ path, title, description, body, category = 'life', structured = '', extra = '', index = true, klass = '' }) {
  const canonical = BASE_URL + path
  const fullTitle = title === SITE_NAME ? title : `${title} | ${SITE_NAME}`
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="${THEME['brand-strong']}">
<title>${esc(fullTitle)}</title><meta name="description" content="${esc(description)}">
<meta name="robots" content="${index ? 'index,follow' : 'noindex,follow'}"><link rel="canonical" href="${canonical}">
<meta property="og:site_name" content="${SITE_NAME}"><meta property="og:locale" content="ko_KR">
<meta property="og:title" content="${esc(fullTitle)}"><meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${canonical}"><meta property="og:type" content="${structured ? 'article' : 'website'}">${css}${structured}${extra}
</head><body data-category="${category}"><div id="static-site"><a class="skip" href="#main">본문 바로가기</a>${mainNav}
<main class="shell ${klass}" id="main">${unlinkArchive(body)}</main>${footer}</div></body></html>\n`
}

const searchBox = `<form class="site-search" action="/search/" role="search"><label for="site-query">사이트 검색</label>
<div><input id="site-query" name="q" type="search" placeholder="예: 우비, 비상용품 재고표" required><button class="btn primary">검색</button></div></form>`
const heading = (id, title, href, label) => `<div class="section-title"><h2 id="${id}">${title}</h2>${href ? titleLink(href, label) : ''}</div>`
const rowList = entries => `<ul class="articles">${entries.map(entry => `<li><a class="article-row" href="${esc(entry.href)}">
<span class="article-mark" aria-hidden="true">▤</span><span><strong>${esc(entry.title)}</strong>${entry.summary ? `<small>${esc(entry.summary)}</small>` : ''}</span><span aria-hidden="true">→</span></a></li>`).join('')}</ul>`
const cards = [
  [bagApp, '가방 준비하기', '필요한 물품의 수량과 점검일을 내 가방에 기록합니다.', 'bag'],
  [bagPath, '내 물품 점검하기', '물품별 선택 방법과 점검 항목을 확인합니다.', 'life'],
  [inventory + '#재고표', '비상용품 재고표 받기', '비상용품의 위치와 재고를 엑셀로 관리합니다.', 'organizations'],
]
const oldHome = await read('index.html')
const bundle = oldHome.match(/<script\b[^>]*src="([^"]+)"[^>]*><\/script>/)?.[1]
const oldStyle = oldHome.match(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"/)?.[1]
if (!bundle || !oldStyle) throw new Error('Missing archive app assets')
await write('archive-app.html', oldHome.replace('</head>', '<meta name="robots" content="noindex,follow"></head>'))
const archiveEntry = `<script defer src="/barodaebi/story-entry.js" data-script="${esc(bundle)}" data-style="${esc(oldStyle)}"></script>`
const buildRef = oldHome.match(/<meta name="archive-build-ref"[^>]+>/)?.[0] ?? ''
await write('index.html', page({ path: '/', title: SITE_NAME, description: DESCRIPTION, extra: archiveEntry + buildRef,
  body: `<div class="hero"><div><h1>${SITE_NAME}</h1><p>${DESCRIPTION}</p></div></div>
<p class="trust-strip">행정안전부·질병관리청 등 공식 자료 기준 · <time datetime="${edition}">${checkedMonth}월 갱신</time> · 가방 기록은 내 브라우저에만 저장</p>
<section class="section" aria-labelledby="tools">${heading('tools', '준비 도구')}<div class="cards">${cards.map(([href, title, why, category]) =>
    `<a class="tool-card" data-category="${category}" href="${esc(href)}"><div><h3>${title}</h3><p>${why}</p></div><span class="card-cta">열기 <span aria-hidden="true">↗</span></span></a>`).join('')}</div></section>
${searchBox}
<section class="section" data-category="life">${heading('life', '생활 대비', '/knowledge/#life', '생활 대비 글 전체')}${rowList(life.slice(0, 5))}</section>
<section class="section" data-category="bag">${heading('items', '물품 가이드', bagPath, '물품 가이드 전체')}${rowList(items.slice(0, 5))}</section>
<p class="minor-links">${titleLink(organizationPath, '단체·시설 운영 자료')}</p>` }))
await write('knowledge/index.html', page({ path: '/knowledge/', title: '생존 지식', description: '공식 자료를 바탕으로 정리한 생활 속 재난 대비 가이드입니다.',
  body: `<h1>생존 지식</h1>${searchBox}<nav class="topic-links" aria-label="주제 바로가기">${titleLink('#life', '생활 대비')}${titleLink(bagPath, '물품 가이드')}${titleLink(organizationPath, '단체·시설 운영')}</nav>
<section class="section">${heading('life', '생활 대비')}${rowList(life)}</section>
<section class="section" id="knowledge-bag-items">${heading('bag-items', '물품 가이드', bagPath, '물품 가이드 전체')}${rowList(items)}</section>` }))
await write('knowledge/organizations/index.html', page({ path: organizationPath, title: '단체·시설 운영', category: 'organizations',
  description: '소규모 조직과 시설이 비상운영을 준비할 때 참고할 자료 모음입니다.',
  body: `<h1>단체·시설 운영</h1><p class="lead">공동체와 조직의 비상운영 준비 자료를 한곳에 모았습니다.</p><div class="section">${rowList(organizations)}</div>` }))
await write('knowledge/bag/index.html', page({ path: bagPath, title: '물품 가이드', category: 'bag',
  description: '생존가방 물품의 선택·사용·점검 가이드입니다.',
  body: `<h1>물품 가이드</h1><p class="lead">왜 필요한지, 어떻게 고르고 점검하는지 물품별로 확인하세요.</p>${searchBox}<div class="section">${rowList(items)}</div>` }))

function articleSchemas(entry, datePublished, dateModified) {
  const canonical = BASE_URL + entry.href
  return schema({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
    { '@type': 'ListItem', position: 1, name: '생존 지식', item: BASE_URL + '/knowledge/' },
    { '@type': 'ListItem', position: 2, name: entry.title, item: canonical },
  ] }) + schema({
    '@context': 'https://schema.org', '@type': 'Article', headline: entry.originalTitle || entry.title,
    description: entry.meta_description || entry.summary, mainEntityOfPage: canonical, inLanguage: 'ko',
    ...(datePublished ? { datePublished } : {}), ...(dateModified ? { dateModified } : {}),
    author: { '@type': 'Organization', name: SITE_NAME },
  })
}
const crumb = (entry, target = '/knowledge/', label = '생존 지식') =>
  `<nav class="crumb" aria-label="이동 경로">${titleLink('/', '홈')} <span aria-hidden="true">›</span> ${titleLink(target, label)} <span aria-hidden="true">›</span> <span aria-current="page">${esc(entry.title)}</span></nav>`
const articleSummary = text => `<section class="summary" aria-label="핵심 요약"><p>${esc(text)}</p></section>`
const related = entries => entries.length ? `<section class="related"><h2>관련 글</h2>${rowList(entries.slice(0, 3))}</section>` : ''
function sectionFrom(html, title) {
  const escaped = title.replace(/[.*+?^\${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`<section><h2>${escaped}</h2>([\\s\\S]*?)</section>`)
  return html.match(re)
}
const date = value => typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) ? value : undefined
const metadataGaps = []

for (const brief of general) {
  const path = brief.href.slice(1) + 'index.html'
  const current = await read(path)
  let article = current.match(/<article class="knowledge-guide">([\s\S]*?)<\/article><\/div><\/main>/)?.[1]
  if (!article) throw new Error(`Missing generated general article ${brief.id}`)
  const originalTitle = data.briefs.find(item => item.id === brief.id).title
  const summary = brief.summary || brief.lead
  const workbook = brief.tools?.find(tool => tool.path?.endsWith('.xlsx'))?.path
  if (brief.id === 'K-002' && !workbook) throw new Error('K-002 workbook is required')
  const cta = brief.id === 'K-002' ? `<div class="actions" id="재고표">
<a class="btn primary" href="${esc(workbook)}" download data-metric="inventory-download">재고표 받기</a>
<a class="btn outline" href="${bagApp}">휴대폰으로 1개 기록</a></div>` : ''
  article = article.replace(/^<header[\s\S]+?<\/header>\s*<section class="knowledge-guide-summary"[\s\S]+?<\/section>/,
    `<h1>${esc(brief.title)}</h1>${originalTitle !== brief.title ? `<p class="lead">${esc(originalTitle)}</p>` : ''}${articleSummary(summary)}${cta}`)
  const choices = [...new Set([...(brief.related_brief_ids ?? []), ...general.filter(x => x.category === brief.category).map(x => x.id)])]
    .filter(id => id !== brief.id).map(id => general.find(x => x.id === id)).filter(Boolean)
  article = article.replace(/<section class="knowledge-guide-related"><h2>관련 글<\/h2>[\s\S]*?<\/section>/, '')
    .replace(/<section class="knowledge-guide-related" aria-label="창작 이야기로 이어보기">[\s\S]*?<\/section>/, '')
    .replace(/<footer class="knowledge-guide-footer"><p>([\s\S]*?)<\/p>[\s\S]*?<\/footer>/, '<p class="article-note">$1</p>')
  const datePublished = date(brief.published_at)
  const dateModified = date(brief.updated_at)
  if (!datePublished || !dateModified) metadataGaps.push([brief.id, !datePublished && 'datePublished', !dateModified && 'dateModified'].filter(Boolean))
  if (workbook && brief.id === 'K-002') {
    article = article.replace('href="' + esc(workbook) + '" download>', 'href="' + esc(workbook) + '" download data-metric="inventory-download">')
  }
  const legacyCss = '<link rel="stylesheet" href="/knowledge/knowledge.css">' + (brief.id === 'K-002' ? metricScript : '')
  await write(path, page({ path: brief.href, title: brief.title, description: brief.meta_description, category: brief.category, klass: 'article-shell',
    extra: legacyCss, structured: articleSchemas({ ...brief, originalTitle }, datePublished, dateModified),
    body: crumb(brief, brief.category === 'organizations' ? organizationPath : '/knowledge/', CATEGORIES[brief.category].name) +
      `<article class="reader">${article}${related(choices.map(({ href, title }) => ({ href, title })))}</article>` }))
}

for (const item of items) {
  const { article } = item
  const sections = ['지금 30초 점검', '이어서 읽기', '근거 자료'].map(title => sectionFrom(article.content, title))
  if (sections.some(section => !section)) throw new Error(`Missing approved bag sections for ${item.id}`)
  const [check, , sources] = sections
  const content = sections.reduce((html, match) => html.replace(match[0], ''), article.content)
    .replace(/^<p><strong>[^<]+<\/strong><\/p>/, '')
  const source = await readFile(item.source, 'utf8')
  const sourceChecked = source.match(/^(?:sourceReview|linkReview): .*?(\d{4})_(\d\d)_(\d\d)/m)
  const checked = sourceChecked ? sourceChecked.slice(1).join('-') : undefined
  // Approval dates come from the publication manifest. An editorial draft date
  // does not establish a later published revision.
  const published = date(item.publishedAt)
  metadataGaps.push([item.id, ...(published ? [] : ['datePublished']), 'dateModified'])
  const links = article.internal.map(link => ({ href: link.url, title: link.title }))
  await write(item.href.slice(1) + 'index.html', page({ path: item.href, title: item.title, description: item.summary,
    category: 'bag', klass: 'article-shell', structured: articleSchemas(item, published),
    body: `${crumb(item, bagPath, '물품 가이드')}<article class="reader"><h1>${esc(item.title)}</h1>${articleSummary(item.summary)}
<section class="bag-article-cta"><h2>이 물품을 직접 준비하고 관리하려면?</h2><div class="actions"><a class="btn primary" href="${bagApp}?catalog=${item.id}">내 가방에 기록하기</a></div></section>
<section class="checklist"><h2>지금 30초 점검</h2>${check[1]}</section>${content}
<section><h2>근거 자료</h2>${checked ? `<p>자료 확인일 <time datetime="${checked}">${checked}</time></p>` : ''}${sources[1]}</section>${related(links)}</article>` }))
}

const bagOriginal = await read('bag/index.html')
const bagBody = bagOriginal.match(/<main id="main">([\s\S]*?)<\/main>/)?.[1]
if (!bagBody) throw new Error('Missing bag landing sections')
const icons = bagOriginal.match(/<svg class="icon-sprite"[\s\S]*?<\/svg>/)?.[0] ?? ''
const landing = bagBody.replaceAll(oldOrigin, BASE_URL)
  .replace(/<p class="eyebrow">[^<]*<\/p>/, '')
  .replace('ONE BAG.<br>ONE HABIT.', '가방 하나,<br>점검하는 습관.')
await write('bag/index.html', page({ path: bagIntro, title: '나의 생존가방', category: 'bag',
  description: '필요한 물품을 골라 수량과 점검일을 내 브라우저에 기록하세요.', klass: 'bag-landing',
  extra: `<link rel="stylesheet" href="/bag/bag.css"><script type="module" src="/bag-lab/pwa.mjs"></script>
<meta property="og:image" content="${BASE_URL}/bag/share.png"><meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:image:alt" content="나의 생존가방">`,
  body: icons + landing }))
const bagAlpha = await read('bag-lab/alpha.html')
// Keep the styled online and offline BAG shell byte-identical.
for (const name of ['theme.css', 'app.css', 'metrics.js', 'ui.woff2']) {
  await copyFile(new URL('barodaebi/' + name, dist), new URL('bag-lab/barodaebi-' + name, dist))
}
await write('bag-lab/barodaebi-app.css', (await read('bag-lab/barodaebi-app.css')).replace('./ui.woff2', './barodaebi-ui.woff2'))
const bagShare = await read('bag-lab/pwa.mjs')
await write('bag-lab/pwa.mjs', bagShare.replaceAll(oldOrigin, BASE_URL).replace('나의 생존가방 | 생존일기', '나의 생존가방 | ' + SITE_NAME))
await write('bag-lab/alpha.html', bagAlpha.replace('</head>',
  '<link rel="stylesheet" href="/bag-lab/barodaebi-theme.css"><link rel="stylesheet" href="/bag-lab/barodaebi-app.css">' +
  '<script type="module" src="/bag-lab/barodaebi-metrics.js"></script></head>').replace('ONE BAG · ONE HABIT', '가방과 점검 습관'))
await writeBagShell(new URL('bag-lab/', dist), {
  extra: ['barodaebi-theme.css', 'barodaebi-app.css', 'barodaebi-metrics.js', 'barodaebi-ui.woff2'],
})
const pages = [
  ['/about/', '소개', '바로대비는 공식 자료를 바탕으로 생활 속 재난 대비 지식과 준비 도구를 정리합니다. 가방 기록과 비상용품 재고표로 준비 상황을 확인할 수 있습니다.'],
  ['/privacy/', '개인정보처리방침', '가방에 입력한 물품과 수량, 점검일은 사용한 브라우저에 저장됩니다. 이 버전은 광고를 송출하거나 광고용 쿠키를 사용하지 않습니다. 방문 통계를 사용할 때는 입력한 물품과 수량을 전송하지 않습니다.'],
  ['/contact/', '문의', '글의 오류나 접근 문제는 공개 이슈에서 알려 주세요. 연락처나 가방 기록 등 개인 정보는 공개 글에 남기지 마세요.'],
  ['/updates/', '업데이트 기록', '바로대비 1단계에서 생활 대비, 물품 가이드와 준비 도구를 한곳에 모았습니다.'],
]
for (const [path, title, description] of pages) {
  await write(path.slice(1) + 'index.html', page({ path, title, description, klass: 'article-shell',
    body: `<article class="reader"><h1>${title}</h1><p>${description}</p>${path === '/contact/' ? '<p><a href="https://github.com/cetin072/survival-interactive-series/issues">공개 이슈 보기</a></p>' : ''}</article>` }))
}
await write('404.html', page({ path: '/404.html', title: '페이지를 찾을 수 없습니다', description: '주소를 확인해 주세요.', index: false,
  body: `<h1>페이지를 찾을 수 없습니다</h1><p>주소를 확인하거나 지식 목록에서 필요한 글을 찾으세요.</p><p>${titleLink('/knowledge/', '생존 지식 보기')}</p>` }))
await write('search/index.html', page({ path: '/search/', title: '검색', description: '지식과 물품 가이드를 찾습니다.', index: false,
  extra: '<script type="module" src="/barodaebi/search.js"></script>',
  body: `<h1>검색</h1>${searchBox}<p id="search-status" aria-live="polite"></p><ul class="articles" id="search-results"></ul>
<noscript><p>검색에는 JavaScript가 필요합니다. ${titleLink('/knowledge/', '지식 목록')}에서도 글을 찾을 수 있습니다.</p></noscript>` }))

const names = Object.fromEntries(CATALOG.map(item => [item.id, item.name]))
for (const id of Object.keys(names)) if (!aliases[id]?.length) throw new Error(`Missing search aliases for ${id}`)
const searchIndex = [
  { href: bagIntro, title: '생존가방 준비하기', aliases: ['체크리스트', '생존가방 준비물', '생존가방 체크리스트'] },
  ...all.map(entry => ({
    href: entry.href, title: entry.title,
    summary: entry.summary,
    aliases: entry.id === 'K-002' ? ['엑셀', '비상용품 엑셀', '재고표', '양식'] :
      entry.id === 'K-003' ? ['가족 비상연락망', '비상연락망'] :
        names[entry.id] ? [names[entry.id], ...aliases[entry.id]] : [],
  })),
  ...CATALOG.filter(entry => !items.some(item => item.id === entry.id)).map(entry => ({
    href: bagApp + '?catalog=' + entry.id, title: entry.name, summary: '생존가방 물품', aliases: aliases[entry.id],
  })),
]
await write('barodaebi/search-index.json', JSON.stringify(searchIndex))
const oldSiteMap = await read('sitemap.xml')
const previousPaths = [...oldSiteMap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, href]) => new URL(href).pathname)
const paths = [...new Set([...previousPaths, organizationPath, ...pages.map(([path]) => path)])]
for (const path of paths) await access(new URL(path.slice(1) + 'index.html', dist))
await write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths.map(path => `  <url><loc>${BASE_URL + path}</loc></url>`).join('\n')}\n</urlset>\n`)
await write('robots.txt', `User-agent: *\nAllow: /\nDisallow: /operator\nDisallow: /bag-lab/\nDisallow: /search/\nSitemap: ${BASE_URL}/sitemap.xml\n`)
await write('llms.txt', `# ${SITE_NAME}\n\n> ${DESCRIPTION}\n\n## 공개 지식\n\n${all.map(entry => `- [${entry.title}](${BASE_URL + entry.href})`).join('\n')}\n`)
// The Cloudflare public site keeps operator features deferred. The existing
// archive app and the legacy Netlify operator flows remain available in code.
if (process.env.CF_PAGES === '1') {
  await write('operator-status/index.html', page({
    path: '/operator-status/', title: '운영자 화면 준비 중',
    description: '운영자 화면을 준비 중입니다.', index: false,
    body: '<h1>운영자 화면 준비 중</h1><p><a href="/">바로대비 홈으로</a></p>',
  }))
  await write('_redirects', '/operator /operator-status/ 200\n/operator/* /operator-status/ 200\n')
} else {
  await write('_redirects', '/operator / 200\n/operator/* / 200\n')
}
await write('_routes.json', JSON.stringify({ version: 1, include: ['/', '/api/metrics/*'], exclude: [] }))
await write('_headers', `/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: no-referrer
  Content-Security-Policy: default-src 'self'; script-src 'self' https://static.cloudflareinsights.com; connect-src 'self' https://cloudflareinsights.com https://jgsxpdflgkqroecfjzxq.supabase.co; style-src 'self' 'unsafe-inline'; img-src 'self' https: data:; frame-src https://www.youtube-nocookie.com; base-uri 'none'; frame-ancestors 'none'; form-action 'self'
/bag-lab/*
  X-Robots-Tag: noindex, nofollow, noarchive
/operator*
  X-Robots-Tag: noindex, nofollow, noarchive
/archive-app*
  X-Robots-Tag: noindex, nofollow, noarchive
`)
await write('barodaebi/ads-config.js', `export const ADS_ENABLED = ${ADS_ENABLED === true};\n`)
console.log(JSON.stringify({ publicPaths: paths.length, general: general.length, organizations: organizations.length, items: items.length, metadataGaps }))
