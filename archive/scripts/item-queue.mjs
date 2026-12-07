import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { root } from './lib/knowledge-content.mjs'
import { folder, hrefFor, kstDay, readBriefs, roster, rosterPath, stateAt, verifyBriefs } from './lib/item-worker.mjs'

const [action='status', arg, reason] = process.argv.slice(2)
const briefs = readBriefs()
const main = 'refs/remotes/origin/main'
const waiting = stateAt(main, briefs)
const today = kstDay(new Date().toISOString())
const log = join(root,'knowledge/item-queue-log',today+'.json')
const available = roster.filter(r => !r.href && !r.hold_reason && !briefs.some(b => b.id === r.id))
// Blanket, warm layers, hat/gloves, sleeping mat, sleeping bag, spare socks.
const decemberOrder = ['guide-39', 'guide-10', 'guide-11', 'guide-40', 'guide-41', 'guide-09']
const winterItem = today.startsWith('2026-12-')
  ? decemberOrder.map(id => available.find(item => item.id === id)).find(Boolean)
  : undefined
const next = winterItem ?? available[0]
const sync = () => execFileSync('python3',[join(root,'archive/scripts/item-roster.py')],{stdio:'inherit'})
const record = value => {
  mkdirSync(join(log,'..'),{recursive:true})
  writeFileSync(log,JSON.stringify(value,null,2)+'\n',{flag:'wx'})
}
if (action==='status') console.log(JSON.stringify({pending:waiting.length,next:next?.id,today,ran:existsSync(log)}))
else if (action==='check') {
  verifyBriefs(briefs)
  if(waiting.length>14 || new Set(roster.map(r=>r.id)).size!==49 || roster.length!==49) throw Error('대기함 또는 물품 목록 오류')
  for(const b of briefs) if(roster.find(r=>r.id===b.id)?.href!==hrefFor(b)) throw Error('물품 주소 누락 '+b.id)
  execFileSync('python3',[join(root,'archive/scripts/item-roster.py'),'--check'],{stdio:'inherit'})
} else {
  const branch = execFileSync('git',['branch','--show-current'],{cwd:root,encoding:'utf8'}).trim()
  if(branch!=='knowledge-drafts') throw Error('knowledge-drafts에서 실행하세요')
  if(action==='hold') {
    const b=waiting.find(b=>b.id===arg)
    if(!b || !reason?.trim()) throw Error('대기 원고와 보류 사유 필요')
    const row=roster.find(r=>r.id===arg)
    row.href=null
    row.hold_reason=reason
    writeFileSync(join(root,rosterPath),JSON.stringify(roster,null,2)+'\n')
    unlinkSync(join(root,folder,b.id+'.json'))
    sync()
  } else if(action==='add') {
    if(existsSync(log)) throw Error('오늘 실행 기록이 이미 있어요')
    if(waiting.length>=14) { record({result:'HOLD',reason:'대기함 가득 참'}); console.log('대기함 가득 참') }
    else {
      const b=JSON.parse(readFileSync(arg))
      if(b.id!==next?.id || b.drafted_at!==today) throw Error('순서 또는 작성일 오류')
      verifyBriefs([...briefs,b])
      writeFileSync(join(root,folder,b.id+'.json'),JSON.stringify(b,null,2)+'\n',{flag:'wx'})
      sync()
      record({result:'DRAFT',item:b.id})
    }
  } else throw Error('status | check | add <BRIEF.json> | hold <id> <reason>')
}
