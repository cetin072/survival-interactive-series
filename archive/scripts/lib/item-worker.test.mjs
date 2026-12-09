import test from 'node:test'
import assert from 'node:assert/strict'
import { readBriefs, verifyBriefs } from './item-worker.mjs'

test('two clear sentences suffice without dropping linked evidence', () => {
  const briefs = readBriefs()
  const section = briefs.find(b => b.id === 'guide-25').sections[0]
  section.blocks.splice(1, 1)
  assert.equal(section.blocks.length, 2)
  assert.doesNotThrow(() => verifyBriefs(briefs))
})

test('an unlinked direct instruction still does not pass', () => {
  const briefs = readBriefs()
  const section = briefs.find(b => b.id === 'guide-25').sections[0]
  section.blocks[1].text = '양치에 쓸 물도 준비하세요.'
  assert.throws(() => verifyBriefs(briefs), /직접 행동 지시는 근거 연결/)
})
