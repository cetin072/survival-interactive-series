import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, copyFileSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { Script } from 'node:vm';

test('대사·화면·웹 분리와 형식 검사', t => {
  const root = mkdtempSync(join(tmpdir(), 'episode-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, 'local', 'EP123');
  mkdirSync(dir, { recursive: true });
  for (const file of ['prepare.mjs','reader.html']) {
    copyFileSync(new URL(file, import.meta.url), join(root, file));
  }
  const run = (s, id = 'EP123') => {
    writeFileSync(join(dir, 'approved.md'), s);
    return spawnSync(process.execPath, [join(root,'prepare.mjs'), id]);
  };
  const read = file => readFileSync(join(dir,file),'utf8');
  const scenes = Array.from('①②③④⑤⑥⑦', (n,i) =>
    '### '+n+' 장면\n'+'말'.repeat(i ? 186 : 185)+(i ? '\n**화면** 그림' : '<br /><b>화면</b> 그림 </script>'));
  const source = ['## 최종 원고', ...scenes, '## 웹\n[근거](https://example.org)', '## 제작 메모\n비공개'].join('\r\n');
  assert.equal(run(source).status, 0);
  assert.equal(read('voice.txt').replace(/\s/g,''), '말'.repeat(1301));
  assert.equal(JSON.parse(read('scenes.json')).length, 7);
  assert.equal(read('web.md'), '# 웹\n[근거](https://example.org)\n');
  const html = read('rehearse.html');
  assert.equal(html.match(/<\/script>/g).length, 1);
  new Script(html.split('<script>')[1].split('</script>')[0]);
  for (const bad of ['말','⑦','**화면**','https://','## 제작 메모']) {
    assert.notEqual(run(source.replace(bad,'')).status, 0);
  }
  assert.notEqual(run(source,'../EP123').status, 0);
});
