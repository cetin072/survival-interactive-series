import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {checkReadabilityEdit} from './item-readability.mjs'

const draft = JSON.parse(readFileSync(new URL('../../../knowledge/item-briefs/guide-45.json', import.meta.url)))
test('확인표 문장을 쉽게 고칠 수 있다', () => {
  const copy = structuredClone(draft)
  copy.checks[2] = '동전과 열쇠가 없는 칸에 따로 넣었나요?'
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
