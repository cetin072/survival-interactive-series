import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  kstDateString,
  kstWeekday,
  parseScheduleMarker,
  alreadyPublishedToday,
  pickNextCandidate,
  pickNextQueuedGuide,
  validateQueuedGuide,
  applyQueuedGuide,
} from './scheduled-publish.mjs'

function sampleGuide(overrides = {}) {
  return {
    id: 'P-010',
    slug: 'water-outage-guide',
    category: 'life',
    icon: 'droplets',
    caption: '단수 때 비상 식수와 위생 관리 순서를 정리해요.',
    seoTitle: '아파트 단수 대처 방법: 비상 식수 확보와 변기·위생 관리',
    related_brief_ids: ['K-014', 'P-001', 'K-002'],
    aliases: ['단수 대처', '아파트 단수'],
    source_checked_at: '2026-12-12',
    homeTopic: { label: '단수' },
    updateTitle: '아파트 단수 대처 글을 추가했어요.',
    updateDescription: '비상 식수 확보와 위생 관리 방법을 공식 자료 기준으로 정리했어요.',
    updateLinkLabel: '단수 대처',
    guide: {
      icon: 'droplets',
      ogImage: null,
      sourceCheckedAt: '2026-12-12',
      title: '갑자기 단수가 되면 물과 위생은 어떻게 관리할까요?',
      detailSummary: '단수 안내가 나오면 마실 물과 생활용수를 나눠 받아 둬요.',
      intro: ['단수가 예고되면 마실 물부터 깨끗한 용기에 받아 둬요.'],
      visuals: [
        {
          type: 'facts',
          title: '단수 때 먼저 확인할 것',
          rows: [
            { icon: 'bag', label: '식수', text: '마실 물은 뚜껑 있는 용기에 따로 보관해요' },
            { icon: 'building', label: '생활용수', text: '욕조나 대야에 청소·변기용 물을 받아 둬요' },
            { icon: 'calendar', label: '복구 후', text: '처음 나오는 탁한 물은 흘려보낸 뒤 써요' },
          ],
        },
        { type: 'checklist', title: '지금 확인할 것', rows: [{ check: 0 }, { check: 1 }, { check: 2 }] },
      ],
      checks: [
        '마실 물과 생활용수를 서로 다른 용기에 나눠 받아요.',
        '수도꼭지가 잠겨 있는지 확인해 복구 시 넘침을 막아요.',
        '생존가방에 둔 비상 생수 수량과 기한을 확인해요.',
      ],
      sources: [
        { title: '행정안전부 국민안전24 · 비상대비 국민행동요령', url: 'https://www.safekorea.go.kr/safekorea-kor/acts/nacts/action-guide.do?category=stateOfEmergency' },
      ],
      sections: [
        ['단수 전 무엇부터 준비할까요?', '깨끗한 용기에 마실 물을 먼저 받아요. 생존가방 앱에 생수 수량을 기록해 둬요.'],
        ['복구된 뒤에는 어떻게 확인할까요?', '수도꼭지를 천천히 열어 맑은 물이 나올 때까지 흘려보내요.'],
      ],
    },
    ...overrides,
  }
}

test('KST date and weekday helpers handle UTC boundary accurately', () => {
  const utc = new Date('2026-12-13T15:30:00Z') // 2026-12-14 00:30 KST (Monday)
  assert.equal(kstDateString(utc), '2026-12-14')
  assert.equal(kstWeekday(utc), 1)
})

test('parseScheduleMarker and pickNextCandidate enforce approved SHA and due date', () => {
  const sha = 'a'.repeat(40)
  assert.deepEqual(parseScheduleMarker(`body\n<!-- scheduled-publish: date=2026-12-14 sha=${sha} -->`), {
    date: '2026-12-14',
    sha,
  })
  const openPrs = [
    { number: 1, draft: false, head: { sha: 'b'.repeat(40) }, body: `<!-- scheduled-publish: date=2026-12-14 sha=${sha} -->` },
    { number: 2, draft: false, head: { sha }, body: `<!-- scheduled-publish: date=2026-12-16 sha=${sha} -->` },
    { number: 3, draft: false, head: { sha }, body: `<!-- scheduled-publish: date=2026-12-14 sha=${sha} -->` },
  ]
  const res = pickNextCandidate(openPrs, '2026-12-14')
  assert.equal(res.candidate.pr.number, 3)
  assert.equal(res.skipped.length, 1)
  assert.equal(res.skipped[0].number, 1)
})

test('alreadyPublishedToday enforces 1-per-day limit across updates, pillar-guides, and PRs', () => {
  assert.ok(alreadyPublishedToday({ updates: [{ date: '2026-12-14' }], todayKst: '2026-12-14' }))
  assert.ok(alreadyPublishedToday({ pillarGuidesSource: "published_at: '2026-12-14'", todayKst: '2026-12-14' }))
  assert.equal(alreadyPublishedToday({ updates: [{ date: '2026-12-12' }], pillarGuidesSource: "published_at: '2026-12-08'", todayKst: '2026-12-14' }), null)
})

test('pickNextQueuedGuide returns oldest due guide and skips future dates', () => {
  const root = mkdtempSync(join(tmpdir(), 'barodaebi-queue-'))
  try {
    mkdirSync(join(root, '2026-12-16', 'future-guide'), { recursive: true })
    writeFileSync(join(root, '2026-12-16', 'future-guide', 'guide.json'), JSON.stringify(sampleGuide({ id: 'P-011', slug: 'future-guide' })))
    mkdirSync(join(root, '2026-12-14', 'due-guide'), { recursive: true })
    writeFileSync(join(root, '2026-12-14', 'due-guide', 'guide.json'), JSON.stringify(sampleGuide({ id: 'P-010', slug: 'due-guide' })))

    const picked = pickNextQueuedGuide(root, '2026-12-14')
    assert.equal(picked.totalPending, 2)
    assert.equal(picked.due.slug, 'due-guide')
    assert.equal(pickNextQueuedGuide(root, '2026-12-13').due, null)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('validateQueuedGuide catches duplicates and invalid shapes', () => {
  assert.deepEqual(validateQueuedGuide(sampleGuide(), ''), [])
  const dupErrors = validateQueuedGuide(sampleGuide(), "id: 'P-010', slug: 'water-outage-guide'")
  assert.equal(dupErrors.length, 2)
})

test('applyQueuedGuide updates pillar-guides, home-topics, updates.json and cleans queue', async () => {
  const root = mkdtempSync(join(tmpdir(), 'barodaebi-apply-'))
  try {
    const contentDir = join(root, 'archive', 'content', 'barodaebi')
    mkdirSync(contentDir, { recursive: true })
    writeFileSync(
      join(contentDir, 'pillar-guides.mjs'),
      "export const pillarGuides = [\n  {\n    id: 'P-001',\n    slug: 'survival-bag-checklist',\n    published_at: '2026-12-08',\n  },\n]\n",
      'utf8'
    )
    writeFileSync(
      join(contentDir, 'home-topics.mjs'),
      "export const homeTopics = [\n  { label:'생존가방', article:'P-001' },\n]\n",
      'utf8'
    )
    writeFileSync(
      join(contentDir, 'updates.json'),
      JSON.stringify([{ date: '2026-12-08', title: '기존 글', links: [['/knowledge/survival-bag-checklist/', '생존가방']] }], null, 2) + '\n',
      'utf8'
    )

    const queueRoot = join(root, 'tools', 'scheduled-guides')
    const dueDir = join(queueRoot, '2026-12-14', 'water-outage-guide')
    const futureDir = join(queueRoot, '2026-12-16', 'future-guide')
    mkdirSync(dueDir, { recursive: true })
    mkdirSync(futureDir, { recursive: true })
    writeFileSync(join(dueDir, 'guide.json'), JSON.stringify(sampleGuide(), null, 2))
    writeFileSync(join(futureDir, 'guide.json'), JSON.stringify(sampleGuide({ id: 'P-011', slug: 'future-guide' }), null, 2))

    const { due } = pickNextQueuedGuide(queueRoot, '2026-12-14')
    const res = applyQueuedGuide(root, due, '2026-12-14')
    assert.equal(res.href, '/knowledge/water-outage-guide/')

    const { pillarGuides } = await import(pathToFileURL(join(contentDir, 'pillar-guides.mjs')).href)
    assert.deepEqual(pillarGuides.map(g => g.id), ['P-001', 'P-010'])
    assert.equal(pillarGuides[1].published_at, '2026-12-14')
    assert.equal(pillarGuides[1].guide.modified, '2026-12-14')

    const topicsText = readFileSync(join(contentDir, 'home-topics.mjs'), 'utf8')
    assert.ok(topicsText.includes("article:'P-010'"))

    const updates = JSON.parse(readFileSync(join(contentDir, 'updates.json'), 'utf8'))
    assert.equal(updates[0].date, '2026-12-14')
    assert.equal(updates[0].links[0][0], '/knowledge/water-outage-guide/')
    assert.equal(updates.length, 2)

    assert.equal(existsSync(dueDir), false)
    assert.equal(existsSync(join(queueRoot, '2026-12-14')), false)
    assert.equal(existsSync(futureDir), true)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
