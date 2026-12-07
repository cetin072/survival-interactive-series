import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {checkReadabilityEdit} from './item-readability.mjs'

const draft = JSON.parse(readFileSync(new URL('../../../knowledge/item-briefs/guide-45.json', import.meta.url)))
test('확인표 문장을 쉽게 고칠 수 있다', () => {
  const copy = structuredClone(draft)
  copy.checks[2] = '동전이나 열쇠와 나눠서 눌리지 않는 칸에 둬요.'
  checkReadabilityEdit(draft, copy)
})
test('날짜·출처·근거·수치 조건과 카드 및 확인표 구조를 지킨다', () => {
  for (const edit of [
    b => { b.drafted_at = '2026-12-07' },
    b => { b.sources.pop() },
    b => { b.summary_cards[0].evidence_ids.pop() },
    b => { b.summary_cards[1].text = b.summary_cards[1].text.replace('이하','이상') },
    b => { b.checks.pop() },
    b => { b.summary_cards.pop() },
    b => { b.sections[0].blocks[0].text += ' 다시 보세요.' }
  ]) {
    const copy = structuredClone(draft)
    edit(copy)
    assert.throws(() => checkReadabilityEdit(draft, copy))
  }
})

import { readingDigest, validateReview } from './item-readability.mjs'
test('첫 독해 기록과 실제 수정 문장이 일치해야 한다', () => {
  const before = draft.checks[2]
  const after = '동전이나 열쇠와 나눠서 눌리지 않는 칸에 둬요.'
  const copy = structuredClone(draft)
  copy.checks[2] = after
  const first = {five_second_test:'안전하게 보관할 칸을 골라요.',issues:[{where:'확인표 3',original:before,problem:'한 번에 읽기 어려워요.'}],unknown_terms:[]}
  const review = {id:draft.id,slug:draft.slug,reviewed_at:draft.drafted_at,first_reading:first,first_reading_sha256:readingDigest(first),
    fixes:[{where:'확인표 3',before,after,applied:true,reason_if_not:''}],result:'applied'}
  assert.equal(validateReview(review,draft,copy),'가독성: 반영 1곳')
  assert.throws(() => validateReview(review,draft,draft))
  first.issues[0].problem = '수정 후 바꾼 첫인상'
  assert.throws(() => validateReview(review,draft,copy), /첫 독해 기록 변경/)
})
