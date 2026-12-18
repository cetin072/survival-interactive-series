import {collect} from './collect.mjs';
import {send} from './send.mjs';

const site = {"id": "barodaebi", "repo": "survival-interactive-series", "home": "https://barodaebi.pages.dev/"};
const api = 'https://api.github.com';

async function request(url, options={}){
  const res = await fetch(url, {...options, redirect:"manual", signal:AbortSignal.timeout(10000)});
  if(!res.ok || (res.status!==200 && !options.method)){
    await res.body?.cancel();
    throw Object.assign(Error("HTTP "+res.status), {status:res.status});
  }
  const chunks=[];
  let bytes=0;
  for await(const chunk of res.body??[]){
    bytes+=chunk.length;
    if(bytes>4*1024*1024) throw Error("응답 용량 초과");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export function reader(site, token, load=request){
  const cache=new Map();
  const get=async (address)=>{
    const url=new URL(address);
    if(url.origin+"/"!==site.home || url.username || url.password) throw Error("외부 경로 차단");
    if(!cache.has(url.href)) cache.set(url.href,load(url.href));
    return cache.get(url.href);
  };
  const github=token && site.repo ? async path=>{
    const url=new URL(path,api);
    if(url.origin!==api || url.username || url.password ||
      !url.pathname.startsWith("/repos/cetin072/"+site.repo+"/")) throw Error("외부 저장소 차단");
    return JSON.parse(await load(url.href,{headers:{Authorization:"Bearer "+token}}));
  }:null;
  return {get,github};
}

if (process.env.GITHUB_REPOSITORY !== 'cetin072/'+site.repo ||
    process.env.GITHUB_REF !== 'refs/heads/main' || !process.env.GITHUB_TOKEN) {
  throw Error('Unexpected repository, branch or missing job token');
}

// Only send the status fields. No repository contents, credentials or draft bodies.
const {run,latest,next,stock,publication}=await collect(site,reader(site,process.env.GITHUB_TOKEN));
await send({run,latest,next,stock,publication});
