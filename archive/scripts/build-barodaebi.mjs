import { execFileSync } from 'node:child_process'
import { buildItems, kstDay, roster } from './lib/item-worker.mjs'
import {itemArticles} from '../web/public/bag-lab/item-articles.mjs'
import { rm, readdir, mkdir, readFile, writeFile, access, copyFile } from 'node:fs/promises'
import { writeBagShell } from './build-bag-pwa.mjs'
import { loadKnowledge } from './lib/knowledge-content.mjs'
import { retired, gonePage } from '../web/lib/retired-knowledge.mjs'
import { isHouseholdBrief, publicBriefs } from './lib/knowledge-public.mjs'
import { approvedBagArticles } from './lib/bag-item-publication.mjs'
import { esc } from './lib/bag-item-article.mjs'
import { icon as bagIcon, hasIcon } from '../web/public/bag-lab/picker-icons.mjs'
import { CATALOG } from '../web/public/bag-lab/catalog.mjs'

import { writeIcons, writeShareImages } from '../web/lib/brand-images.mjs'
import { homeTopics } from '../content/barodaebi/home-topics.mjs'
import { guides } from '../content/barodaebi/household-guides.mjs'
import { pillarGuides } from '../content/barodaebi/pillar-guides.mjs'
import { guideVisuals } from './lib/guide-visuals.mjs'
import { illustrations } from '../content/barodaebi/illustrations.mjs'
import { captions } from '../content/barodaebi/list-captions.mjs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { readSeo, verifySeo } from './lib/verify-seo.mjs'

const updatesFile = 'archive/content/barodaebi/updates.json'
const updates = JSON.parse(await readFile(new URL('../../' + updatesFile, import.meta.url)))
const dist = new URL('../web/dist/', import.meta.url)
const config = JSON.parse(await readFile(new URL('../web/site-config.json', import.meta.url)))
const aliases = JSON.parse(await readFile(new URL('../web/public/barodaebi/search-aliases.json', import.meta.url)))
const { SITE_NAME, BASE_URL, DESCRIPTION, THEME, CATEGORIES, ADS_ENABLED } = config
const date = value => typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) ? value : undefined
const oldOrigin = 'https://survival-diary-archive.netlify.app'
const bagApp = '/bag-lab/alpha'
const bagPath = '/knowledge/bag/'
const bagIntro = '/bag/'
const contactCard = '/tools/family-contact-card/'
const data = await loadKnowledge()
const approved = await publicBriefs(data)
const pillars = pillarGuides.map(entry => ({
  ...entry, href: `/knowledge/${entry.slug}/`, title: entry.guide.title,
}))
const general = [...pillars, ...approved.filter(isHouseholdBrief).map(brief => ({
  ...brief, href: `/knowledge/${brief.slug}/`, title: brief.label || brief.title, category: 'life',
}))]
// Vite copies the old pre-rendered archive. Strip those pages from the actual
// deployment while retaining the reviewed manuscripts and historical snapshots.
const excluded = new Set([...Object.keys(retired), ...approved.filter(brief => !isHouseholdBrief(brief)).map(brief => brief.slug)])
const excludedPaths = new Set([...excluded].map(slug => `/knowledge/${slug}/`))
for (const path of excludedPaths) await rm(new URL('.' + path, dist), { recursive: true, force: true })
const queue = buildItems()
const items = [...(await approvedBagArticles()).map(item => ({ ...item, category: 'bag' })), ...queue.entries]
const all = [...general, ...items]
const visibleBagTerm = text => text.replace(/비상가방|(?<!생존)가방/g, '생존가방')
for (const entry of all) {
  const guide = entry.guide || guides[entry.id]
  if (guide) {
    entry.icon = guide.icon
    entry.ogImage = guide.ogImage
    entry.previousTitle = entry.title
    entry.title = guide.title
    entry.summary = guide.intro.join(' ')
    entry.meta_description = entry.summary
    entry.updated_at = guide.modified || entry.updated_at
    entry.source_checked_at = guide.sourceCheckedAt || entry.source_checked_at
  }
  entry.caption ??= captions[entry.id]
  entry.published_at = date(entry.published_at || entry.publishedAt)
  entry.updated_at = date(entry.updated_at) || entry.published_at
}
const publicArticles = all.filter(entry => !entry.waiting)
for (const item of items) {
  if (!item.guide && itemArticles[item.id]?.[1] !== item.title) throw new Error('Check bag reader title for '+item.id)
}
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

await write('barodaebi/theme.css', `:root{--cat-accent:var(--brand);--cat-accent-strong:var(--brand-strong);--cat-tint:var(--brand-tint);--cat-bg:var(--bg)}\n`)

if (queue.entries.length) {
  const map = {...itemArticles}
  for (const entry of queue.entries) map[entry.id] = [entry.href, entry.title]
  await write('bag-lab/item-articles.mjs', 'export const itemArticles = '+JSON.stringify(map,null,2)+';\n')
}
await writeIcons(dist)
// Preserve the existing PNG URLs for links that were shared before this change.
await writeShareImages(dist, all, CATEGORIES)
for (const entry of all) {
  const slug = entry.href.split('/').at(-2)
  if (!Object.hasOwn(illustrations, slug) || !illustrations[slug].trim()) {
    throw Error('글 그림과 설명을 등록하세요 · ' + entry.href + ' · node archive/web/lib/prepare-guide-image.mjs')
  }
  entry.imageAlt = illustrations[slug]
  entry.ogImage = `/barodaebi/illustrations/${slug}.webp`
  await write(entry.ogImage.slice(1), await readFile(new URL('../content' + entry.ogImage, import.meta.url)))
}
const iconNames = (await readdir(new URL('./lib/topic-icons/', import.meta.url)))
  .filter(file => file.endsWith('.svg')).map(file => file.slice(0, -4))
const icons = Object.fromEntries(await Promise.all(iconNames.map(async name => {
  const svg = await readFile(new URL(`./lib/topic-icons/${name}.svg`, import.meta.url), 'utf8')
  return [name, svg.slice(svg.indexOf('<svg')).replace('<svg', '<svg aria-hidden="true" focusable="false"').replace('class="lucide ', 'class="glyph ')]
})))
function articleIcon(name = 'file-text') {
  if (Object.hasOwn(icons, name)) return icons[name]
  if (hasIcon(name)) return bagIcon(name).replace('<svg ', '<svg class="glyph" ')
  console.warn('알 수 없는 목록 아이콘 · 기본 아이콘 사용', name)
  return icons['file-text']
}
const siteIcons = '<link rel="icon" type="image/x-icon" sizes="16x16 32x32 48x48" href="/favicon.ico"><link rel="icon" type="image/svg+xml" sizes="any" href="/favicon.svg"><link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png"><link rel="icon" type="image/png" sizes="192x192" href="/barodaebi/shortcut-192.png">'
function shareMeta(path, alt) {
  const height = path.startsWith('/barodaebi/illustrations/') ? 675 : 630
  const url = new URL(path, BASE_URL)
  if (url.origin !== BASE_URL) throw new Error('Share image must use the site origin')
  return `<meta property="og:image" content="${esc(url.href)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="${height}"><meta property="og:image:alt" content="${esc(alt)}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${esc(url.href)}"><meta name="twitter:image:alt" content="${esc(alt)}">`
}
const imagesByPath = new Map(all.map(entry => [entry.href, {
  path: entry.ogImage || `/barodaebi/share/${entry.id}.png`, alt: entry.imageAlt || entry.title,
}]))
const publisher = {
  '@type': 'Organization', '@id': BASE_URL + '/#organization', name: SITE_NAME, url: BASE_URL + '/',
  logo: { '@type': 'ImageObject', url: BASE_URL + '/barodaebi/brand/mark-site.svg' },
}
const appMeta = shareMeta('/bag/share.png', '내 생존가방 · 챙긴 물품, 점검일까지 기록')
const navSections = [
  ['/knowledge/', CATEGORIES.life.name], [bagPath, CATEGORIES.bag.name], [bagApp, '내 생존가방'],
]
function mainNav(path) {
  const current = path.startsWith(bagPath) ? bagPath : navSections.find(([href]) => path.startsWith(href))?.[0]
  const link = ([href, label]) => {
    const state = current === href ? ` aria-current="${path === href ? 'page' : 'location'}"` : ''
    return `<a href="${href}"${state}>${label}</a>`
  }
  return `<header class="site-header"><div class="shell"><a class="wordmark" href="/" aria-label="${SITE_NAME} 홈"><img width="32" height="32" src="/barodaebi/brand/mark-site.svg" alt="">${SITE_NAME}</a>
<nav aria-label="주 메뉴">
${navSections.map(link).join('')}</nav></div></header>`
}
const footer = `<footer class="site-footer"><div class="shell">
${titleLink(bagIntro, '생존가방 안내')}${titleLink(contactCard, '가족 비상연락 카드')}${titleLink('/about/', '소개')}${titleLink('/privacy/', '개인정보처리방침')}${titleLink('/contact/', '문의')}${titleLink('/updates/', '업데이트 기록')}</div></footer>`
const css = '<link rel="preload" as="font" type="font/woff2" crossorigin href="/barodaebi/fonts/ui-text-v1.woff2">' + ['typography', 'theme', 'site-template-v1', 'site'].map(name =>
  `<link rel="stylesheet" data-static-style href="/barodaebi/${name}.css">`).join('')
const schema = value => `<script type="application/ld+json">${JSON.stringify(value).replaceAll('<', '\\u003c')}</script>`
const asSchema = node => schema({ '@context': 'https://schema.org', ...node })
const webPage = (path, name, description) => asSchema({ '@type': 'WebPage', url: BASE_URL + path, name, description, inLanguage: 'ko' })
const collectionSchema = (path, name, description, entries) => asSchema({
  '@type': 'CollectionPage', url: BASE_URL + path, name, description, inLanguage: 'ko',
  mainEntity: {
    '@type': 'ItemList',
    itemListElement: entries.map((entry, index) => ({
      '@type': 'ListItem', position: index + 1, name: entry.title, url: BASE_URL + entry.href,
    })),
  },
})
const webAppSchema = (path, name, description) => asSchema({
  '@type': 'WebApplication', name, url: BASE_URL + path, description, inLanguage: 'ko',
  applicationCategory: 'UtilitiesApplication', operatingSystem: 'Any', isAccessibleForFree: true,
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'KRW' }, publisher,
})
const stripTags = html => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
function faqSchema(html) {
  const items = [...html.matchAll(/<details>\s*<summary>([\s\S]*?)<\/summary>\s*<p>([\s\S]*?)<\/p>\s*<\/details>/g)]
    .map(([, q, a]) => ({
      '@type': 'Question', name: stripTags(q),
      acceptedAnswer: { '@type': 'Answer', text: stripTags(a) },
    }))
  return items.length ? asSchema({ '@type': 'FAQPage', mainEntity: items }) : ''
}
const seoTitles = {
  '/knowledge/apartment-power-outage-scope-check/': '아파트 정전 대처 방법: 우리 집만 불이 꺼졌는지 확인 순서',
  '/knowledge/evacuation-decision-planning/': '재난 대피 계획 세우기: 가족 대피 장소와 이동 경로 정하기',
  '/knowledge/emergency-supplies-inventory/': '비상용품 목록 작성법: 집·생존가방 재고와 점검일 기록',
  '/knowledge/family-emergency-contact-plan/': '가족 비상연락망 만들기: 연락 두절 시 만날 곳 정하기',
  '/knowledge/bag/waterproof-document-pouch/': '생존가방 방수 서류 파우치: 비상 서류 젖지 않게 보관법',
  '/knowledge/bag/identity-card-copy/': '비상용 신분증 사본 준비: 분실 대비 보관과 활용 방법',
  '/knowledge/bag/family-emergency-contact-note/': '종이 비상연락처 작성법: 휴대폰 꺼졌을 때 적을 항목',
  '/knowledge/bag/small-denomination-cash/': '생존가방 비상 현금 준비: 소액권 구성과 보관 방법',
  '/knowledge/bag/important-document-copies/': '생존가방 필수 서류 사본 목록: 대피 시 챙길 중요 서류',
  '/knowledge/bag/spare-keys/': '비상용 여분 열쇠 보관법: 집·차 열쇠 위치와 점검 방법',
  '/knowledge/bag/raincoat/': '생존가방 우비 고르기: 배낭 위에도 입는 크기와 보관법',
  '/knowledge/bag/flashlight/': '정전 대비 손전등 추천 기준: 밝기·건전지 선택과 보관 위치',
  '/knowledge/bag/bottled-water/': '생존가방 비상 생수 준비: 보관 장소와 유통기한 교체 주기',
  '/knowledge/bag/portable-radio-check/': '비상용 휴대용 라디오 점검법: 집에서 수신·건전지 시험하기',
  '/knowledge/bag/power-bank-safety-check/': '생존가방 보조배터리 점검법: 충전량 확인과 안전한 보관 위치',
}
const articleHeadTitle = entry => {
  const custom = entry.seoTitle || seoTitles[entry.href]
  return custom ? `${custom} | ${SITE_NAME}` : undefined
}
const robots = index => (index ? 'index,follow' : 'noindex,follow') + ',max-image-preview:large'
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
function page({ path, title, headTitle, description, body, category = 'life', structured = '', extra = '', index = true, klass = '' }) {
  const canonical = BASE_URL + path
  const image = imagesByPath.get(path)
  const fullTitle = headTitle || (title === SITE_NAME ? title : `${title} | ${SITE_NAME}`)
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="${THEME['brand-strong']}">
<title>${esc(fullTitle)}</title><meta name="description" content="${esc(description)}">
<meta name="robots" content="${robots(index)}"><link rel="canonical" href="${canonical}">
${siteIcons}${path === bagIntro ? appMeta : shareMeta(image?.path || '/barodaebi/share/site.png', image?.alt || '바로대비 · 바로 쓰는 재난 대비')}
<meta property="og:site_name" content="${SITE_NAME}"><meta property="og:locale" content="ko_KR">
<meta property="og:title" content="${esc(fullTitle)}"><meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${canonical}"><meta property="og:type" content="${imagesByPath.has(path) ? 'article' : 'website'}">${css}<script defer src="/barodaebi/bag-links.js"></script>${structured || webPage(path, title, description)}${extra}
</head><body data-category="${category}"><div id="static-site"><a class="skip" href="#main">본문 바로가기</a>${mainNav(path)}
<main class="shell ${klass}" id="main">${unlinkArchive(body)}</main>${footer}</div></body></html>\n`
}

const searchBox = `<form class="site-search" action="/search/" role="search"><label for="site-query">사이트 검색</label>
<div class="search-controls"><span class="money-shell"><input id="site-query" name="q" type="search" placeholder="예: 정전, 우비, 비상용품 점검" required></span><button class="btn primary">검색</button></div></form>`
const heading = (id, title, href, label) => `<div class="section-title"><h2 id="${id}">${title}</h2>${href ? titleLink(href, label) : ''}</div>`
const row = entry => `<li><a class="article-row" href="${esc(entry.href)}">${articleIcon(entry.icon)}<span><strong>${esc(entry.title)}</strong><small>${esc(entry.caption || '')}</small></span><span aria-hidden="true">›</span></a></li>`
const rowList = entries => `<ul class="articles">${entries.map(row).join('')}</ul>`
const chips = homeTopics.flatMap(topic => {
  const entry = all.find(article => topic.article ? article.id === topic.article : article.category === topic.category)
  return entry ? [titleLink(topic.href || entry.href, topic.label)] : []
}).join('')
const oldHome = await read('index.html')
const bundle = oldHome.match(/<script\b[^>]*src="([^"]+)"[^>]*><\/script>/)?.[1]
const oldStyle = oldHome.match(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"]+)"/)?.[1]
if (!bundle || !oldStyle) throw new Error('Missing archive app assets')
await write('archive-app.html', oldHome.replace('</head>', '<link rel="stylesheet" href="/barodaebi/typography.css"><meta name="robots" content="noindex,follow"></head>'))
const archiveEntry = `<script defer src="/barodaebi/story-entry.js" data-script="${esc(bundle)}" data-style="${esc(oldStyle)}"></script>`
const buildRef = oldHome.match(/<meta name="archive-build-ref"[^>]+>/)?.[0] ?? ''
const naverVerification = '<meta name="naver-site-verification" content="a6584bce6636ebb25b6eb2f8e488fa0136bfbded" />'
const verification = [['msvalidate.01', config.BING_SITE_VERIFICATION], ['google-site-verification', config.GOOGLE_SITE_VERIFICATION]]
  .filter(([, token]) => token)
  .map(([name, token]) => `<meta name="${name}" content="${esc(token)}">`).join('')
const website = { '@type': 'WebSite', '@id': BASE_URL + '/#website', name: SITE_NAME, url: BASE_URL + '/',
  inLanguage: 'ko', publisher: { '@id': publisher['@id'] } }
const feedLink = '<link rel="alternate" type="application/rss+xml" title="바로대비 RSS" href="/rss.xml">'
await write('index.html', page({ path: '/', title: SITE_NAME,
  headTitle: `${SITE_NAME} | 생존가방 준비물 체크리스트 · 정전·재난 대처 가이드`,
  description: DESCRIPTION, klass: 'home-main',
  structured: schema({ '@context': 'https://schema.org', '@graph': [website, publisher] }),
  extra: naverVerification + verification + feedLink + archiveEntry + buildRef + '<script type="module" defer src="/barodaebi/home-bag.mjs"></script>',
  body: `<div class="home-heading"><h1>재난, 무엇부터 준비할까요?</h1></div>
${searchBox}<nav class="situation-chips" aria-label="상황 바로가기">${chips}</nav>
<p class="trust-strip">공식 자료 기준 · <time datetime="${edition}">${checkedMonth}월 갱신</time> · 생존가방 기록은 내 휴대폰·PC 브라우저에만 저장돼요.</p>
<section class="home-bag" aria-labelledby="bag-card-title"><img src="/barodaebi/brand/mark-app.svg" width="64" height="64" alt="">
<div><h2 id="bag-card-title">내 생존가방</h2><p id="bag-summary">생존가방을 이미 쌌다면 기록만 해두세요. 점검할 때가 되면 맨 위에 보여드려요.</p></div>
<div class="home-bag-actions"><a class="btn primary" href="${bagApp}">내 생존가방 열기</a>
<a class="home-bag-guide" href="${bagIntro}">어떻게 쓰는지 먼저 보기</a></div></section>
<section class="section home-life">${heading('life', '재난 대처', '/knowledge/#life', '재난 대처 전체 보기')}${rowList(general)}</section>
<section class="section home-items">${heading('items', '비상 준비물', bagPath, '비상 준비물 전체 보기')}${rowList(items.slice(0, 6))}</section>` }))
const knowledgeDesc = '정전, 대피, 가족 연락 등 상황별 재난 대처 방법을 공식 자료를 바탕으로 정리했어요.'
await write('knowledge/index.html', page({ path: '/knowledge/', title: '재난 대처',
  headTitle: `재난 대처 방법 · 정전·대피·비상용품 가이드 | ${SITE_NAME}`,
  description: knowledgeDesc,
  structured: collectionSchema('/knowledge/', '재난 대처', knowledgeDesc, publicArticles),
  body: `<h1>재난 대처</h1>${searchBox}<nav class="topic-links" aria-label="주제 바로가기">${titleLink('#life', '재난 대처')}${titleLink(bagPath, '비상 준비물')}</nav>
<section class="section">${heading('life', '재난 대처')}${rowList(general)}</section>
<section class="section" id="knowledge-bag-items">${heading('bag-items', '비상 준비물', bagPath, '비상 준비물 전체')}${rowList(items)}</section>` }))
const bagListDesc = '생수, 손전등, 서류, 비상 현금 등 비상 준비물을 고르고 보관하고 점검하는 방법을 알아봐요.'
await write('knowledge/bag/index.html', page({ path: bagPath, title: '비상 준비물',
  headTitle: `생존가방 비상 준비물 체크리스트 · 보관·점검 | ${SITE_NAME}`,
  category: 'bag',
  description: bagListDesc,
  structured: collectionSchema(bagPath, '비상 준비물', bagListDesc, publicArticles.filter(entry => entry.category === 'bag')),
  body: `<h1>비상 준비물</h1>${searchBox}<div class="section">${rowList(items)}</div>` }))

const breadcrumbTrail = entry => [
  ['/', '홈'],
  navSections[entry.category === 'bag' ? 1 : 0],
]
function articleSchemas(entry) {
  const canonical = BASE_URL + entry.href
  return schema({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
    ...breadcrumbTrail(entry).map(([href, name], index) =>
      ({ '@type': 'ListItem', position: index + 1, name, item: BASE_URL + href })),
  ] }) + schema({
    '@context': 'https://schema.org', '@type': 'Article', headline: entry.title,
    description: entry.meta_description || entry.summary, mainEntityOfPage: canonical, inLanguage: 'ko',
    datePublished: entry.published_at, dateModified: entry.updated_at,
    publisher, image: new URL(imagesByPath.get(entry.href).path, BASE_URL).href,
    author: { '@type': 'Organization', name: SITE_NAME },
  })
}
const crumb = entry => `<nav class="crumb" aria-label="이동 경로">${breadcrumbTrail(entry)
  .map(([href, name]) => titleLink(href, name)).join(' <span aria-hidden="true">›</span> ')}</nav>`
const articleSummary = text => `<section class="summary" aria-label="핵심 요약"><p>${esc(text)}</p></section>`
const related = entries => entries.length ? `<section class="related"><h2>관련 글</h2>${rowList(entries.slice(0, 3))}</section>` : ''
function sectionFrom(html, title) {
  const escaped = title.replace(/[.*+?^\${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`<section><h2>${escaped}</h2>([\\s\\S]*?)</section>`)
  return html.match(re)
}
function editorCredit(entry) {
  const verified = date(entry.source_checked_at || entry.sourceCheckedAt)
  if (!verified) throw Error('출처 확인일 누락 · ' + entry.href)
  return `<p class="article-note" data-editorial-credit>바로대비 편집팀 · 공식 출처 대조 · 확인일 <time datetime="${verified}">${verified}</time></p>`
}
function articleDates(sourceCheckedAt, modified) {
  return [['source-checked', '출처 확인일', sourceCheckedAt], ['modified', '글 수정일', modified]]
    .filter(([, , value]) => date(value))
    .map(([key, label, value]) => `<p>${label} · <time data-date="${key}" datetime="${value}">${value}</time></p>`).join('')
}

const bagReturn = `<a class="btn outline" hidden data-bag-return href="${bagApp}">← 내 생존가방으로</a>`;
const backToTop = '<a class="back-to-top" href="#top" aria-label="맨 위로 이동">↑ 위로</a>';
const linkBagApp = text => esc(text).replaceAll('생존가방 앱', `<a href="${bagApp}">생존가방 앱</a>`);
const linksByPath = new Map(all.map(entry => [entry.href, entry]))
function relatedEntries(entry) {
  if (entry.article) {
    const linked = entry.article.internal.map(link => linksByPath.get(link.url))
    const extra = (guides[entry.id]?.relatedIds || []).map(id => all.find(other => other.id === id))
    return [...new Set([...linked, ...extra])].filter(other => other && !other.waiting && other !== entry)
  }
  const ids = [...new Set([...(entry.related_brief_ids || []), ...general.map(other => other.id)])]
  return ids.map(id => general.find(other => other.id === id))
    .filter(other => other && other.id !== entry.id && other.category === entry.category)
}

for (const entry of all.filter(entry => entry.guide || guides[entry.id])) {
  const guide = entry.guide || guides[entry.id]
  const { intro, checks, sections, sourceUrls, sourceIds, sourceCheckedAt } = guide
  const flashlightGuide = entry.id === 'K-014' || entry.id === 'guide-43'
  const glance = flashlightGuide
    ? guideVisuals(guide, `${bagApp}?check=flashlight`, entry.id === 'K-014' ? '평소 손전등 점검 기록하기' : '손전등 점검 기록하기')
    : guideVisuals(guide, entry.article ? `${bagApp}?add=${entry.id}` : null)
  const checklistInGlance = guide.visuals?.some(panel => panel.type === 'checklist')
  const illustratedChecks = new Set((guide.visuals || []).filter(panel => panel.type === 'checklist')
    .flatMap(panel => panel.rows.map(row => row.check)))
  const remainingChecks = checks.filter((_, index) => !illustratedChecks.has(index))
  const recordLink = entry.article && !checklistInGlance
    ? `<a class="btn primary glance-record" href="${bagApp}?add=${entry.id}">생존가방에 기록하기</a>` : ''
  const sources = guide.sources || (entry.sources || entry.article.sources).filter(source => !sourceIds || sourceIds.includes(source.id))
  const publication = entry.published_at
    ? `<p>처음 공개일 · <time datetime="${entry.published_at}">${entry.published_at}</time></p>`
    : '<p>승인 대기 중인 원고예요.</p>'
  const sourceScope = entry.article && !entry.guide ? '<p>공식 자료에서 준비물 목록을 확인했어요. 제품을 고르고 보관하는 방법은 집에서 쓸 때 참고할 제안이에요.</p>' : ''
  const illustration = `<img class="guide-scene" src="${entry.ogImage}" width="1200" height="675" loading="lazy" decoding="async" alt="${esc(entry.imageAlt)}">`
  const contents = sections.length >= 3
    ? `<details class="guide-contents"><summary>필요한 내용 바로 찾기</summary><nav aria-label="본문 목차">${sections.map(([title], i) => titleLink('#part-' + (i + 1), title)).join('')}</nav></details>` : ''
  const renderBlock = block => {
    if (Array.isArray(block.rows)) {
      return `<dl class="guide-cases">${block.rows.map(([label, answer]) =>
        `<div><dt>${esc(label)}</dt><dd>${linkBagApp(answer)}</dd></div>`).join('')}</dl>`
    }
    const text = block
    const html = linkBagApp(text)
    const lookup = '국민안전24 재난문자 조회'
    return `<p>${entry.id === 'P-008' ? html.replace(lookup, titleLink(sources[0].url, lookup)) : html}</p>`
  }
  const content = `<article class="reader plain-guide"><h1>${esc(entry.title)}</h1>${glance ? '\n' + glance + '<h2 class="detail-heading" id="details">자세한 설명</h2>' : ''}
<section class="summary" aria-label="핵심 요약">${(guide.detailSummary ? [guide.detailSummary] : intro).map(text => `<p>${esc(text)}</p>`).join('')}</section>
${remainingChecks.length ? `<section ${checklistInGlance ? '' : 'id="checklist" '}class="checklist"><h2>지금 바로 할 일</h2><ul>${remainingChecks.map(text => checklistInGlance ? `<li>${esc(text)}</li>` : `<li><label><input type="checkbox"> <span>${esc(text)}</span></label></li>`).join('')}</ul>${recordLink}</section>` : ''}
${contents}${illustration}
${sections.map(([question, ...paragraphs], i) => `<section class="guide-part" id="part-${i + 1}"><h2>${esc(question)}</h2>${paragraphs.map(renderBlock).join('')}</section>`).join('')}
${entry.id === 'P-001' ? `<p class="actions"><a class="btn primary" href="${bagIntro}">생존가방 추천 구성 보기</a></p>` : ''}
${entry.id === 'K-002' ? `<p class="actions"><a class="btn outline" href="${bagApp}">생존가방에 기록하기</a></p>` : ''}
${entry.id === 'K-003' ? `<p class="actions"><a class="btn primary" href="${contactCard}">우리 가족 비상연락 카드 만들기</a></p>` : ''}
<section id="sources"><h2>출처와 확인일</h2>${articleDates(sourceCheckedAt || entry.source_checked_at || entry.sourceCheckedAt, entry.updated_at)}
${publication}${sourceScope}<ul>${sources.map(source => `<li>${titleLink(sourceUrls?.[source.id] || source.url, source.title)}</li>`).join('')}</ul></section>
${editorCredit(entry)}${related(relatedEntries(entry))}</article>`
  await write(entry.href.slice(1) + 'index.html', page({ path: entry.href, title: entry.title, headTitle: articleHeadTitle(entry), category: entry.category,
    description: entry.summary, klass: 'article-shell', index: !entry.waiting, extra: glance ? '<link rel="stylesheet" href="/barodaebi/guide-visuals.css">' : '',
    structured: articleSchemas(entry),
    body: crumb(entry) + (entry.article ? bagReturn : '') + content + backToTop }))
}
await write('knowledge/bag/index.json', JSON.stringify(items.map(({ id, title, summary, href }) => ({ id, title, summary, href })), null, 2) + '\n')

for (const brief of general.filter(entry => !entry.guide && !guides[entry.id])) {
  const path = brief.href.slice(1) + 'index.html'
  const current = await read(path)
  let article = current.match(/<article class="knowledge-guide">([\s\S]*?)<\/article><\/div><\/main>/)?.[1]
  if (!article) throw new Error(`Missing generated general article ${brief.id}`)
  const originalTitle = data.briefs.find(item => item.id === brief.id).title
  const summary = brief.summary || brief.lead
  article = article.replace(/^<header[\s\S]+?<\/header>\s*<section class="knowledge-guide-summary"[\s\S]+?<\/section>/,
    `<h1>${esc(brief.title)}</h1>${originalTitle !== brief.title ? `<p class="lead">${esc(originalTitle)}</p>` : ''}${articleSummary(summary)}`)
  const choices = relatedEntries(brief)
  article = article.replace(/<section class="knowledge-guide-related"><h2>관련 글<\/h2>[\s\S]*?<\/section>/, '')
    .replace(/<section class="knowledge-guide-related" aria-label="창작 이야기로 이어보기">[\s\S]*?<\/section>/, '')
    .replace(/<footer class="knowledge-guide-footer"><p>([\s\S]*?)<\/p>[\s\S]*?<\/footer>/, '<p class="article-note">$1</p>')
  await write(path, page({ path: brief.href, title: brief.title, headTitle: articleHeadTitle(brief), description: brief.meta_description, category: brief.category, klass: 'article-shell',
    structured: articleSchemas(brief),
    body: crumb(brief) +
      `<article class="reader">${visibleBagTerm(article)}${articleDates(brief.source_checked_at, brief.updated_at)}${editorCredit(brief)}${related(choices)}</article>` + backToTop }))
}

for (const item of items.filter(entry => !entry.guide && !guides[entry.id])) {
  const { article } = item
  const sections = ['지금 30초 점검', '이어서 읽기', '근거 자료'].map(title => sectionFrom(article.content, title))
  if (sections.some(section => !section)) throw new Error(`Missing approved bag sections for ${item.id}`)
  const [check, , sources] = sections
  const content = sections.reduce((html, match) => html.replace(match[0], ''), article.content)
    .replace(/^<p><strong>[^<]+<\/strong><\/p>/, '')
  const links = relatedEntries(item)
  await write(item.href.slice(1) + 'index.html', page({ path: item.href, title: item.title, headTitle: articleHeadTitle(item), description: item.summary,
    category: 'bag', klass: 'article-shell', structured: articleSchemas(item),
    body: `${crumb(item)}${bagReturn}<article class="reader"><h1>${esc(item.title)}</h1>${articleSummary(item.summary)}
<section class="checklist"><h2>지금 30초 점검</h2>${visibleBagTerm(check[1])}<a class="btn primary glance-record" href="${bagApp}?add=${item.id}">생존가방에 기록하기</a></section>${visibleBagTerm(content)}
<section><h2>근거 자료</h2>${articleDates(item.sourceCheckedAt, item.updated_at)}${visibleBagTerm(sources[1])}</section>${editorCredit(item)}${related(links)}</article>${backToTop}` }))
}

const bagOriginal = await read('bag/index.html')
const landing = bagOriginal.match(/<main id="main">([\s\S]*?)<\/main>/)?.[1]
if (!landing) throw new Error('Missing bag landing content')
const bagDesc = '필요한 물품을 골라 수량과 점검일을 내 브라우저에 기록하세요.'
await write('bag/index.html', page({ path: bagIntro, title: '생존가방 안내',
  headTitle: `내 생존가방 체크리스트 기록 앱 안내 | ${SITE_NAME}`,
  category: 'bag',
  description: bagDesc, klass: 'bag-guide article-shell',
  structured: webAppSchema(bagIntro, '내 생존가방', bagDesc) + faqSchema(landing),
  extra: `<link rel="stylesheet" href="/bag/bag.css"><script type="module" src="/bag-lab/pwa.mjs"></script>`,
  body: landing }))
const bagAlpha = await read('bag-lab/alpha.html')
// Keep the styled online and offline BAG shell byte-identical.
for (const name of ['theme.css', 'app.css', 'metrics.js']) {
  await copyFile(new URL('barodaebi/' + name, dist), new URL('bag-lab/barodaebi-' + name, dist))
}
await write('bag-lab/alpha.html', bagAlpha.replace('</head>',
  appMeta + '<link rel="stylesheet" href="/bag-lab/barodaebi-theme.css"><link rel="stylesheet" href="/bag-lab/barodaebi-app.css">' +
  '<script type="module" src="/bag-lab/barodaebi-metrics.js"></script></head>'))
// The historical demo source remains available for its isolated tests.
await rm(new URL('bag-lab/index.html', dist))
const demoRedirect = `/bag-lab/ ${bagApp} 301`
const contactFile = contactCard.slice(1) + 'index.html'
const contactDesc = '가족의 연락 순서와 만날 곳을 한 장에 적어 이미지로 저장하거나 인쇄해요.'
await write(contactFile, (await read(contactFile)).replace('</head>', siteIcons
  + shareMeta('/barodaebi/share/site.png', '바로대비 · 바로 쓰는 재난 대비')
  + `<meta name="robots" content="${robots(true)}">`
  + webPage(contactCard, '가족 비상연락 카드 만들기', contactDesc)
  + webAppSchema(contactCard, '가족 비상연락 카드 만들기', contactDesc)
  + '</head>'))
await writeBagShell(new URL('bag-lab/', dist), {
  extra: ['barodaebi-theme.css', 'barodaebi-app.css', 'barodaebi-metrics.js'],
})
const pages = [
  ['/about/', '소개', '바로대비는 공식 자료를 바탕으로 생활 속 재난 대비 지식과 준비 도구를 정리합니다. 내 생존가방에서 준비한 물품과 점검일을 기록할 수 있습니다.'],
  ['/privacy/', '개인정보처리방침', '생존가방에 입력한 물품과 수량, 점검일은 사용한 브라우저에 저장됩니다. 이 버전은 광고를 송출하거나 광고용 쿠키를 사용하지 않습니다. 방문 통계를 사용할 때는 입력한 물품과 수량을 전송하지 않습니다.'],
  ['/contact/', '문의', '글의 오류나 접근 문제는 공개 이슈에서 알려 주세요. 연락처나 생존가방 기록 등 개인 정보는 공개 글에 남기지 마세요.'],
  ['/updates/', '업데이트 기록', '바로대비에서 새로 공개한 글과 생존가방에 추가한 기능을 날짜별로 확인하세요.'],
]
const updatesAddedAt = execFileSync('git', [
  'log', '--first-parent', '--diff-merges=first-parent', '--no-patch', '--diff-filter=A', '--format=%cI',
  'HEAD', '--', updatesFile,
], { cwd: new URL('../../', import.meta.url), encoding: 'utf8' }).trim().split('\n').at(-1)
const publishedByDay = new Map()
for (const entry of queue.entries.filter(entry => !entry.waiting)) {
  const day = entry.published_at
  if (!publishedByDay.has(day)) publishedByDay.set(day, [])
  publishedByDay.get(day).push([entry.href, entry.title])
}
const updateEntries = [
  ...updates.map(entry => ({
    ...entry, date: entry.date === 'release' ? (updatesAddedAt ? kstDay(updatesAddedAt) : '') : entry.date,
  })),
  ...[...publishedByDay].map(([date, links]) => ({ date, title: `새 글 ${links.length}편`, links })),
].sort((a, b) => (b.date || '').localeCompare(a.date || ''))
const updateHistory = updateEntries.map(({ date, title, description, links }) =>
  `<section class="section">${date ? `<time datetime="${esc(date)}">${esc(date)}</time>` : ''}
<h2>${esc(title)}</h2>${description ? `<p>${esc(description)}</p>` : ''}
<ul>${links.map(([url, label]) => `<li>${titleLink(url, label)}</li>`).join('')}</ul></section>`).join('')
const editorialPolicy = `<section><h2>운영 원칙</h2>
<p>정부·공공기관의 공개 자료를 우선 확인해요. 글에 근거 자료와 확인일을 표시하고, 수치가 적용되는 대상과 조건을 함께 적어요.</p>
<p>내용이 달라졌거나 오류를 발견했다면 ${titleLink('/contact/', '문의 페이지')}로 글 주소와 수정할 문장, 근거 링크를 보내 주세요. 편집팀이 원문을 대조하고 필요한 내용을 고쳐요.</p></section>`
for (const [path, title, description] of pages) {
  const details = path === '/updates/' ? updateHistory : path === '/about/' ? editorialPolicy : path === '/contact/' ? '<p><a href="https://github.com/cetin072/survival-interactive-series/issues">공개 이슈 보기</a></p>' : ''
  await write(path.slice(1) + 'index.html', page({ path, title, description, klass: 'article-shell',
    body: `<article class="reader"><h1>${title}</h1><p>${description}</p>${details}</article>` }))
}
await write('404.html', page({ path: '/404.html', title: '페이지를 찾을 수 없습니다', description: '주소를 확인해 주세요.', index: false,
  body: `<h1>페이지를 찾을 수 없습니다</h1><p>주소를 확인하거나 지식 목록에서 필요한 글을 찾으세요.</p><p>${titleLink('/knowledge/', '재난 대처 보기')}</p>` }))
await write('search/index.html', page({ path: '/search/', title: '검색', description: '지식과 비상 준비물을 찾습니다.', index: false,
  extra: '<script type="module" src="/barodaebi/search.js"></script>',
  body: `<h1>검색</h1>${searchBox}<template id="result-row">${row({ href: '/search/', title: '' })}</template><p id="search-status" aria-live="polite"></p><section id="search-empty" class="search-empty" hidden aria-label="추천 검색어와 이동"></section><ul class="articles" id="search-results"></ul>
<noscript><p>검색에는 JavaScript가 필요합니다. ${titleLink('/knowledge/', '지식 목록')}에서도 글을 찾을 수 있습니다.</p></noscript>` }))

const names = Object.fromEntries(CATALOG.map(item => [item.id, item.name]))
for (const id of Object.keys(names)) if (!aliases[id]?.length) throw new Error(`Missing search aliases for ${id}`)
const searchIndex = [
  { href: contactCard, title: '가족 비상연락 카드 만들기', aliases: ['가족 연락 카드', '가족 비상연락 카드', '연락처 카드'] },
  { href: bagIntro, title: '생존가방 준비하기', aliases: ['체크리스트', '생존가방 준비물', '생존가방 체크리스트'] },
  ...all.map(entry => ({
    href: entry.href, title: entry.title,
    summary: entry.summary, caption: entry.caption,
    aliases: [...new Set([entry.previousTitle, ...(entry.aliases || []), ...(aliases[entry.id] || []), ...(entry.id === 'K-003' ? ['가족 비상연락망', '비상연락망'] :
        names[entry.id] ? [names[entry.id]] : [])].filter(Boolean))],
  })),
  ...CATALOG.filter(entry => !items.some(item => item.id === entry.id)).map(entry => ({
    href: bagApp + '?catalog=' + entry.id, title: entry.name, summary: '생존가방 물품', aliases: aliases[entry.id],
  })),
]
await write('barodaebi/search-index.json', JSON.stringify(searchIndex))
const paths = ['/', '/knowledge/', bagIntro, bagPath, ...publicArticles.map(entry => entry.href), contactCard, ...pages.map(([path]) => path)]
for (const path of paths) await access(new URL(path.slice(1) + 'index.html', dist))
const articleLastmod = new Map(publicArticles.map(entry => [entry.href, entry.updated_at]))
await write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths.map(path => `  <url><loc>${BASE_URL + path}</loc>${articleLastmod.get(path) ? `<lastmod>${articleLastmod.get(path)}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>\n`)
const oldLabels = /생존 지식|생활 대비|물품 가이드/
for (const path of [...paths, '/search/', '/404.html', bagApp + '.html']) {
  const html = await read(path.endsWith('/') ? path.slice(1) + 'index.html' : path.slice(1))
  if (html.includes(`href="${bagApp}.html`)) throw Error('생존가방 앱 리디렉션 링크 · ' + path)
  const oldLabel = html.match(oldLabels)
  if (oldLabel) throw Error(`이전 메뉴 이름 · ${path} · ${oldLabel[0]}`)
}
for (const entry of all) {
  const html = await read(entry.href.slice(1) + 'index.html')
  const nav = html.match(/<nav class="crumb"[^>]*>(.*?)<\/nav>/s)?.[1] || ''
  const links = [...nav.matchAll(/<a href="([^"]+)">([^<]+)<\/a>/g)]
    .map(([, href, name], index) => ({ '@type': 'ListItem', position: index + 1, name, item: BASE_URL + href }))
  const breadcrumbs = readSeo(html).schemas.find(node => node['@type'] === 'BreadcrumbList')
  if (links.length !== 2 || JSON.stringify(links) !== JSON.stringify(breadcrumbs?.itemListElement)) {
    throw Error('화면 이동 경로와 BreadcrumbList 불일치 · ' + entry.href)
  }
}
const articleHashes = {}
for (const entry of publicArticles) {
  const html = await read(entry.href.slice(1) + 'index.html')
  const seo = readSeo(html)
  const article = seo.schemas.find(node => node['@type'] === 'Article')
  if (!article || !article.datePublished || !article.dateModified || article.dateModified < article.datePublished
      || article.publisher?.logo?.url !== publisher.logo.url || article.image !== seo.images[0]
      || !html.includes('data-editorial-credit')) {
    throw Error('Article 날짜·이미지·발행자·출처 확인일 누락 또는 오류 · ' + entry.href)
  }
  articleHashes[BASE_URL + entry.href] = createHash('sha256').update(html).digest('hex')
}
const newest = [...publicArticles].sort((a, b) => b.published_at.localeCompare(a.published_at)
  || b.updated_at.localeCompare(a.updated_at) || a.href.localeCompare(b.href))
const rssDate = day => new Date(day + 'T00:00:00+09:00').toUTCString()
await write('rss.xml', `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>
  <title>${esc(SITE_NAME)}</title><link>${BASE_URL}/</link><description>${esc(DESCRIPTION)}</description><language>ko</language>
  <atom:link href="${BASE_URL}/rss.xml" rel="self" type="application/rss+xml"/>
${newest.map(entry => {
  const url = BASE_URL + entry.href
  return `  <item><title>${esc(entry.title)}</title><link>${url}</link><guid isPermaLink="true">${url}</guid><pubDate>${rssDate(entry.published_at)}</pubDate><description>${esc(entry.summary)}</description></item>`
}).join('\n')}
</channel></rss>\n`)
if (config.INDEXNOW_KEY) {
  if (!/^[A-Za-z0-9-]{8,128}$/.test(config.INDEXNOW_KEY)) throw Error('INDEXNOW_KEY 형식 오류')
  await write(config.INDEXNOW_KEY + '.txt', config.INDEXNOW_KEY + '\n')
}
await write('barodaebi/indexnow-articles.json', JSON.stringify(articleHashes, null, 2) + '\n')
const daumPin = config.DAUM_PIN?.replace(/^#DaumWebMasterTool:/, '')
if (daumPin && !/^[A-Za-z\d+=/_-]+:[A-Za-z\d+=/_-]+$/.test(daumPin)) throw Error('DAUM_PIN 형식 오류')
await write('robots.txt', `User-agent: *\nAllow: /\nDisallow: /operator\nDisallow: /bag-lab/\nDisallow: /search/\nSitemap: ${BASE_URL}/sitemap.xml\n`
  + (daumPin ? `\n#DaumWebMasterTool:${daumPin}\n` : ''))
await write('llms.txt', `# ${SITE_NAME}\n\n> ${DESCRIPTION}\n\n${navSections.slice(0, 2).map(([href, name], index) => `## ${name}\n\n- [${name}](${BASE_URL + href})\n${publicArticles.filter(entry => entry.category === (index ? 'bag' : 'life')).map(entry => `- [${entry.title}](${BASE_URL + entry.href})`).join('\n')}`).join('\n\n')}\n\n## 도구\n\n- [생존가방 안내](${BASE_URL + bagIntro})\n- [가족 비상연락 카드 만들기](${BASE_URL + contactCard})\n- [내 생존가방](${BASE_URL + bagApp})\n`)
// The Cloudflare public site keeps operator features deferred. The existing
// archive app and the legacy Netlify operator flows remain available in code.
if (process.env.CF_PAGES === '1') {
  await write('operator-status/index.html', page({
    path: '/operator-status/', title: '운영자 화면 준비 중',
    description: '운영자 화면을 준비 중입니다.', index: false,
    body: '<h1>운영자 화면 준비 중</h1><p><a href="/">바로대비 홈으로</a></p>',
  }))
  await write('_redirects', demoRedirect + '\n/operator /operator-status/ 200\n/operator/* /operator-status/ 200\n')
} else {
  await write('410.html', gonePage)
  const rules = [demoRedirect]
  for (const [slug, to] of Object.entries(retired)) {
    for (const suffix of ['', '/index.html']) {
      rules.push(`/knowledge/${slug}${suffix} ${to || '/410.html'} ${to ? 301 : 410}!`)
    }
  }
  await write('_redirects', [...rules, '/operator / 200', '/operator/* / 200', ''].join('\n'))
}
const retiredFunctionPaths = Object.keys(retired).flatMap(slug =>
  ['', '/', '/index.html'].map(suffix => `/knowledge/${slug}${suffix}`)
)
await write('_routes.json', JSON.stringify({ version: 1, include: ['/', '/api/metrics/*', ...retiredFunctionPaths], exclude: [] }))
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
if (queue.preview) {
  const pending = queue.entries.filter(e => e.waiting).sort((a,b)=>a.drafted_at.localeCompare(b.drafted_at))
  const rows = pending.map((e,i) => `<li><strong>${i+1}. ${esc(roster.find(r=>r.id===e.id).name)}</strong> · ${titleLink(e.href,e.title)} · <time>${esc(e.drafted_at)}</time> · ${esc(e.readability)}<br>글 주소 이름 <code>${esc(e.slug)}</code><br>원고 커밋 <code data-manuscript-sha>${esc(e.manuscriptSha)}</code></li>`)
  await write('drafts/index.html', page({path:'/drafts/', title:'대기 중인 물품 글', description:'공개 전 원고 검수 목록',index:false,body:`<h1>대기 중인 물품 글</h1><p>${rows.length}편 · <a href="/deploy-meta.json">배포 커밋 확인</a></p><ol>${rows.join('')}</ol>`}))
  await write('_headers',(await read('_headers')) + await readFile(new URL('../web/qa-noindex.headers',import.meta.url),'utf8'))
}
await write('barodaebi/ads-config.js', `export const ADS_ENABLED = ${ADS_ENABLED === true};\n`)
verifySeo({ directory: fileURLToPath(dist), origin: BASE_URL, paths })
for (const [path, expectedTypes] of [
  ['/knowledge/', ['CollectionPage']],
  [bagPath, ['CollectionPage']],
  [bagIntro, ['WebApplication', 'FAQPage']],
  [contactCard, ['WebPage', 'WebApplication']],
]) {
  const types = new Set(readSeo(await read(path.slice(1) + 'index.html')).schemas.map(node => node['@type']))
  for (const type of expectedTypes) if (!types.has(type)) throw Error(`필수 JSON-LD 누락 · ${path} · ${type}`)
}
console.log(JSON.stringify({ publicPaths: paths.length, general: general.length, retiredArticles: excluded.size - 1, items: items.length }))
