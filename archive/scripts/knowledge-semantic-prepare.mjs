import automationConfig from '../../knowledge/automation/config.json' with { type: 'json' }
import { verifyPins } from './lib/knowledge-semantic-pins.mjs'
import { createHash } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { loadKnowledge } from './lib/knowledge-content.mjs'
import { publicKnowledgeInventory, scanKnowledge } from './lib/knowledge-scan.mjs'
import { backfillDue, validateRuntimeState } from './lib/knowledge-worker-runtime.mjs'
import {
  buildSemanticContext, chapterHash, hashPolicyBytes, makeWorkKey, nextBriefId,
  postSupabaseRpc, reservedCandidateId, selectBackfillChapter,
} from './lib/knowledge-semantic-jobs.mjs'

export const repository = 'cetin072/survival-interactive-series'
const root = resolve(import.meta.dirname, '../..')
const json = (value) => JSON.stringify(value)
const sha = (value) => createHash('sha256').update(value).digest('hex')

export function planSemanticPreparation({ activeJobs, handledJobs = [], scanner, experienceChoice, backfillIsDue, backfillChoice, legacyBlocker }) {
  handledJobs = [...handledJobs, ...(activeJobs ?? []).filter((job) => job.status === 'HUMAN_REVIEW')]
  if (handledJobs.some((job) => job.recovery_available !== false && job.status === 'BLOCKED' && job.blocker_code === 'MAIN_MOVED_REVALIDATION_REQUIRED'
    && job.blocker_stage === 'PR_RECONCILE' && ['HUMAN_REVIEW', 'BRIEF_READY'].includes(job.result_decision))) {
    return { decision: 'NOOP', code: 'ACTIVE_RECOVERABLE_JOB_EXISTS' }
  }
  if (Array.isArray(activeJobs) && activeJobs.some((job) => !['HUMAN_REVIEW', 'HOLD', 'PUBLISHED'].includes(job.status)
    && !(job.status === 'BLOCKED' && job.recovery_available === false))) return { decision: 'NOOP', code: 'ACTIVE_SEMANTIC_JOB_EXISTS' }
  if (legacyBlocker) return { decision: 'BLOCKED', code: legacyBlocker }
  const changed = (scanner?.sources ?? []).find((source) => source.status === 'SOURCE_CHANGED_RESCAN_REQUIRED')
  if (changed) return { decision: 'BLOCKED', code: 'SOURCE_CHANGED_RESCAN_REQUIRED', source: changed }
  const handled = new Set(handledJobs.filter((job) => job.job_type === 'FRESH_BRIEF' && job.source_kind === 'PUBLIC_ARCHIVE')
    .map((job) => `${job.source_ref}:${job.source_sha256}`))
  const fresh = [...(scanner?.sources ?? [])]
    .filter((source) => source.status === 'PENDING' && !handled.has(`${source.source_manifest_ref}:${source.source_manifest_sha256}`))
    .sort((a, b) => a.source_manifest_ref.localeCompare(b.source_manifest_ref))[0]
  if (fresh) return { decision: 'FRESH', source: fresh }
  if (experienceChoice) return { decision: 'EXPERIENCE_SEED', source: experienceChoice }
  if (!backfillIsDue) return { decision: 'NOOP', code: 'NO_FRESH_BACKFILL_NOT_DUE' }
  if (!backfillChoice) return { decision: 'NOOP', code: 'NO_UNREVIEWED_BACKFILL_SOURCE' }
  return { decision: 'BACKFILL', source: backfillChoice }
}

function ghJson(args) {
  return JSON.parse(execFileSync('gh', args, { cwd: root, encoding: 'utf8' }))
}

export function detectLegacyWorkerBlocker({ openPrs, branchRows, baseRef = 'origin/main', cwd = root }) {
  const prefix = 'knowledge/worker/'
  const semanticPrefix = 'knowledge/worker/semantic-'
  const isLegacyWorkerRef = (name) => typeof name === 'string' && name.startsWith(prefix) && !name.startsWith(semanticPrefix)
  const open = openPrs.filter((pr) => pr.state === 'OPEN' && isLegacyWorkerRef(pr.headRefName ?? ''))
  if (open.length) return `LEGACY_WORKER_PR_OPEN:${open[0].number}`
  for (const branch of branchRows) {
    if (!isLegacyWorkerRef(branch.name)) continue
    const ref = `refs/remotes/origin/${branch.name}`
    try {
      execFileSync('git', ['merge-base', '--is-ancestor', ref, baseRef], { cwd, stdio: 'ignore' })
    } catch {
      const changed = execFileSync('git', ['diff', '--name-only', `${baseRef}...${ref}`], { cwd, encoding: 'utf8' }).split(/\r?\n/).filter(Boolean)
      if (!changed.length) continue
      try {
        execFileSync('git', ['diff', '--quiet', baseRef, ref, '--', ...changed], { cwd, stdio: 'ignore' })
      } catch (difference) {
        if (difference.status === 1) return `LEGACY_WORKER_BRANCH_UNMERGED:${branch.name}`
        throw difference
      }
    }
  }
  return null
}

async function supabase(name, args) {
  return postSupabaseRpc({
    projectUrl: process.env.ARCHIVE_SUPABASE_URL,
    serviceRoleKey: process.env.ARCHIVE_SUPABASE_SERVICE_ROLE_KEY,
    name, args,
  })
}

async function recordPrep(status, stage, fields = {}) {
  return supabase('archive_knowledge_semantic_job_record_prep', {
    p_status: status,
    p_stage: stage,
    p_blocker_code: fields.blockerCode ?? null,
    p_source_ref: fields.sourceRef ?? null,
    p_source_sha256: fields.sourceSha256 ?? null,
    p_main_sha: fields.mainSha ?? null,
    p_backfill_work_key: fields.backfillWorkKey ?? null,
  })
}

export async function legacyWorkerBlocker() {
  const openPrs = ghJson(['pr', 'list', '--state', 'open', '--json', 'number,state,headRefName'])
  const names = execFileSync('git', ['ls-remote', '--heads', 'origin', 'knowledge/worker/*'], { cwd: root, encoding: 'utf8' })
    .split(/\r?\n/).filter(Boolean).map((line) => ({ sha: line.split(/\s+/)[0], name: line.split(/refs\/heads\//)[1] }))
  for (const branch of names) {
    if (!branch.name || !/^[A-Za-z0-9._/-]+$/.test(branch.name)) continue
    const localRef = `refs/remotes/origin/${branch.name}`
    execFileSync('git', ['fetch', '--quiet', 'origin', `+refs/heads/${branch.name}:${localRef}`], { cwd: root, stdio: 'ignore' })
  }
  return detectLegacyWorkerBlocker({ openPrs, branchRows: names })
}

export function policyPin(policyBytes, configBytes, editorialBytes, policy, config) {
  const digest = hashPolicyBytes(policyBytes, configBytes, editorialBytes)
  return {
    version: 'knowledge-c3-policy-v1',
    sha256: digest,
    publication_mode: config.publication_mode,
    auto_publish_enabled: config.auto_publish_enabled,
    editorial_spec_ref: policy.editorial_spec_ref,
    minimum_authoritative_sources: policy.research_policy.minimum_authoritative_sources_per_brief,
  }
}

const readerChronicleDirectory = /^C(\d{2,})-[A-Z0-9-]+$/

export async function discoverReaderBookRefs({ base = root } = {}) {
  const storiesRoot = join(base, 'archive/content/stories')
  const entries = (await readdir(storiesRoot, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory() && readerChronicleDirectory.test(entry.name))
    .sort((a, b) => {
      const aNumber = Number(readerChronicleDirectory.exec(a.name)?.[1] ?? 0)
      const bNumber = Number(readerChronicleDirectory.exec(b.name)?.[1] ?? 0)
      return bNumber - aNumber || b.name.localeCompare(a.name)
    })
  const refs = []
  for (const entry of entries) {
    const readerBookRef = `archive/content/stories/${entry.name}/BOOK.json`
    const bytes = await readFile(join(base, readerBookRef)).catch((error) => {
      if (error.code === 'ENOENT') return null
      throw error
    })
    if (!bytes) continue
    let book
    try { book = JSON.parse(bytes.toString('utf8')) } catch { throw new Error('PREP_READER_BOOK_INVALID') }
    if (book?.chronicleId !== entry.name || !Array.isArray(book.chapters)) throw new Error('PREP_READER_BOOK_INVALID')
    if (!book.chapters.some((chapter) => chapter?.sourceKind === 'VERIFIED_GM_NARRATIVE' && chapter.body?.trim())) continue
    refs.push(readerBookRef)
  }
  return refs
}

async function publicReaderBackfillChoice(data, runtimeState, bookRefs) {
  const reviewedWorkKeys = runtimeState.backfill.reviewed_items.map((item) => item.work_key)
  for (const readerBookRef of bookRefs) {
    if (!/^archive\/content\/stories\/C\d{2}-[A-Z0-9-]+\/BOOK\.json$/.test(readerBookRef)) throw new Error('PREP_READER_BOOK_REF_INVALID')
    const bookBytes = await readFile(join(root, readerBookRef))
    const book = JSON.parse(bookBytes.toString('utf8'))
    const choice = selectBackfillChapter({
      book,
      readerBookRef,
      candidates: data.candidates,
      reviewedWorkKeys,
    })
    if (!choice) continue
    const chapter = choice.chapter
    return {
      jobType: 'BACKFILL_BRIEF',
      sourceKind: 'PUBLIC_READER',
      sourceRef: choice.sourceRef,
      sourceSha256: choice.chapterSha,
      workKey: choice.workKey,
      chapterId: chapter.id,
      chapterSha256: choice.chapterSha,
      readerBookRef,
      readerBookSha256: sha(bookBytes),
      refs: chapter.sourceRefs,
      hashes: chapter.sourceHashes,
      excerpt: chapter.body,
      existingCandidate: choice.existingCandidate,
    }
  }
  return null
}

export async function selectExperienceSeed({ base = root, handledJobs = [] } = {}) {
  const dir = join(base, 'knowledge/content/experience-seeds')
  const handledRefs = new Set(handledJobs.filter((job) => job.source_kind === 'USER_REPORTED_EXPERIENCE').map((job) => job.source_ref))
  const choices = []
  for (const name of (await readdir(dir)).filter((item) => item.endsWith('.json')).sort()) {
    const sourceRef = 'knowledge/content/experience-seeds/' + name
    if (handledRefs.has(sourceRef)) continue
    const bytes = await readFile(join(base, sourceRef))
    const seed = JSON.parse(bytes.toString('utf8'))
    if (seed.version !== 'knowledge-experience-seed-v1' || !/^EX-[0-9]{3,}$/.test(seed.id) || !name.startsWith(seed.id + '-')
      || seed.source_kind !== 'USER_REPORTED_EXPERIENCE' || !seed.question?.primary || !Array.isArray(seed.experience?.sequence)
      || !/^\d{4}-\d{2}-\d{2}$/.test(seed.recorded_at_kst ?? '')) throw new Error('EXPERIENCE_SEED_INVALID')
    if (seed.status !== 'RESEARCH_REQUIRED') continue
    const sourceSha256 = sha(Buffer.from(bytes.toString('utf8').replace(/\r\n/g, '\n'), 'utf8'))
    const workKey = makeWorkKey({ sourceKind: 'USER_REPORTED_EXPERIENCE', sourceRef, sourceSha256 })
    choices.push({
      jobType: 'FRESH_BRIEF', sourceKind: 'USER_REPORTED_EXPERIENCE', sourceRef, sourceSha256, workKey,
      refs: [], hashes: [], excerpt: JSON.stringify({
        id: seed.id, experience: { sequence: seed.experience.sequence, decision_shift: seed.experience.decision_shift, reported_cause: seed.experience.reported_cause }, question: seed.question,
        knowledge_to_verify: seed.knowledge_to_verify,
        provenance_rule: 'Experience is question provenance only; external official sources support reality claims.',
      }),
      recordedAt: seed.recorded_at_kst, seedId: seed.id,
    })
  }
  return choices.sort((a, b) => a.recordedAt.localeCompare(b.recordedAt) || a.seedId.localeCompare(b.seedId))[0] ?? null
}

async function freshChoice(source) {
  const manifestBytes = await readFile(join(root, source.source_manifest_ref))
  if (sha(manifestBytes) !== source.source_manifest_sha256) throw new Error('PREP_FRESH_SOURCE_HASH_CHANGED')
  const excerpts = []
  for (const part of source.parts) {
    const bytes = await readFile(join(root, part.ref))
    if (sha(bytes) !== part.sha256) throw new Error('PREP_ARCHIVE_PART_HASH_CHANGED')
    // The inventory contract has already approved this PUBLIC_ARCHIVE source.
    // Share GM narrative blocks only; player blocks and repository metadata stay out of worker context.
    const { extractPublicGmText } = await import('./lib/knowledge-semantic-jobs.mjs')
    excerpts.push(extractPublicGmText(bytes.toString('utf8'), 2200))
  }
  return {
    jobType: 'FRESH_BRIEF', sourceKind: 'PUBLIC_ARCHIVE',
    sourceRef: source.source_manifest_ref, sourceSha256: source.source_manifest_sha256,
    workKey: makeWorkKey({ sourceKind: 'PUBLIC_ARCHIVE', sourceRef: source.source_manifest_ref, sourceSha256: source.source_manifest_sha256 }),
    refs: source.parts.map((part) => part.ref), hashes: source.parts.map((part) => part.sha256),
    excerpt: excerpts.join('\n\n').slice(0, 5000),
  }
}

export async function createJob({ choice, policy, policyPin, mainSha, data, handledJobs = [], initialStatus = 'PREPARED', blockerCode = null }) {
  const briefId = nextBriefId(data.briefs, handledJobs.map((job) => job.brief_id))
  const candidateId = choice.existingCandidate?.id ?? reservedCandidateId(choice.workKey)
  const target = { brief_id: briefId, candidate_id: candidateId }
  const source = {
    kind: choice.sourceKind, ref: choice.sourceRef, sha256: choice.sourceSha256,
    ...(choice.chapterId ? {
      chapter_id: choice.chapterId,
      chapter_sha256: choice.chapterSha256,
      reader_book_ref: choice.readerBookRef,
      reader_book_sha256: choice.readerBookSha256,
    } : {}),
    refs: choice.refs ?? [], hashes: choice.hashes ?? [],
  }
  const context = buildSemanticContext({
    jobType: choice.jobType,
    source,
    target,
    existingKnowledge: data,
    policy,
    excerpt: choice.excerpt,
  })
  const args = {
    p_job_type: choice.jobType,
    p_source_kind: choice.sourceKind,
    p_source_ref: choice.sourceRef,
    p_source_sha256: choice.sourceSha256,
    p_work_key: choice.workKey,
    p_policy_version: policyPin.version,
    p_policy_sha256: policyPin.sha256,
    p_policy_pin: policyPin,
    p_main_sha: mainSha,
    p_semantic_context: context,
    p_initial_status: initialStatus,
    p_blocker_code: blockerCode,
  }
  try {
    await verifyPins({ source_kind: choice.sourceKind, source_ref: choice.sourceRef, source_sha256: choice.sourceSha256, policy_sha256: policyPin.sha256, policy_pin: policyPin, semantic_context: context }, root)
  } catch (error) {
    await recordPrep('BLOCKED', 'SOURCE_ACCESS', { blockerCode: error.message, sourceRef: choice.sourceRef, sourceSha256: choice.sourceSha256, mainSha })
    return { result: { status: 'BLOCKED', reason: error.message }, choice, context }
  }
  const result = await supabase('archive_knowledge_semantic_job_prepare', args)
  return { result, choice, context }
}

export async function runSemanticPrepare({ now = new Date() } = {}) {
  if (!await supabase('archive_knowledge_semantic_prep_enabled', {})) return { status: 'PREP_PAUSED', created: false }
  const mainSha = execFileSync('git', ['rev-parse', 'origin/main'], { cwd: root, encoding: 'utf8' }).trim()
  const [policyBytes, configBytes, editorialBytes, policy] = await Promise.all([
    readFile(join(root, 'knowledge/automation/worker-policy.json')),
    readFile(join(root, 'knowledge/automation/config.json')),
    readFile(join(root, 'docs/KNOWLEDGE_BRIEF_EDITORIAL_SPEC_V1.md')),
    readFile(join(root, 'knowledge/automation/worker-policy.json'), 'utf8').then(JSON.parse),
  ])
  const config = JSON.parse(configBytes.toString('utf8'))
  const pin = policyPin(policyBytes, configBytes, editorialBytes, policy, config)
  let inventory
  try {
    inventory = await publicKnowledgeInventory(root)
  } catch (error) {
    const blockerCode = 'PUBLIC_ARCHIVE_INVENTORY_INVALID'
    await recordPrep('BLOCKED', 'SOURCE_INVENTORY', { blockerCode, mainSha })
    return { status: 'BLOCKED', reason: blockerCode, main_sha: mainSha }
  }
  const [activeJobs, handledJobs, prepState, data] = await Promise.all([
    supabase('archive_knowledge_semantic_job_list_active', {}),
    supabase('archive_knowledge_semantic_job_list_handled', {}),
    supabase('archive_knowledge_semantic_job_prep_state', {}),
    loadKnowledge(root),
  ])
  const scanner = scanKnowledge(inventory, JSON.parse(await readFile(join(root, 'knowledge/automation/state.json'), 'utf8')))
  let runtimeState = JSON.parse(await readFile(join(root, 'knowledge/automation/runtime-state.json'), 'utf8'))
  validateRuntimeState(runtimeState)
  const dbAttempted = prepState.backfill_last_attempted_at
  if (dbAttempted && (!runtimeState.backfill.last_attempted_at || Date.parse(dbAttempted) > Date.parse(runtimeState.backfill.last_attempted_at))) {
    runtimeState = { ...runtimeState, backfill: { ...runtimeState.backfill, last_attempted_at: dbAttempted } }
  }
  const blocker = await legacyWorkerBlocker()
  const recent = Number.isFinite(Date.parse(prepState.backfill_last_attempted_at ?? ''))
    ? (now.valueOf() - Date.parse(prepState.backfill_last_attempted_at)) / 3600000 : Infinity
  const backfillIsDue = backfillDue({ policy, runtimeState, now: now.toISOString() }) && recent >= policy.dispatcher.backfill.cadence_hours
  const initialPlan = planSemanticPreparation({ activeJobs, handledJobs, scanner, backfillIsDue: false, legacyBlocker: blocker })
  const experienceChoice = initialPlan.decision === 'NOOP' ? await selectExperienceSeed({ handledJobs }) : null
  const handledBackfillWorkKeys = (handledJobs ?? []).filter((job) => job.job_type === 'BACKFILL_BRIEF' && job.source_kind === 'PUBLIC_READER').map((job) => job.work_key)
  let readerBookRefs = []
  if (initialPlan.decision === 'NOOP' && !experienceChoice && backfillIsDue) {
    try {
      readerBookRefs = await discoverReaderBookRefs()
    } catch {
      const blockerCode = 'READER_CATALOG_INVALID'
      await recordPrep('BLOCKED', 'READER_CATALOG', { blockerCode, mainSha })
      return { status: 'BLOCKED', reason: blockerCode, main_sha: mainSha }
    }
  }
  const backfillChoice = initialPlan.decision === 'NOOP' && !experienceChoice && backfillIsDue
    ? await publicReaderBackfillChoice(data, {
      ...runtimeState,
      backfill: { ...runtimeState.backfill, reviewed_items: [...runtimeState.backfill.reviewed_items, ...handledBackfillWorkKeys.map((work_key) => ({ work_key }))] },
    }, readerBookRefs) : null
  const plan = planSemanticPreparation({ activeJobs, handledJobs, scanner, experienceChoice, backfillIsDue, backfillChoice, legacyBlocker: blocker })

  if (plan.decision === 'NOOP') {
    await recordPrep('NOOP', plan.code, { mainSha })
    return { status: 'NOOP', reason: plan.code, main_sha: mainSha }
  }
  if (plan.decision === 'BLOCKED') {
    const item = plan.source
    if (item) {
      const choice = await freshChoice(item).catch((error) => ({
        jobType: 'FRESH_BRIEF', sourceKind: 'PUBLIC_ARCHIVE',
        sourceRef: item.source_manifest_ref, sourceSha256: item.source_manifest_sha256,
        workKey: makeWorkKey({ sourceKind: 'PUBLIC_ARCHIVE', sourceRef: item.source_manifest_ref, sourceSha256: item.source_manifest_sha256 }),
        refs: (item.parts ?? []).map((part) => part.ref), hashes: (item.parts ?? []).map((part) => part.sha256),
        excerpt: '', sourceError: error.message,
      }))
      const blockerCode = choice.sourceError ? 'SOURCE_HASH_VALIDATION_FAILED' : plan.code
      const blocked = await createJob({ choice, policy, policyPin: pin, mainSha, data, handledJobs, initialStatus: 'BLOCKED', blockerCode })
      await recordPrep('BLOCKED', 'SOURCE_VALIDATION', { blockerCode, sourceRef: choice.sourceRef, sourceSha256: choice.sourceSha256, mainSha })
      return { status: 'BLOCKED', reason: blockerCode, job: blocked.result }
    }
    await recordPrep('BLOCKED', 'C1_PREFLIGHT', { blockerCode: plan.code, mainSha })
    return { status: 'BLOCKED', reason: plan.code, main_sha: mainSha }
  }

  let choice
  try {
    choice = plan.decision === 'FRESH' ? await freshChoice(plan.source) : plan.source
  } catch (error) {
    if (plan.decision !== 'FRESH') throw error
    const blockedChoice = {
      jobType: 'FRESH_BRIEF', sourceKind: 'PUBLIC_ARCHIVE',
      sourceRef: plan.source.source_manifest_ref, sourceSha256: plan.source.source_manifest_sha256,
      workKey: makeWorkKey({ sourceKind: 'PUBLIC_ARCHIVE', sourceRef: plan.source.source_manifest_ref, sourceSha256: plan.source.source_manifest_sha256 }),
      refs: (plan.source.parts ?? []).map((part) => part.ref), hashes: (plan.source.parts ?? []).map((part) => part.sha256), excerpt: '',
    }
    const blockerCode = 'SOURCE_HASH_VALIDATION_FAILED'
    const blocked = await createJob({ choice: blockedChoice, policy, policyPin: pin, mainSha, data, handledJobs, initialStatus: 'BLOCKED', blockerCode })
    await recordPrep('BLOCKED', 'SOURCE_VALIDATION', { blockerCode, sourceRef: blockedChoice.sourceRef, sourceSha256: blockedChoice.sourceSha256, mainSha })
    return { status: 'BLOCKED', reason: blockerCode, job: blocked.result }
  }
  const prepared = await createJob({ choice, policy, config, policyPin: pin, mainSha, data, handledJobs })
  if (prepared.result.status === 'BLOCKED' && prepared.result.reason) {
    // createJob already recorded the exact SOURCE_ACCESS error; retain it.
    return { status: 'BLOCKED', reason: prepared.result.reason, source_ref: choice.sourceRef, main_sha: mainSha }
  }
  if (prepared.result.status === 'PREPARED' && prepared.result.created === true) {
    await recordPrep('PREPARED', choice.jobType, {
      sourceRef: choice.sourceRef, sourceSha256: choice.sourceSha256, mainSha,
      backfillWorkKey: choice.jobType === 'BACKFILL_BRIEF' ? choice.workKey : null,
    })
    return { status: 'PREPARED', job_id: prepared.result.job_id, job_type: choice.jobType, source_ref: choice.sourceRef, main_sha: mainSha }
  }
  await recordPrep('NOOP', prepared.result.status ?? 'PREPARE_NOT_CREATED', {
    sourceRef: choice.sourceRef, sourceSha256: choice.sourceSha256, mainSha,
  })
  return { status: 'NOOP', reason: prepared.result.status ?? 'PREPARE_NOT_CREATED', main_sha: mainSha }
}

async function main() {
  const result = await runSemanticPrepare()
  console.log(json(result))
  if (result.status === 'BLOCKED') process.exitCode = 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (automationConfig.input_mode === 'ITEM_ROSTER') {
    console.log(JSON.stringify({status:'HOLD', reason:'ARCHIVE_INPUT_DISABLED', instructions:automationConfig.worker_instructions}))
    process.exit(0)
  }
  main().catch(async (error) => {
    await recordPrep('ERROR', 'PREPARE_PROGRAM', { blockerCode: 'PREPARE_PROGRAM_ERROR' }).catch(() => {})
    console.error(error.message.split(':')[0])
    process.exitCode = 1
  })
}
