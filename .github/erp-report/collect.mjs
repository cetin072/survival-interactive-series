// Adapted from site-ops/collect.mjs. Local copy, no cross-repository access.
// Read-only. Dates in static guides are editorial days, not observed publication times.
const schedule = {barogyesan:'09:07', barodaebi:'09:17', baromulryu:'09:37'};
const day = value => new Date(+value + 9*3600000).toISOString().slice(0,10);
const iso = (date, clock) => new Date(date+'T'+clock+':00+09:00').toISOString();
const clean = value => (value || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1')
  .replace(/<[^>]*>/g,'').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;/g,"'").trim().slice(0,200);
const rawFile = async (api, path, ref='main') => {
  const file = await api('contents/'+path+'?ref='+ref);
  if (file.encoding !== 'base64') throw Error('Missing contents');
  return Buffer.from(file.content,'base64').toString();
};

const repoFile = async (...args) => JSON.parse(await rawFile(...args));

async function lastRun(id, api) {
  if (!api || !schedule[id]) return {status:'미연동'};
  const workflow = id === 'barodaebi' ? 'barodaebi-scheduled-publish' : 'scheduled-publish';
  const data = await api('actions/workflows/'+workflow+'.yml/runs?branch=main&event=schedule&per_page=1');
  if (!data.workflow_runs.length) return {status:'기록 없음'};
  const r = data.workflow_runs[0];
  const status = r.status !== 'completed' ? '진행 중' :
    r.conclusion === 'success' ? '완료' : r.conclusion === 'skipped' ? '건너뜀' : '실패';
  return {status,at:r.run_started_at || r.created_at,url:r.html_url};
}

function approved(pr,site) {
  const sha = pr.head?.sha;
  if (pr.draft || !/^[a-f0-9]{40}$/.test(sha)) return;
  if (site.id === 'baromulryu') {
    const m = /^scheduled\/(\d{4}-\d{2}-\d{2})-([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(pr.head.ref);
    if (!m || pr.head.repo?.full_name !== 'cetin072/'+site.repo || pr.user?.login !== 'cetin072') return;
    const markers = (pr.body || '').split(/\r?\n/).filter(l=>l.startsWith('BARO-REVIEWED:'));
    if (markers.length !== 1 || markers[0] !== 'BARO-REVIEWED: '+sha ||
      ![1,3,5].includes(new Date(m[1]).getUTCDay()) || new Date(m[1]).toISOString().slice(0,10)!==m[1]) return;
    return {date:m[1],title:clean(pr.title),path:'/guide/'+m[2]+'/',file:'content/releases/'+m[1]+'-'+m[2]+'.json',sha};
  }
  const marker = /<!--\s*scheduled-publish:\s*date=(\d{4}-\d{2}-\d{2})\s+sha=([0-9a-f]{40})\s*-->/i.exec(pr.body);
  if (marker && marker[2].toLowerCase() === sha) return {date:marker[1],title:clean(pr.title),number:pr.number};
}

async function queuedFiles(id,api) {
  const tools = await api('contents/tools?ref=main');
  if (tools.length >= 1000) throw Error('Partial listing');
  const root = tools.find(item=>item.name === 'scheduled-guides');
  if (!root) return [];
  const result = await api('git/trees/'+root.sha+'?recursive=1');
  if (result.truncated) throw Error('Incomplete tree');
  const paths = new Set(result.tree.filter(f=>f.type === 'blob').map(f=>f.path));
  const items=[];
  for (const path of paths) {
    const m = /^(\d{4}-\d{2}-\d{2})\/([a-z0-9-]+)\/(guide|meta)\.json$/.exec(path);
    if (!m || m[3] !== (id==='barodaebi'?'guide':'meta')) continue;
    if (m[3]==='meta' && !paths.has(m[1]+'/'+m[2]+'/index.html')) throw Error('Missing guide');
    items.push({date:m[1],slug:m[2],file:'tools/scheduled-guides/'+path});
  }
  return items.sort((a,b)=>a.slug.localeCompare(b.slug));
}

// The human-review branch is separate from scheduled publication. Never read or
// forward the manuscript, title, branch URL or proposed publication date.
async function waitingBriefs(prs,site,api) {
  const pr=prs.find(p=>p.state==='open' && p.draft===false && p.base?.ref==='main' &&
    p.head?.ref==='knowledge-drafts' && p.head.repo?.full_name==='cetin072/'+site.repo &&
    p.user?.login==='cetin072' && /^[0-9a-f]{40}$/.test(p.head.sha) && Number.isSafeInteger(p.number));
  if (!pr) return 0;
  const files=await api('pulls/'+pr.number+'/files?per_page=100');
  if (files.length>=100) throw Error('Incomplete PR');
  const current=await api('pulls/'+pr.number);
  if (current.state!=='open' || current.draft!==false || current.head?.sha!==pr.head.sha ||
      current.base?.ref!=='main' || current.changed_files!==files.length) throw Error('PR changed');
  return files.filter(f=>f.status==='added' && /^knowledge\/item-briefs\/guide-\d+\.json$/.test(f.filename)).length;
}

async function queue(site,api,now) {
  const id=site.id;
  if (id==='boothfig') {
    const rows=await repoFile(api,'content/queue.json');
    return {stock:rows.filter(g=>g.reviewed && g.draft!==false).length};
  }
  if (!schedule[id]) return {};
  const [prs,files]=await Promise.all([api('pulls?state=open&base=main&per_page=100'),
    id==='baromulryu' ? [] : queuedFiles(id,api)]);
  if (prs.length>=100) throw Error('Partial PR listing');
  const reviewed=prs.map(p=>approved(p,site)).filter(Boolean);
  // Approved PRs have priority over files already due on the same run.
  const items=[...reviewed,...files].sort((a,b)=>a.date.localeCompare(b.date));
  const item=reviewsDue(reviewed,day(now)) || items[0];
  if (!item) return {stock:0,waiting:id==='barodaebi' ? await waitingBriefs(prs,site,api).catch(()=>null) : 0};
  if (item.file) {
    const meta=await repoFile(api,item.file,item.sha);
    if (id==='baromulryu' && (meta.published!==item.date || meta.updated!==item.date || meta.draft!==undefined || '/guide/'+meta.slug+'/'!==item.path)) throw Error('Release mismatch');
    item.title=clean(meta.guide?.title || meta.title || meta.seoTitle || item.title);
    item.path=id==='barodaebi'?'/knowledge/'+meta.slug+'/':item.path || '/guide/'+item.slug+'/';
  } else {
    const changed=await api('pulls/'+item.number+'/files?per_page=100');
    const articles=changed.filter(f=>f.status==='added' && /^guide\/[a-z0-9-]+\/index.html$/.test(f.filename));
    if (articles.length===1 && changed.length<100) item.path='/'+articles[0].filename.replace('index.html','');
  }
  return {stock:items.length,item,next:{title:item.title,at:iso(item.date,schedule[id])}};
}
function reviewsDue(rows,today) {
  return rows.filter(r=>r.date<=today).sort((a,b)=>a.date.localeCompare(b.date)||(a.number-b.number))[0];
}

// Never request a remote URL taken directly from a feed or a pull request.
async function article(site,get,path) {
  if (!/^\/(?:guide|knowledge)\/[a-z0-9-]+(?:\/[a-z0-9-]+)?\/$/.test(path) &&
      !(site.id==='tistory' && /^\/\d+\/?$/.test(path))) throw Error('Unexpected article path');
  const url=new URL(path,site.home).href;
  const html=await get(url);
  const canonical=html.match(/<link\b(?=[^>]*\brel=["']canonical["'])[^>]*\bhref=["']([^"']+)/i)?.[1];
  if (!canonical || new URL(canonical,url).href.replace(/\/$/,'')!==url.replace(/\/$/,'') ||
      /<meta\b[^>]*\bnoindex\b/i.test(html)) throw Error('Not a public article');
  return url;
}

function updateRow(html) {
  for (const [row] of html.matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi)) {
    const date=row.match(/datetime=["'](\d{4}-\d\d-\d\d)/)?.[1];
    const link=row.match(/href=["'](\/(?:guide|knowledge)\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/);
    if (date && link) return {path:link[1],title:clean(link[2]),date};
  }
}

// Main may already have consumed the queue before the public deployment fails.
async function released(id,api) {
  if (id==='barogyesan') return updateRow(await rawFile(api,'updates/index.html'));
  if (id==='barodaebi') {
    for (const row of await repoFile(api,'archive/content/barodaebi/updates.json')) {
      const pair=row.links?.find(([path])=>/^\/knowledge\/.+\/$/.test(path));
      if (pair) return {path:pair[0],title:clean(pair[1]),date:row.date};
    }
  }
  if (id==='baromulryu') {
    const files=await api('contents/content/releases?ref=main');
    if (files.length>=1000) throw Error('Partial releases');
    const latest=files.map(f=>f.name).filter(n=>/^\d{4}-\d{2}-\d{2}-[a-z0-9-]+\.json$/.test(n)).sort().pop();
    if (latest) return {date:latest.slice(0,10),path:'/guide/'+latest.slice(11,-5)+'/'};
  }
}

async function latest(site,get,release,now) {
  // The updates registry omits bag articles. Use the live feed's KST day and
  // verify the canonical public page. Keep main deployment checks independent.
  if (site.id==='barodaebi') {
    const rss=await get(new URL('/rss.xml',site.home).href);
    for (const [item] of rss.matchAll(/<item\b[^>]*>[\s\S]*?<\/item>/gi)) {
      const url=new URL(clean(item.match(/<link>([^<]+)<\/link>/i)?.[1]));
      if (url.origin!==new URL(site.home).origin || !url.pathname.startsWith('/knowledge/')) continue;
      const at=day(new Date(clean(item.match(/<pubDate>([^<]+)<\/pubDate>/i)?.[1])));
      const title=clean(item.match(/<title>([\s\S]*?)<\/title>/i)?.[1]);
      if (!title || at>day(now)) throw Error('Unexpected live article');
      if (release && at<release.date) break;
      return {url:await article(site,get,url.pathname),title,at};
    }
  }
  if (site.id==='barogyesan' || site.id==='barodaebi') {
    const row=site.id==='barodaebi' && release || updateRow(await get(new URL('/updates/',site.home).href));
    if (row) return {url:await article(site,get,row.path),title:row.title,at:row.date};
  } else {
    const blog=site.id==='tistory';
    const rss=await get(new URL(blog?'/rss':'/rss.xml',site.home).href);
    for (const [item] of rss.matchAll(/<item\b[^>]*>[\s\S]*?<\/item>/gi)) {
      const url=new URL(clean(item.match(/<link>([\s\S]*?)<\/link>/i)?.[1]));
      if (url.origin!==new URL(site.home).origin || (!blog && !url.pathname.startsWith('/guide/'))) continue;
      const title=clean(item.match(/<title>([\s\S]*?)<\/title>/i)?.[1]);
      const at=new Date(clean(item.match(/<pubDate>([^<]+)<\/pubDate>/i)?.[1])).toISOString();
      if (title) return {title,at:blog?at:at.slice(0,10),url:await article(site,get,url.pathname)};
    }
  }
  throw Error('No verified article');
}

export async function collect(site,{get,github,now=new Date()}) {
  const api=site.repo && github ? path=>github('/repos/cetin072/'+site.repo+'/'+path) : null;
  const release=api ? released(site.id,api).catch(()=>null) : Promise.resolve();
  const [run,live,pending,merged]=await Promise.all([
    lastRun(site.id,api).catch(()=>({status:'확인 실패'})),
    (site.id==='barodaebi' ? release : Promise.resolve()).then(row=>latest(site,get,row,now)).catch(()=>null),
    api ? queue(site,api,now).catch(()=>null) : {}, release
  ]);
  const item=pending?.item;
  const result=(status,detail)=>({run,latest:live,next:pending?.next || null,stock:pending?.stock??null,publication:{status,detail}});
  const graceElapsed=row=>+now >= Date.parse(iso(row.date,site.id==='baromulryu'?'11:37':schedule[site.id]))+900000;
  if (merged && graceElapsed(merged) && (!live || live.at <= merged.date) &&
      live?.url !== new URL(merged.path,site.home).href) {
    try {
      await article(site,get,merged.path);
    } catch (error) {
      if ([404,410].includes(error.status)) return result('발행 지연','메인 반영 후 미공개 · '+merged.path);
      return result('확인 실패','메인 반영 글의 운영 주소 확인 실패');
    }
  }
  if (!pending) return result('확인 실패','예약 원천 조회 실패');
  if (item && graceElapsed(item)) {
    if (!item.path) return result('확인 필요','예정 시각 경과 · 승인 PR의 글 주소 확인 필요');
    try {
      await article(site,get,item.path);
      return result('확인 필요','대기열에 남은 글이 이미 공개됨');
    } catch (error) {
      if ([404,410].includes(error.status)) return result('발행 지연','예정 글 미공개 확인 · '+item.path);
      return result('확인 실패','예정 글 공개 여부 조회 실패');
    }
  }
  if (!live) return result('확인 실패','최근 공개 글 확인 실패');
  if (merged===null) return result('확인 실패','메인 발행 기록 조회 실패');
  if (site.id==='tistory') return result('수동 확인','RSS 공개 글 확인 · 예약은 티스토리 원장 확인');
  if (!api) return result('미연동','공개 글 확인 · 예약 원천 미연동');
  if (site.id==='boothfig' && pending.stock) return result('미확정','검수된 초안 · T3 발행 시각 미확정');
  if (item) return result('예약','승인 대기열 및 최근 공개 글 확인');
  if (pending.waiting===null) return result('확인 실패','물품 원고 승인 대기 조회 실패 · 자동 발행 예약 없음');
  if (pending.waiting) return result('확인 필요','물품 원고 '+pending.waiting+'편 승인 대기 · 자동 발행 예약 없음');
  return result('예약 없음','최근 공개 글 확인 · 대기열 비어 있음');
}
