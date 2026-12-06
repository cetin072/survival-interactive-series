// Run only in the disposable review checkout. Never push from this command.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync, writeFileSync} from 'node:fs'
import {root} from './lib/knowledge-content.mjs'
import {readingDigest, validateReview} from './lib/item-readability.mjs'

process.chdir(root)
const [id, frozenFile, digest] = process.argv.slice(2)
assert.match(id ?? '', /^guide-\d\d$/)
const frozen = JSON.parse(readFileSync(frozenFile,'utf8'))
assert.equal(readingDigest(frozen),digest,'원고 열기 전 기록한 해시와 다름')
const git = (...args) => execFileSync('git',args,{encoding:'utf8'}).trimEnd()
const head = git('rev-parse','HEAD')
const path = 'knowledge/item-briefs/' + id + '.json'
const record = 'knowledge/item-reviews/' + id + '.json'
const review = JSON.parse(readFileSync(record,'utf8'))
assert.equal(review.read_sha, head)
assert.equal(review.id, id)
assert.equal(git('ls-tree','--name-only','HEAD','--',record),'','이미 검수함')
assert.equal(git('ls-tree','--name-only','refs/remotes/origin/main','--',path),'','이미 발행됨')
const original = execFileSync('git',['show',head+':'+path])
const before = JSON.parse(original)
const save = () => writeFileSync(record,JSON.stringify(review,null,2)+'\n')
function check() {
  validateReview(review,before,JSON.parse(readFileSync(path,'utf8')))
  execFileSync(process.execPath,['archive/scripts/item-queue.mjs','check'],{stdio:'inherit'})
  execFileSync('npm',['--prefix','archive/web','run','build:verified'],{env:{...process.env,CF_PAGES_BRANCH:'knowledge-drafts'},stdio:'inherit'})
}
try {
  assert.deepEqual(review.first_reading,frozen)
  assert.equal(review.first_reading_sha256,digest)
  check()
} catch (error) {
  writeFileSync(path,original)
  review.first_reading = frozen
  review.first_reading_sha256 = digest
  review.result = 'manual'
  review.manual_reason = String(error.message).split('\n')[0]
  review.fixes = frozen.issues.map(issue => ({
    where:issue.where, before:issue.original, after:issue.original,
    applied:false, reason_if_not:'검사 실패로 원고 복원 · ' + review.manual_reason
  }))
  save()
  check()
}
console.log('가독성 검수 결과',review.result)
