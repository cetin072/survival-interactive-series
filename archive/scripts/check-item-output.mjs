import { readdir, readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { root } from './lib/knowledge-content.mjs'
import { buildItems, hrefFor } from './lib/item-worker.mjs'
const dist=join(root,'archive/web/dist')
const exceptions=JSON.parse(await readFile(join(root,'knowledge/automation/legacy-origin-exceptions.json')))
async function scan(dir) {
  for(const e of await readdir(dir,{withFileTypes:true})) {
    const p=join(dir,e.name)
    if(e.isDirectory()) {await scan(p);continue}
    if(!/\.(?:html|json|xml|js|mjs|css|txt|md|webmanifest|map|svg|csv)$/.test(p) && !['_headers','_redirects'].includes(e.name))continue
    const s=await readFile(p,'utf8')
    if(/netlify\.app/i.test(s) && !exceptions.some(x=>x.path===relative(root,p)&&x.reason?.trim()))throw Error('옛 주소 '+relative(root,p))
  }
}
await scan(dist)
await scan(join(root,'knowledge/automation'))
const {entries,preview}=buildItems()
for(const e of entries) {
  const page=await readFile(join(dist,hrefFor(e),'index.html'),'utf8')
  const blocks=['<h1>','>한눈에 보기</h2>','>가방에 넣기 전 확인</h3>','?add='+e.id,'>자세한 설명</h2>','>출처와 확인일</h2>','>관련 글</h2>']
  const offsets=blocks.map(b=>page.indexOf(b))
  if(offsets.some((v,i)=>v<0 || (i && offsets[i-1]>=v)) || page.split('?add='+e.id+'"').length!==2 || /href="[^"]*(?:view=story|archive-app)/.test(page))throw Error('글 구조 '+e.id)
}
const hasDrafts=(await readdir(dist)).includes('drafts')
if(hasDrafts!==preview)throw Error('대기함 공개 범위')
console.log('PASS 옛 주소 · 글 틀 · 물품 버튼 · 대기함 공개 범위')
