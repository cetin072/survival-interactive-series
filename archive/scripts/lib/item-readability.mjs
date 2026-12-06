import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { root } from './knowledge-content.mjs'

export function checkReadabilityEdit(before, after) {
  const expected = structuredClone(before)
  const claims = new Set(before.evidence.map(e => e.claim))
  const changes = []
  function allow(object, key, value) {
    const original = object[key]
    if (original === value) return
    assert(typeof value === 'string' && value.trim(), '빈 문장')
    assert(![...claims].some(claim => original.includes(claim)), '원문에 연결된 근거 문장 보존')
    // Keep the entire measured sentence, including the object, unit and conditions.
    const measured = text => text.split(/(?<=[.!?])\s+/u).filter(s => /\p{N}|[%℃℉°]/u.test(s))
    assert.deepEqual(measured(value), measured(original), '수치·단위·적용 조건 보존')
    const units = text => text.match(/(?<![A-Za-z])(?:mAh|mA|Ah|mL|ml|kg|mg|cm|mm|km|kW|Wh|Hz|V|A|W|L|g|m)(?![A-Za-z])|볼트|암페어|밀리리터|리터|갤런|킬로그램|밀리그램|그램|섭씨|화씨/gu) ?? []
    assert.deepEqual(units(value), units(original), '단위 보존')
    const conditions = text => text.split(/(?<=[.!?])\s+/u).filter(s =>
      /이상|이하|미만|초과|적어도|최소|최대|경우|때만|에만|기 전|한 뒤|하지 않|하지 마|금지|[가-힣]면(?:\s|,)/u.test(s))
    assert.deepEqual(conditions(value), conditions(original), '조건·제한 문장 보존')
    changes.push({before: original, after: value})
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
  return changes
}

function legacyReviewLabel(brief) {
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

const git = (...args) => execFileSync('git', args, {cwd:root,encoding:'utf8'}).trim()
const nonempty = text => typeof text === 'string' && text.trim().length > 0
export const readingDigest = reading => createHash('sha256').update(JSON.stringify(reading)).digest('hex')

export function validateReview(review, before, after) {
  assert.equal(review.id, after.id)
  assert.equal(review.slug, after.slug)
  assert.equal(review.reviewed_at, after.drafted_at)
  const first = review.first_reading
  assert(nonempty(first.five_second_test))
  assert.equal(readingDigest(first), review.first_reading_sha256, '첫 독해 기록 변경')
  assert(Array.isArray(first.unknown_terms) && first.unknown_terms.every(t => nonempty(t.term) && nonempty(t.where)))
  assert(Array.isArray(first.issues) && first.issues.length <= 5)
  assert(Array.isArray(review.fixes) && review.fixes.length === first.issues.length)
  const changes = checkReadabilityEdit(before, after)
  let applied = 0
  for (const [i, issue] of first.issues.entries()) {
    assert([issue.where,issue.original,issue.problem].every(nonempty))
    const fix = review.fixes[i]
    assert.equal(fix.where, issue.where)
    assert.equal(fix.before, issue.original)
    assert.equal(typeof fix.applied, 'boolean')
    if (fix.applied) {
      const index = changes.findIndex(c => c.before === fix.before && c.after === fix.after)
      assert(index >= 0, '실제 수정과 다른 검수 기록')
      changes.splice(index,1)
      applied++
    } else {
      assert(nonempty(fix.reason_if_not) && fix.after === fix.before)
    }
  }
  assert.equal(changes.length, 0, '기록하지 않은 원고 수정')
  const result = applied ? 'applied' : first.issues.length || first.unknown_terms.length || nonempty(review.manual_reason) ? 'manual' : 'pass'
  assert.equal(review.result, result)
  return applied ? '가독성: 반영 ' + applied + '곳' : result === 'manual' ? '가독성: 수동 확인' : '가독성: 통과'
}

export function reviewLabel(brief) {
  const file = 'knowledge/item-reviews/' + brief.id + '.json'
  if (!existsSync(join(root,file))) {
    if (existsSync(join(root,'knowledge/item-briefs',brief.id + '.review.json'))) return legacyReviewLabel(brief)
    return '가독성: 검수 대기'
  }
  const review = JSON.parse(readFileSync(join(root,file),'utf8'))
  assert.match(review.read_sha, /^[0-9a-f]{40}$/)
  const briefPath = 'knowledge/item-briefs/' + brief.id + '.json'
  git('merge-base','--is-ancestor',review.read_sha,'HEAD')
  const before = JSON.parse(git('show',review.read_sha + ':' + briefPath))
  const originalCommit = git('log','--diff-filter=A','--format=%H','-1','HEAD','--',file)
  if (originalCommit) {
    const original = JSON.parse(git('show',originalCommit + ':' + file))
    assert.equal(original.read_sha,review.read_sha)
    assert.deepEqual(original.first_reading,review.first_reading,'최초 검수 기록 보존')
  }
  return validateReview(review,before,brief)
}
