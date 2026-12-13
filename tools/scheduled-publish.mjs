import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const MARKER = /<!--\s*scheduled-publish:\s*date=(\d{4}-\d{2}-\d{2})\s+sha=([0-9a-f]{40})\s*-->/i
const DATE_DIR = /^\d{4}-\d{2}-\d{2}$/
const CAMPAIGN_END_KST = '2027-02-28'
const CONTENT_DIR = join('archive', 'content', 'barodaebi')

export function kstDateString(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const get = type => parts.find(p => p.type === type).value
  return `${get('year')}-${get('month')}-${get('day')}`
}

export function kstWeekday(now = new Date()) {
  const wd = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Seoul', weekday: 'short' }).format(now)
  return { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[wd]
}

export function parseScheduleMarker(body) {
  if (!body || typeof body !== 'string') return null
  const match = body.match(MARKER)
  if (!match) return null
  return { date: match[1], sha: match[2].toLowerCase() }
}

export function alreadyPublishedToday({ closedPrs = [], updates = [], pillarGuidesSource = '', todayKst }) {
  if (closedPrs.some(pr => pr.merged_at && parseScheduleMarker(pr.body) && kstDateString(new Date(pr.merged_at)) === todayKst)) {
    return 'scheduled PR already merged today'
  }
  if (Array.isArray(updates) && updates.some(entry => entry?.date === todayKst)) {
    return `updates.json already has a ${todayKst} entry`
  }
  if (pillarGuidesSource.includes(`published_at: '${todayKst}'`) || pillarGuidesSource.includes(`"published_at": "${todayKst}"`)) {
    return `pillar-guides.mjs already has a ${todayKst} publication`
  }
  return null
}

export function pickNextCandidate(openPrs, todayKst) {
  const due = []
  const skipped = []
  for (const pr of openPrs) {
    if (pr.draft) continue
    const marker = parseScheduleMarker(pr.body)
    if (!marker || marker.date > todayKst) continue
    const headSha = (pr.head?.sha || '').toLowerCase()
    if (headSha !== marker.sha) {
      skipped.push({ number: pr.number, reason: `SHA mismatch (approved=${marker.sha.slice(0, 7)}, head=${headSha.slice(0, 7)})` })
      continue
    }
    due.push({ pr, marker })
  }
  due.sort((a, b) => a.marker.date.localeCompare(b.marker.date) || a.pr.number - b.pr.number)
  return { candidate: due[0] || null, skipped }
}

export function pickNextQueuedGuide(queueRoot, todayKst) {
  if (!existsSync(queueRoot)) return { due: null, totalPending: 0 }
  const all = []
  for (const dateEntry of readdirSync(queueRoot, { withFileTypes: true })) {
    if (!dateEntry.isDirectory() || !DATE_DIR.test(dateEntry.name)) continue
    const datePath = join(queueRoot, dateEntry.name)
    for (const slugEntry of readdirSync(datePath, { withFileTypes: true })) {
      if (!slugEntry.isDirectory()) continue
      const dir = join(datePath, slugEntry.name)
      const guidePath = join(dir, 'guide.json')
      if (!existsSync(guidePath)) continue
      const data = JSON.parse(readFileSync(guidePath, 'utf8'))
      all.push({ date: dateEntry.name, slug: slugEntry.name, dir, guidePath, data })
    }
  }
  all.sort((a, b) => a.date.localeCompare(b.date) || a.slug.localeCompare(b.slug))
  const due = all.find(item => item.date <= todayKst) || null
  return { due, totalPending: all.length }
}

export function validateQueuedGuide(data, existingPillarSource = '') {
  const errors = []
  if (!data || typeof data !== 'object') return ['guide.json must be an object']
  for (const key of ['id', 'slug', 'category', 'icon', 'caption', 'seoTitle']) {
    if (typeof data[key] !== 'string' || !data[key].trim()) errors.push(`missing string field: ${key}`)
  }
  if (data.slug && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(data.slug)) {
    errors.push(`invalid slug: ${data.slug}`)
  }
  if (!Array.isArray(data.related_brief_ids) || data.related_brief_ids.length < 2) {
    errors.push('related_brief_ids must have at least 2 entries')
  }
  const g = data.guide
  if (!g || typeof g !== 'object') {
    errors.push('missing guide object')
  } else {
    if (typeof g.title !== 'string' || !g.title.trim()) errors.push('missing guide.title')
    if (!Array.isArray(g.intro) || !g.intro.length) errors.push('missing guide.intro')
    if (!Array.isArray(g.visuals) || !g.visuals.length) errors.push('missing guide.visuals')
    if (!Array.isArray(g.checks) || g.checks.length < 3) errors.push('guide.checks must have at least 3 items')
    if (!Array.isArray(g.sources) || !g.sources.length) errors.push('guide.sources must have at least 1 official source')
    if (!Array.isArray(g.sections) || g.sections.length < 2) errors.push('guide.sections must have at least 2 sections')
  }
  if (existingPillarSource) {
    if (data.id && (existingPillarSource.includes(`id: '${data.id}'`) || existingPillarSource.includes(`"id": "${data.id}"`))) {
      errors.push(`duplicate id in pillar-guides.mjs: ${data.id}`)
    }
    if (data.slug && (existingPillarSource.includes(`slug: '${data.slug}'`) || existingPillarSource.includes(`"slug": "${data.slug}"`))) {
      errors.push(`duplicate slug in pillar-guides.mjs: ${data.slug}`)
    }
  }
  return errors
}

function indentBlock(jsonText, spaces = 2) {
  const pad = ' '.repeat(spaces)
  return jsonText.split('\n').map(line => pad + line).join('\n')
}

export function applyQueuedGuide(repoRoot, item, publishDateKst) {
  const { dir, data } = item
  const contentRoot = join(repoRoot, CONTENT_DIR)
  const pillarsPath = join(contentRoot, 'pillar-guides.mjs')
  const topicsPath = join(contentRoot, 'home-topics.mjs')
  const updatesPath = join(contentRoot, 'updates.json')

  const pillarsBefore = readFileSync(pillarsPath, 'utf8').replaceAll('\r\n', '\n')
  const errors = validateQueuedGuide(data, pillarsBefore)
  if (errors.length) {
    throw new Error(`Invalid queued guide (${item.date}/${item.slug}): ${errors.join('; ')}`)
  }

  // 1. Append normalized entry to archive/content/barodaebi/pillar-guides.mjs
  const entry = {
    id: data.id,
    slug: data.slug,
    category: data.category,
    icon: data.icon,
    published_at: publishDateKst,
    updated_at: publishDateKst,
    source_checked_at: data.source_checked_at || data.guide.sourceCheckedAt || publishDateKst,
    caption: data.caption,
    seoTitle: data.seoTitle,
    related_brief_ids: data.related_brief_ids,
    aliases: Array.isArray(data.aliases) ? data.aliases : [],
    guide: {
      ...data.guide,
      icon: data.guide.icon || data.icon,
      ogImage: data.guide.ogImage ?? null,
      modified: publishDateKst,
      sourceCheckedAt: data.guide.sourceCheckedAt || data.source_checked_at || publishDateKst,
    },
  }

  const trimmed = pillarsBefore.trimEnd()
  if (!trimmed.endsWith(']')) {
    throw new Error('pillar-guides.mjs does not end with closing array bracket ]')
  }
  const serializedEntry = indentBlock(JSON.stringify(entry, null, 2), 2)
  const bodyBeforeClose = trimmed.slice(0, -1).trimEnd()
  const needsComma = !bodyBeforeClose.endsWith('[') && !bodyBeforeClose.endsWith(',')
  const pillarsNext = `${bodyBeforeClose}${needsComma ? ',' : ''}\n${serializedEntry},\n]\n`
  writeFileSync(pillarsPath, pillarsNext, 'utf8')

  // 2. Optionally add home-topics.mjs chip if homeTopic.label is provided
  if (data.homeTopic?.label && existsSync(topicsPath)) {
    const topicsBefore = readFileSync(topicsPath, 'utf8').replaceAll('\r\n', '\n')
    if (!topicsBefore.includes(`article:'${data.id}'`) && !topicsBefore.includes(`article: '${data.id}'`)) {
      const chipLine = `  { label:'${data.homeTopic.label.replaceAll("'", "\\'")}', article:'${data.id}' },`
      const topicsNext = topicsBefore.replace(/(\[\n)/, `$1${chipLine}\n`)
      writeFileSync(topicsPath, topicsNext, 'utf8')
    }
  }

  // 3. Prepend single-article entry to archive/content/barodaebi/updates.json
  const updatesBefore = JSON.parse(readFileSync(updatesPath, 'utf8'))
  const href = `/knowledge/${data.slug}/`
  const updateEntry = {
    date: publishDateKst,
    title: data.updateTitle || `${data.guide.title.replace(/\?$/, '')} 글을 추가했어요.`,
    description: data.updateDescription || data.caption,
    links: [[href, data.updateLinkLabel || data.homeTopic?.label || data.seoTitle.split(':')[0].trim()]],
  }
  const updatesNext = [updateEntry, ...updatesBefore.filter(u => !JSON.stringify(u.links || []).includes(href))]
  writeFileSync(updatesPath, JSON.stringify(updatesNext, null, 2) + '\n', 'utf8')

  // 4. Remove consumed queue folder (and parent date folder if empty)
  rmSync(dir, { recursive: true, force: true })
  const dateParent = resolve(dir, '..')
  if (existsSync(dateParent) && readdirSync(dateParent).length === 0) {
    rmSync(dateParent, { recursive: true, force: true })
  }

  return { href, id: data.id, title: data.guide.title }
}

async function gh(token, repo, path, { method = 'GET', body } = {}) {
  const res = await fetch(`https://api.github.com/repos/${repo}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (res.status === 204) return null
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`GitHub API ${method} ${path} failed (${res.status}): ${data.message || JSON.stringify(data)}`)
  return data
}

async function ensureNoticeIssue(token, repo, title, body) {
  const openIssues = await gh(token, repo, '/issues?state=open&per_page=50')
  if (openIssues.some(i => !i.pull_request && i.title === title)) return
  await gh(token, repo, '/issues', { method: 'POST', body: { title, body } })
  console.log(`Created notification issue: ${title}`)
}

async function run() {
  const token = process.env.GITHUB_TOKEN
  const repo = process.env.GITHUB_REPOSITORY
  const dryRun = process.env.DRY_RUN === 'true' || process.env.DRY_RUN === '1'
  if (!token || !repo) throw new Error('GITHUB_TOKEN and GITHUB_REPOSITORY are required.')

  const now = new Date()
  const todayKst = kstDateString(now)
  const weekdayKst = kstWeekday(now)
  const repoRoot = resolve(fileURLToPath(new URL('..', import.meta.url)))
  console.log(`Barodaebi scheduled publish check for ${repo} (KST date: ${todayKst}, dryRun: ${dryRun})`)

  if (todayKst >= CAMPAIGN_END_KST && !dryRun) {
    await ensureNoticeIssue(
      token,
      repo,
      '[바로대비 자동발행 종료 안내] 2027년 2월 말 1차 발행 캠페인 완료',
      `바로대비 1차 자동발행 목표 기간(${CAMPAIGN_END_KST})에 도달했습니다.\n\n- 3월 이후 안정기(주 1~2편 + 기존 글 리프레시 중심)로 전환할지 T3 Code에서 결정해 주세요.\n- 자동발행을 멈추려면 \`.github/workflows/barodaebi-scheduled-publish.yml\`을 비활성화하거나 \`tools/scheduled-guides/\` 대기 큐를 비워두면 됩니다.`
    )
  }

  const recentClosed = await gh(token, repo, '/pulls?state=closed&base=main&sort=updated&direction=desc&per_page=30')
  const updates = JSON.parse(readFileSync(join(repoRoot, CONTENT_DIR, 'updates.json'), 'utf8'))
  const pillarGuidesSource = readFileSync(join(repoRoot, CONTENT_DIR, 'pillar-guides.mjs'), 'utf8')
  const todayGuard = alreadyPublishedToday({ closedPrs: recentClosed, updates, pillarGuidesSource, todayKst })
  if (todayGuard) {
    console.log(`SKIP: ${todayGuard}. Enforcing 1-per-day limit.`)
    return
  }

  // Priority 1: Approved scheduled PRs with <!-- scheduled-publish: date=... sha=... -->
  const openPrs = await gh(token, repo, '/pulls?state=open&base=main&per_page=50')
  const { candidate, skipped } = pickNextCandidate(openPrs, todayKst)
  for (const item of skipped) {
    console.log(`SKIP PR #${item.number}: ${item.reason} — requires re-review and updated approval SHA.`)
  }
  if (candidate) {
    const { pr, marker } = candidate
    const detail = await gh(token, repo, `/pulls/${pr.number}`)
    if (detail.mergeable === false) {
      console.log(`SKIP PR #${pr.number}: merge conflict detected (mergeable_state=${detail.mergeable_state}).`)
      return
    }
    const checks = await gh(token, repo, `/commits/${marker.sha}/check-runs`)
    const buildRuns = (checks.check_runs || []).filter(r => r.name === 'build')
    const buildPassed = buildRuns.some(r => r.status === 'completed' && r.conclusion === 'success')
    if (!buildPassed) {
      console.log(`SKIP PR #${pr.number}: 'build' check has not succeeded on approved SHA ${marker.sha.slice(0, 7)}.`)
      return
    }
    if (dryRun) {
      console.log(`DRY RUN: Would merge PR #${pr.number} (${pr.title}) at approved SHA ${marker.sha.slice(0, 7)} and dispatch barodaebi-indexnow.yml.`)
      return
    }
    const merged = await gh(token, repo, `/pulls/${pr.number}/merge`, {
      method: 'PUT',
      body: { merge_method: 'merge', sha: marker.sha },
    })
    console.log(`Merged PR #${pr.number} (${pr.title}) -> ${merged.sha}`)
    await gh(token, repo, '/actions/workflows/barodaebi-indexnow.yml/dispatches', { method: 'POST', body: { ref: 'main' } })
    console.log('Dispatched barodaebi-indexnow.yml workflow on main.')
    return
  }

  // Priority 2: Conflict-free tools/scheduled-guides/YYYY-MM-DD/<slug>/guide.json queue
  const queueRoot = join(repoRoot, 'tools', 'scheduled-guides')
  const { due, totalPending } = pickNextQueuedGuide(queueRoot, todayKst)
  if (!due) {
    console.log(`No due queued guides (pending future guides: ${totalPending}).`)
    if (totalPending === 0 && [1, 3, 5].includes(weekdayKst) && todayKst < CAMPAIGN_END_KST && !dryRun) {
      await ensureNoticeIssue(
        token,
        repo,
        '[바로대비 자동발행 대기 큐 비어있음] 다음 주 글 3편 적재 필요',
        `${todayKst} (KST) 기준 \`tools/scheduled-guides/\`에 대기 중인 예약 글이 없습니다.\n\n주말에 T3 Code를 켜서 다음 주 월·수·금 3편을 작성·교차검수해 적재해 주세요.`
      )
    }
    return
  }

  if (dryRun) {
    const validationErrors = validateQueuedGuide(due.data, pillarGuidesSource)
    if (validationErrors.length) {
      throw new Error(`DRY RUN validation failed for ${due.date}/${due.slug}: ${validationErrors.join('; ')}`)
    }
    console.log(`DRY RUN: Would publish queued guide ${due.date}/${due.slug} (${due.data.id} · ${due.data.guide.title}).`)
    return
  }

  const published = applyQueuedGuide(repoRoot, due, todayKst)
  execFileSync('npm', ['run', 'build', '--prefix', 'archive/web'], { cwd: repoRoot, stdio: 'inherit' })
  execFileSync('node', ['--test', 'tools/scheduled-publish.test.mjs'], { cwd: repoRoot, stdio: 'inherit' })

  execFileSync('git', ['config', 'user.name', 'github-actions[bot]'], { cwd: repoRoot, stdio: 'inherit' })
  execFileSync('git', ['config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com'], { cwd: repoRoot, stdio: 'inherit' })
  execFileSync('git', ['add', '-A'], { cwd: repoRoot, stdio: 'inherit' })
  execFileSync('git', ['commit', '-m', `content(barodaebi): 예약 발행 ${published.id} ${published.title}`], { cwd: repoRoot, stdio: 'inherit' })
  execFileSync('git', ['push', 'origin', 'HEAD:main'], { cwd: repoRoot, stdio: 'inherit' })
  await gh(token, repo, '/actions/workflows/barodaebi-indexnow.yml/dispatches', { method: 'POST', body: { ref: 'main' } })
  console.log(`Published queued guide ${published.id} (${published.href}) and dispatched barodaebi-indexnow.yml on main.`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await run()
}
