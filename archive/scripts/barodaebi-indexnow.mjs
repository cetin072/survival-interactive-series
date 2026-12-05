// Reuse the site's IndexNow change comparison and submission checkpoint pattern.
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const config = JSON.parse(readFileSync(new URL('../web/site-config.json', import.meta.url), 'utf8'))
const origin = new URL(config.BASE_URL)
const key = config.INDEXNOW_KEY
const [sha, checkpointArg] = process.argv.slice(2)
if (!/^[0-9a-f]{40}$/.test(sha || '') || !checkpointArg) throw Error('Usage: barodaebi-indexnow.mjs <production-sha> <checkpoint>')
if (origin.href !== 'https://barodaebi.pages.dev/' || !/^[A-Za-z0-9-]{8,128}$/.test(key || '')) throw Error('Invalid IndexNow production configuration')
const checkpoint = resolve(checkpointArg)

async function live(path) {
  const response = await fetch(new URL(path, origin), { redirect: 'error', signal: AbortSignal.timeout(20000) })
  if (!response.ok) throw Error(path + ' · HTTP ' + response.status)
  return response
}

async function confirmDeployment() {
  const meta = await (await live('/deploy-meta.json?verify=' + sha)).json()
  if (meta.provider !== 'cloudflare-pages' || meta.context !== 'production' || meta.commit_ref !== sha) {
    throw Error('운영 SHA가 제출 대상과 일치하지 않아요 · ' + meta.commit_ref)
  }
}

function readMap(data) {
  if (!data || Array.isArray(data) || typeof data !== 'object') throw Error('Invalid article map')
  const entries = Object.entries(data)
  for (const [address, hash] of entries) {
    const url = new URL(address)
    if (url.origin !== origin.origin || url.href !== origin.origin + url.pathname
        || !/^\/knowledge\/(?:bag\/)?[a-z0-9-]+\/$/.test(url.pathname) || url.pathname === '/knowledge/bag/'
        || !/^[0-9a-f]{64}$/.test(hash)) throw Error('Unexpected article URL or fingerprint')
  }
  return new Map(entries)
}

await confirmDeployment()
const payload = await (await live('/barodaebi/indexnow-articles.json?verify=' + sha)).text()
const current = readMap(JSON.parse(payload))
if (!current.size) throw Error('No production articles in the IndexNow list')
const previous = existsSync(checkpoint) ? readMap(JSON.parse(readFileSync(checkpoint, 'utf8'))) : new Map()
const changed = [...current.keys()].filter(url => previous.get(url) !== current.get(url))
  .concat([...previous.keys()].filter(url => !current.has(url)))

if (changed.length) {
  const keyLocation = new URL('/' + key + '.txt', origin).href
  const ownership = await live(keyLocation)
  if ((await ownership.text()).trim() !== key) throw Error('IndexNow 운영 키 파일이 일치하지 않아요')
  await confirmDeployment()
  for (let offset = 0; offset < changed.length; offset += 10000) {
    const response = await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host: origin.hostname, key, keyLocation, urlList: changed.slice(offset, offset + 10000) }),
      signal: AbortSignal.timeout(20000),
    })
    if (![200, 202].includes(response.status)) throw Error('IndexNow HTTP ' + response.status + ' · 이전 제출 기록 유지')
    console.log('IndexNow HTTP ' + response.status)
  }
}
const temporary = checkpoint + '.' + process.pid + '.tmp'
writeFileSync(temporary, payload)
renameSync(temporary, checkpoint)
console.log('IndexNow · 제출한 글 주소 ' + changed.length + '개')
