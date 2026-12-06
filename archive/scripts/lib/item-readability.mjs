import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { root } from './knowledge-content.mjs'

export function checkReadabilityEdit(before, after) {
  const expected = structuredClone(before)
  const claims = new Set(before.evidence.map(e => e.claim))
  function allow(object, key, value) {
    const original = object[key]
    if (original === value) return
    assert(typeof value === 'string' && value.trim(), '빈 문장')
    assert(!claims.has(original), '원문에 연결된 근거 문장 보존')
    // Keep the entire measured sentence, including the object, unit and conditions.
    const measured = text => text.split(/(?<=[.!?])\s+/u).filter(s => /\p{N}|[%℃℉°]/u.test(s))
    assert.deepEqual(measured(value), measured(original), '수치·단위·적용 조건 보존')
    const units = text => text.match(/(?<![A-Za-z])(?:mAh|mA|Ah|mL|ml|kg|mg|cm|mm|km|kW|Wh|Hz|V|A|W|L|g|m)(?![A-Za-z])|볼트|암페어|밀리리터|리터|갤런|킬로그램|밀리그램|그램|섭씨|화씨/gu) ?? []
    assert.deepEqual(units(value), units(original), '단위 보존')
    object[key] = value
  }
  allow(expected, 'summary', after.summary)
  assert.equal(after.summary_cards.length, 3)
  assert.equal(after.checks.length, 3)
  expected.summary_cards.forEach((card,i) => allow(card, 'text', after.summary_cards[i].text))
  expected.checks.forEach((_,i) => allow(expected.checks, i, after.checks[i]))
  expected.sections.forEach((section,i) => section.blocks.forEach((block,j) =>
    allow(block, 'text', after.sections[i].blocks[j].text)))
  assert.deepEqual(after, expected, '허용한 문장 외의 필드·구조 변경')
}

export function reviewLabel(brief) {
  const logPath = join(root, 'knowledge/item-queue-log', brief.drafted_at + '.json')
  const path = join(root, 'knowledge/item-briefs', brief.id + '.review.json')
  const read = p => JSON.parse(readFileSync(p, 'utf8'))
  const log = existsSync(logPath) ? read(logPath) : {}
  if (!existsSync(path)) {
    assert(!log.readability, '검수 결과 파일 누락')
    return '가독성 검수 대기'
  }
  const review = read(path)
  assert.equal(log.item, brief.id)
  assert.equal(log.result, 'DRAFT')
  assert.equal(review.id, brief.id)
  assert.equal(review.reviewed_at, brief.drafted_at)
  assert.match(review.reviewed_sha, /^[0-9a-f]{40}$/)
  assert(['pass','revise'].includes(review.verdict))
  assert(Array.isArray(review.unknown_terms) && review.unknown_terms.every(t => t.term && t.where))
  assert(Array.isArray(review.issues) && review.issues.length <= 5)
  assert.equal(review.verdict === 'pass', review.issues.length === 0)
  for (const issue of review.issues) {
    assert(issue.where && issue.original && issue.problem && typeof issue.suggestion === 'string')
    assert(typeof issue.applied === 'boolean' && (issue.applied || issue.reason))
  }
  const before = JSON.parse(execFileSync('git', ['show', review.reviewed_sha + ':knowledge/item-briefs/' + brief.id + '.json'], {cwd:root,encoding:'utf8'}))
  const count = review.issues.filter(issue => issue.applied).length
  if (count) {
    checkReadabilityEdit(before, brief)
    assert.notDeepEqual(before, brief, '반영한 문장 누락')
  } else assert.deepEqual(before, brief, '미반영 원고 보존')
  const status = count ? 'applied(' + count + ')' : review.verdict === 'pass' ? 'pass' : 'manual'
  assert.equal(log.readability, status)
  return count ? '가독성 수정 ' + count + '건' : status === 'pass' ? '가독성 통과' : '가독성 수동 확인'
}
