import {cp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
const root=new URL('../',import.meta.url),www=new URL('www/',root);
await rm(www,{recursive:true,force:true});await mkdir(www,{recursive:true});
await cp(new URL('../../archive/web/public/bag-lab/',import.meta.url),new URL('bag-lab/',www),{recursive:true});
// The app shell shares its header mark with the public bag landing page.
const brand = new URL('barodaebi/brand/',www);
await mkdir(brand,{recursive:true});
await cp(new URL('../../archive/web/public/barodaebi/brand/mark-app.svg',import.meta.url),new URL('mark-app.svg',brand));
for (const resource of ['fonts','typography.css']) {
  await cp(new URL('../../archive/web/public/barodaebi/'+resource,import.meta.url),new URL('barodaebi/'+resource,www),{recursive:true});
}
const html=new URL('bag-lab/alpha.html',www);
const source=await readFile(html,'utf8');
await writeFile(html,source.replace('<script type="module" src="./alpha.mjs"></script>','<script type="module" src="./native-bridge.mjs"></script>\n  <script type="module" src="./alpha.mjs"></script>'));
await writeFile(new URL('index.html',www),'<html lang="ko"><head><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=/bag-lab/alpha.html"></head><body><a href="/bag-lab/alpha.html">나의 생존가방</a></body></html>');
await build({entryPoints:[fileURLToPath(new URL('src/native-bridge.mjs',root))],bundle:true,format:'esm',outfile:fileURLToPath(new URL('bag-lab/native-bridge.mjs',www))});
console.log('Prepared existing BAG web screen for isolated Android shell');
