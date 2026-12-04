// Build-wide check, including retained Archive bundles and inline declarations.
import {readFile,readdir} from 'node:fs/promises';
import {join,relative} from 'node:path';
import {createRequire} from 'node:module';
const root=new URL('../web/dist/',import.meta.url).pathname;
const postcss=createRequire(new URL('../web/package.json',import.meta.url))('postcss');
const common='barodaebi/typography.css';
const exceptions=JSON.parse(await readFile(new URL('./style-exceptions.json',import.meta.url)));
const tokens=await readFile(join(root,common),'utf8');
const palette=new Set(tokens.match(/#[\da-f]{3,8}\b/gi).map(x=>x.toLowerCase()));
const sizes=new Set([...tokens.matchAll(/(--fs-[\w-]+):\s*(\d+)px/g)].map(m=>{
  if (+m[2]<12) throw Error('12px 미만 '+m[1]);return m[1];
}));
const errors=new Set(), warnings=new Set();
function inspect(css,file){
  const fail=value=>errors.add(file+' '+value);
  if(/(?:https?:)?\/\/[^\s\x22\x27)<>]+\.(?:woff2?|ttf|otf|eot)\b/i.test(css))fail('외부 웹폰트 파일');
  if(/fonts\.(?:googleapis|gstatic)\.com|use\.typekit\.net/i.test(css))fail('외부 웹폰트');
  const sheet=postcss.parse(css);
  sheet.walkDecls(d=>{
    const p=d.prop.toLowerCase(),v=d.value;
    if(p==='font-size' && !sizes.has(/^var\((--fs-[\w-]+)\)$/.exec(v)?.[1]))fail(d.toString());
    if(p==='font-family' && !['inherit','var(--font-ui)'].includes(v) && !(file===common && /^(?:"(?:Pretendard Variable|Barodaebi UI)"(?:,\s*sans-serif)?)$/.test(v)))fail(d.toString());
    if(p==='font' && v!=='inherit')fail(d.toString());
    if(p.startsWith('--fs-') && file!==common)fail(d.toString());
    for(const color of v.match(/(?:rgba?|hsla?|oklch|lab|lch)\([^)]+\)/gi)??[])warnings.add(color);
    for(const color of v.match(/#[\da-f]{3,8}\b/gi)??[])if(!palette.has(color.toLowerCase()))warnings.add(color.toLowerCase());
  });
  sheet.walkAtRules('font-face',rule=>{if(file!==common)fail(rule.toString())});
}
for(const f of await readdir(root,{recursive:true,withFileTypes:true})){
  if(!f.isFile())continue;
  const path=join(f.parentPath,f.name),file=relative(root,path);
  if(!/\.(html|css)$/.test(file)||exceptions[file])continue;
  const source=await readFile(path,'utf8');
  if(file.endsWith('.css')){inspect(source,file);continue;}
  if(/fonts\.(googleapis|gstatic)\.com/i.test(source))errors.add(file+' 외부 폰트');
  if(/<link\b[^>]*href=[\x22\x27](?:https?:)?\/\/[^\x22\x27]+\.(?:woff2?|ttf|otf|eot)\b/i.test(source))errors.add(file+' 외부 폰트 파일');
  if(!source.includes('/'+common))errors.add(file+' 공통 기준 누락');
  for(const [,css] of source.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi))inspect(css,file);
  for(const [,q,css] of source.matchAll(/\sstyle=(["'])([\s\S]*?)\1/gi))inspect('x{'+css+'}',file);
}
if(warnings.size)console.warn('팔레트 밖 색 '+warnings.size+'개: '+[...warnings].sort().slice(0,20).join(' ')+' …');
if(errors.size)throw Error([...errors].join('\n'));
console.log('PASS 바로대비 HTML·CSS 공통 기준');
