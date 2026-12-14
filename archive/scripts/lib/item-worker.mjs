// One item BRIEF becomes the existing article renderer's input in both builds.
import { readdirSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { reviewLabel } from './item-readability.mjs'
import { join } from 'node:path'
import { root } from './knowledge-content.mjs'
import { safeLink } from './bag-item-article.mjs'
import { CATALOG } from '../../web/public/bag-lab/catalog.mjs'
import { itemArticles } from '../../web/public/bag-lab/item-articles.mjs'
import { guides } from '../../content/barodaebi/household-guides.mjs'

export const rosterPath = 'docs/bunker_os/bag_knowledge/items.json'
export const folder = 'knowledge/item-briefs'
export const roster = JSON.parse(readFileSync(join(root, rosterPath)))
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
const assert = (condition, message) => { if (!condition) throw new Error('ITEM_BRIEF: ' + message) }
const date = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s).toISOString().startsWith(s)
export const hrefFor = b => '/knowledge/bag/' + b.slug + '/'
export function readBriefs() {
  return readdirSync(join(root, folder)).filter(f => /^guide-\d\d\.json$/.test(f)).sort().map(file => {
    const b = JSON.parse(readFileSync(join(root, folder, file)))
    assert(file === b.id + '.json', file)
    return b
  })
}
export const textOf = b => [b.title, b.summary, ...b.checks, ...b.sections.flatMap(s => [s.heading, ...s.blocks.map(k => k.text)])]
const grams = text => {
  const chars = text.toLowerCase().replace(/[^가-힣a-z0-9]/g, '')
  return new Set(Array.from({length: Math.max(0, chars.length - 2)}, (_,i) => chars.slice(i,i+3)))
}
function similarity(a, b) {
  const x = grams(a), y = grams(b)
  const overlap = [...x].filter(k => y.has(k)).length
  return overlap / Math.max(1, x.size+y.size-overlap)
}
function checkCopy(line) {
  assert(typeof line==='string' && line.trim() && !/해당|상기|구비|비치|숙지|취식|실시하여|생존일기|view=|https?:|<[^>]*>/.test(line), '표현 ' + line)
  assert(line.split(/(?<=[.!?])\s+/).every(s => [...s].length<=65), '긴 문장 ' + line)
}
const digits = line => line.match(/\d+(?:[.,]\d+)*/g) || []
function checkNumbers(line, evidence) {
  const originalUnits = line
    .replace(/(\d+(?:\.\d+)?)갤런\(약 (\d+(?:\.\d+)?)L\)/g, (_, gallons, liters) => {
      assert(Number(liters) === Number((Number(gallons) * 3.785411784).toFixed(1)), '미국 갤런 환산')
      return gallons + '갤런'
    })
    .replace(/(\d+)~(\d+)°F\(약 (\d+)~(\d+)°C\)/g, (_, low, high, cLow, cHigh) => {
      const celsius = f => Math.round((Number(f) - 32) * 5 / 9)
      assert(celsius(low) === Number(cLow) && celsius(high) === Number(cHigh), '화씨 범위 환산')
      return low + '~' + high + '°F'
    })
  for (const number of digits(originalUnits)) {
    assert(evidence.some(e => digits(e.quote).includes(number)), '수치 근거 ' + number + ' · ' + line)
  }
}
function verifySummaryCards(brief) {
  const cards = brief.summary_cards
  assert(Array.isArray(cards) && cards.length === 3, brief.id + ' 한눈에 보기 요약 카드 3개 필요')
  const identified = brief.evidence.filter(e => e.id !== undefined)
  const evidenceById = new Map(identified.map(e => [e.id, e]))
  assert(identified.every(e => typeof e.id === 'string' && e.id.trim()) && evidenceById.size === identified.length, brief.id + ' 근거 ID 오류')
  for (const card of cards) {
    assert(card && typeof card.title === 'string' && [...card.title].length <= 24 && !/[\r\n]/.test(card.title), brief.id + ' 요약 카드 제목')
    assert(typeof card.text === 'string' && [...card.text].length <= 65 && !/[\r\n]/.test(card.text), brief.id + ' 요약 카드 한 줄 설명')
    checkCopy(card.title)
    checkCopy(card.text)
    const refs = card.evidence_ids
    assert(Array.isArray(refs) && refs.length && refs.every(id => evidenceById.has(id)), brief.id + ' 요약 카드 근거 · ' + card.title)
    checkNumbers(card.title + ' ' + card.text, refs.map(id => evidenceById.get(id)))
  }
  assert(new Set(cards.map(card => card.title.trim())).size === 3, brief.id + ' 요약 카드 제목 중복')
}
export function verifyBriefs(briefs) {
  const titles = Object.values(guides).map(g => ({title:g.title, body:[...g.intro, ...g.sections.flat()].join(' ')}))
  const paths = new Set(roster.filter(r => r.href && !briefs.some(b => b.id === r.id)).map(r => r.href))
  const idsOnFile = new Set(briefs.map(b=>b.id))
  assert(roster.length===CATALOG.length && new Set(roster.map(r=>r.id)).size===roster.length, '물품 대장')
  for (const r of roster) {
    assert(CATALOG.some(c=>c.id===r.id && c.name===r.name), '앱 물품 대조 ' + r.id)
    if (!idsOnFile.has(r.id)) assert(r.href === (itemArticles[r.id]?.[0] ?? null), '원고 없는 글 주소 ' + r.id)
  }
  const days = new Set()
  for (const b of briefs) {
    const row = roster.find(r => r.id === b.id)
    assert(row && !row.hold_reason && !itemArticles[b.id] && b.content_type === 'BRIEF' && b.publication_policy === 'HUMAN_APPROVED', b.id)
    assert(/^[a-z]+(?:-[a-z0-9]+)*$/.test(b.slug) && !paths.has(hrefFor(b)), 'slug ' + b.slug)
    paths.add(hrefFor(b))
    assert(b.add === b.id && date(b.drafted_at) && date(b.source_checked_at) && b.source_checked_at <= b.drafted_at, b.id + ' dates / add')
    assert(!days.has(b.drafted_at), '하루 한 편 ' + b.drafted_at)
    days.add(b.drafted_at)
    assert(b.title.endsWith('?') && Array.isArray(b.checks) && b.checks.length === 3 && new Set(b.checks).size===3 && b.sections.length >= 3 && b.sections.length <= 4, 'article structure')
    assert(b.sections.every(s => s.heading.endsWith('?') && s.blocks.length && s.blocks.every(k => k.type==='prose')), 'question sections')
    for (const section of b.sections) {
      const count = section.blocks.map(block => block.text).join(' ').trim().split(/(?<=[.!?])\s+/u).length
      assert(count <= 5, '소제목별 최대 5문장 ' + section.heading)
    }
    checkCopy(b.caption)
    checkCopy(b.glance_title)
    assert(!/[\r\n]/.test(b.caption + b.glance_title) && !['먼저 볼 내용','한눈에 보기','핵심 요약'].includes(b.glance_title.trim()), '목록 부제·주제형 카드 제목')
    assert(b.icon === CATALOG.find(item => item.id === b.id).icon, '목록 전용 아이콘')
    assert(b.checks.every(line => line.endsWith('요.') && !/세요[.!?]|[?？]/.test(line)), '확인표는 서술형 해요체')
    const paragraphs = b.sections.flatMap(section => section.blocks.map(block => block.text))
    for (const line of paragraphs) {
      assert(line.split(/(?<=[.!?])\s+/).every(sentence => !/세요[.!?]$/.test(sentence) || b.evidence.some(e => e.claim === line)), '직접 행동 지시는 근거 연결')
    }
    assert(paragraphs.some(line => line.includes('생존가방 앱')), '본문 생존가방 앱 링크')
    assert(b.related.length >= 2 && b.related.length <= 3 && new Set(b.related).size === b.related.length && b.related.every(url => /^\/knowledge\/[a-z0-9/-]+\/$/.test(url) && url!==hrefFor(b)), 'related articles')
    assert(b.sources.length && b.sources.every(s => {
      const u = new URL(safeLink(s.url))
      return !u.port && !u.searchParams.has('view') && /(?:^|\.)(?:go\.kr|gov|redcross\.org)$/.test(u.hostname) && s.title && s.note && s.checked_at===b.source_checked_at
    }), 'official evidence')
    assert(b.sources.some(s => new URL(s.url).hostname.endsWith('.go.kr')), '국내 공식 자료')
    const ids = new Set(b.sources.map(s => s.id))
    assert(ids.size===b.sources.length, 'duplicate source')
    const text = textOf(b), body=text.slice(1).join(' ')
    assert(b.evidence?.length && b.evidence.every(e => ids.has(e.source_id) && e.quote?.trim() && text.includes(e.claim)), '원문 대조')
    assert(b.sources.every(source => b.evidence.some(e => e.source_id === source.id && paragraphs.includes(e.claim))), '본문에서 쓰지 않은 출처')
    assert(b.sources.every(source => /[가-힣]/.test(source.title.split('·').at(-1))), '출처 제목 한국어 표기')
    for (const line of text) {
      checkCopy(line)
      checkNumbers(line, b.evidence.filter(e => e.claim === line))
    }
    verifySummaryCards(b)
    assert(!titles.some(t => similarity(t.title,b.title)>.7 || similarity(t.body,body)>.72), '기존 글과 유사 ' + b.title)
    if (['guide-13','guide-14','guide-17','guide-18'].includes(b.id)) {
      assert(/의사.{0,5}약사.{0,8}상[의담]/.test(body) && !/복용량|하루.{0,6}(정|회)|\d\s*(mg|정|캡슐|ml)\b/i.test(body), '의약품 안내')
    }
    titles.push({title:b.title,body})
  }
}
export function stateAt(ref, briefs) {
  git('rev-parse','--verify',ref+'^{commit}')
  const tracked = new Set(git('ls-tree','--name-only','-r',ref,'--',folder).split('\n'))
  return briefs.filter(b => !tracked.has(folder+'/'+b.id+'.json'))
}
export const kstDay = iso => new Date(Date.parse(iso)+9*3600000).toISOString().slice(0,10)
function publishedDay(ref, path) {
  const line = git('log','--first-parent','--diff-merges=first-parent','--no-patch','--diff-filter=A','--format=%H %cI',ref,'--',path).split('\n').at(-1)
  assert(line, '공개 이력을 확인할 수 없음 ' + path)
  const [sha,instant]=line.split(' ')
  if (git('rev-parse','--is-shallow-repository')==='true') {
    const boundary = readFileSync(git('rev-parse','--path-format=absolute','--git-path','shallow'),'utf8').split('\n')
    assert(!boundary.includes(sha), '공개일 확인을 위해 git fetch --unshallow 필요')
  }
  return kstDay(instant)
}
export function buildItems() {
  const briefs = readBriefs()
  verifyBriefs(briefs)
  const preview = (process.env.CF_PAGES_BRANCH || process.env.HEAD || process.env.GITHUB_HEAD_REF || process.env.BRANCH) === 'knowledge-drafts'
  if (!briefs.length) return {preview, entries:[]}
  // Use the actual checked-out revision on production, even for a delayed rebuild.
  const prod = process.env.CF_PAGES_BRANCH==='main' || process.env.CONTEXT==='production' || git('branch','--show-current')==='main'
  const ref = prod ? 'HEAD' : 'refs/remotes/origin/main'
  if (process.env.CI || process.env.CF_PAGES || process.env.NETLIFY) {
    if (git('rev-parse','--is-shallow-repository') === 'true') git('fetch','--unshallow','--no-tags','origin')
    if (!prod) git('fetch','--no-tags','origin','+refs/heads/main:refs/remotes/origin/main')
  }
  const pending = new Set(stateAt(ref,briefs).map(b => b.id))
  assert(pending.size<=14, '대기함 한도 14편')
  const entries = briefs.filter(b => preview || !pending.has(b.id)).map(b => {
    const waiting=pending.has(b.id)
    const day=waiting?undefined:publishedDay(ref, folder+'/'+b.id+'.json')
    const manuscriptSha = waiting ? git('log','-1','--format=%H','HEAD','--',folder+'/'+b.id+'.json') : undefined
    if (b.updated_at !== undefined) assert(day && date(b.updated_at) && b.updated_at >= day, '공개 후 수정일 ' + b.id)
    const entry={...b, manuscriptSha, readability:waiting ? reviewLabel(b) : undefined, href:hrefFor(b), published_at:day, updated_at:day && (b.updated_at || day), category:'bag', waiting,
      article:{sources:b.sources,internal:b.related.map(url=>({url}))}}
    // Show the city alongside the district only for this official checklist's attributed prose.
    const districtClaims = new Set(b.evidence.filter(e => e.source_id === 'gangdong-survival-bag'
      && b.sources.some(s => s.id === e.source_id && s.title.startsWith('서울특별시 강동구 · '))).map(e => e.claim))
    const displayText = ({text}) => districtClaims.has(text) && /^강동구(?:는| )/.test(text) ? '서울시 ' + text : text
    entry.guide={icon:b.icon, title:b.title, intro:[b.summary], checks:b.checks, sections:b.sections.map(s=>[s.heading,...s.blocks.map(displayText)]),
      sourceCheckedAt:b.source_checked_at, visuals:[
        {type:'facts',title:b.glance_title,rows:b.summary_cards.map(({title,text},i)=>({icon:['note','bag','calendar'][i],label:title,text}))},
        {type:'checklist',title:'가방에 넣기 전 확인',rows:b.checks.map((_,check)=>({check}))},
      ]}
    return entry
  })
  return {preview,entries}
}
