import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { esc } from './lib/bag-item-article.mjs'
import { illustrations } from '../content/barodaebi/illustrations.mjs'
import { readdir, readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { root } from './lib/knowledge-content.mjs'
import { buildItems, hrefFor } from './lib/item-worker.mjs'
const { loadImage } = createRequire(new URL('../web/package.json', import.meta.url))('@napi-rs/canvas')
const images = new Map()
const dist=join(root,'archive/web/dist')
const exceptions=JSON.parse(await readFile(join(root,'knowledge/automation/legacy-origin-exceptions.json')))
async function scan(dir) {
  for(const e of await readdir(dir,{withFileTypes:true})) {
    const p=join(dir,e.name)
    if(e.isDirectory()) {await scan(p);continue}
    if(!/\.(?:html|json|xml|js|mjs|css|txt|md|webmanifest|map|svg|csv)$/.test(p) && !['_headers','_redirects'].includes(e.name))continue
    const s=await readFile(p,'utf8')
    if(/netlify\.app/i.test(s) && !exceptions.some(x=>x.path===relative(root,p)&&x.reason?.trim()))throw Error('옛 주소 '+relative(root,p))
  }
}
await scan(dist)
await scan(join(root,'knowledge/automation'))
const typography = await readFile(join(dist,'barodaebi/typography.css'),'utf8')
const faces = typography.match(/@font-face\s*\{[^}]+\}/g) || []
if (!faces.length || faces.some(face => !/font-display:\s*swap\s*;/.test(face))) throw Error('웹폰트 로딩 중 대체 글꼴 표시 필요')
const {entries,preview}=buildItems()
const sitemap = await readFile(join(dist, 'sitemap.xml'), 'utf8')
const articlePaths = new Set([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)]
  .map(([,url]) => new URL(url).pathname)
  .filter(path => /^\/knowledge\/(?:bag\/)?[a-z0-9-]+\/$/.test(path) && path !== '/knowledge/bag/'))
const publishedPaths = new Set(articlePaths)
function articleRows(html) {
  const rows = [...html.matchAll(/<a class="article-row" href="([^"]+)">([\s\S]*?)<\/a>/g)]
  for (const [, path, row] of rows) {
    const svg = row.match(/<svg\b[^>]*>([\s\S]*?)<\/svg>/)?.[1]
    if (!svg || !/<(?:path|circle|rect|line|polygon|polyline|ellipse)\b/.test(svg) || svg.includes('undefined')) throw Error('빈 목록 아이콘 · ' + path)
  }
  return rows
}
articleRows(await readFile(join(dist, 'index.html'), 'utf8'))
for (const entry of entries) {
  if (!entry.related.every(path => publishedPaths.has(path))) throw Error('공개 글로만 연결 · ' + entry.id)
  articlePaths.add(hrefFor(entry))
}
const listings = new Map()
for (const name of ['knowledge', 'knowledge/bag']) {
  listings.set(name, new Map(articleRows(await readFile(join(dist,name,'index.html'),'utf8')).map(match => [match[1], match[2]])))
}
if (!articlePaths.size) throw Error('한눈에 보기 검사 대상 글이 없어요')
for (const path of articlePaths) {
  const page = await readFile(join(dist, path, 'index.html'), 'utf8')
  const slug = path.split('/').at(-2)
  const src = '/barodaebi/illustrations/' + slug + '.webp'
  const url = page.match(/property="og:image" content="([^"]+)"/)?.[1]
  const image = await readFile(join(dist, src))
  const hash = createHash('sha256').update(image).digest('hex')
  if (images.has(hash)) throw Error('대표 그림 중복 · ' + images.get(hash) + ' · ' + path)
  images.set(hash, path)
  const {width, height} = await loadImage(image)
  const scenes = [...page.matchAll(/<img class="guide-scene" [^>]+>/g)]
  if (image.toString('ascii', 8, 12) !== 'WEBP' || width !== 1200 || height !== 675 ||
      !url?.endsWith(src) || !page.includes(`name="twitter:image" content="${url}"`) ||
      !page.includes(`"image":"${url}"`) || scenes.length !== 1 || !scenes[0][0].includes(`src="${src}"`) ||
      !illustrations[slug]?.trim() || !scenes[0][0].includes(`alt="${esc(illustrations[slug])}"`)) {
    throw Error('본문 그림·크기·대체 설명·공유 이미지 확인 · ' + path)
  }
  if (page.includes('[object Object]') || /<d[dt]>\s*<\/d[dt]>/.test(page)) throw Error('본문 항목 확인 · ' + path)
  for (const [, id] of page.matchAll(/href="#(part-\d+)"/g)) {
    if (!page.includes(`id="${id}"`)) throw Error('본문 이동 링크 오류 · ' + path)
  }
  const glance = page.match(/<section class="guide-glance" id="at-a-glance"[\s\S]*?(?=<h2 class="detail-heading")/)?.[0] || ''
  const facts = glance.match(/<dl class="glance-facts">([\s\S]*?)<\/dl>/)?.[1] || ''
  const checks = glance.match(/<ul class="glance-checks">([\s\S]*?)<\/ul>/)?.[1] || ''
  const cards = [...facts.replace(/<a href="[^"]+">([^<]+)<\/a>/g, '$1').matchAll(/<dt>[\s\S]*?<\/dt><dd>[^<]+<\/dd>/g)].length
  const expectedCards = path === '/knowledge/bag/flashlight/' ? 4 : 3
  if (cards !== expectedCards || /<h3>먼저 볼 내용<\/h3>/.test(glance)) throw Error('주제형 요약 카드 · ' + path)
  const labels = [...checks.matchAll(/<input type="checkbox"><span>([^<]+)<\/span>/g)]
  if (labels.length < 3 || labels.some(match => !match[1].endsWith('요.') || /세요[.!?]|[?？]/.test(match[1]))) throw Error('서술형 확인표 · ' + path)
  for (const name of path.startsWith('/knowledge/bag/') ? ['knowledge', 'knowledge/bag'] : ['knowledge']) {
    const row = listings.get(name).get(path) || ''
    if (!/<svg\b/.test(row) || !/<small>[^<]*[^\s<][^<]*<\/small>/.test(row)) throw Error('목록 아이콘·부제 · ' + name + ' · ' + path)
  }
  if (!/id="details">자세한 설명<\/h2>\s*<section class="summary"[^>]*><p>[^<]+/.test(page)) throw Error('상세 요약 누락 · ' + path)
  const body = page.split('id="details">').pop().split('<section id="sources">')[0]
  if (!body.includes('<a href="/bag-lab/alpha.html">생존가방 앱</a>')) throw Error('본문 앱 링크 · ' + path)
  const related = articleRows(page.match(/<section class="related">[\s\S]*?<\/section>/)?.[0] || '').map(match => match[1])
  if (related.length < 2 || related.length > 3 || new Set(related).size !== related.length || related.some(href => href === path || !publishedPaths.has(href))) throw Error('관련 공개 글 2~3편 · ' + path)
  const published = page.match(/처음 공개일 · <time datetime="([^"]+)"/)?.[1]
  const schemaDate = page.match(/"datePublished":"([^"]+)"/)?.[1]
  if (Boolean(published) !== publishedPaths.has(path) || published !== schemaDate) throw Error('최초 공개일 · ' + path)
}
for(const e of entries) {
  const page=await readFile(join(dist,hrefFor(e),'index.html'),'utf8')
  const blocks=['<h1>','>한눈에 보기</h2>','class="glance-facts"','>가방에 넣기 전 확인</h3>','?add='+e.id,'>자세한 설명</h2>','>출처와 확인일</h2>','>관련 글</h2>']
  const offsets=blocks.map(b=>page.indexOf(b))
  if(offsets.some((v,i)=>v<0 || (i && offsets[i-1]>=v)) || page.split('?add='+e.id+'"').length!==2 || /href="[^"]*(?:view=story|archive-app)/.test(page))throw Error('글 구조 '+e.id)
}
const hasDrafts=(await readdir(dist)).includes('drafts')
if(hasDrafts!==preview)throw Error('대기함 공개 범위')
console.log(`PASS 한눈에 보기 ${articlePaths.size}편 · 옛 주소 · 글 틀 · 물품 버튼 · 대기함 공개 범위`)
