import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const episode = process.argv[2];
if (!/^EP\d{3,}$/.test(episode ?? '')) throw Error('사용법: node tools/video/prepare.mjs EP001');
const root = fileURLToPath(new URL('.', import.meta.url));
const dir = join(root, 'local', episode);
const source = readFileSync(join(dir, 'approved.md'), 'utf8').replaceAll('\r\n', '\n');
const sections = source.split(/^## /m);
if (sections.length !== 4 || !sections[1].startsWith('최종 원고') || !sections[3].startsWith('제작 메모')) {
  throw Error('최종 원고 / 웹 제목 / 제작 메모 순서를 확인하세요.');
}

const scenes = sections[1].split(/^### /m).slice(1).map((block, index) => {
  const [title, ...lines] = block.trim().split('\n');
  const parts = lines.join('\n').replace(/<br\s*\/>/g, '\n')
    .split(/^(?:<b>화면<\/b>|\*\*화면\*\*)/m).map(s => s.trim());
  if (!title.startsWith(String.fromCodePoint(0x2460 + index)) ||
      parts.length !== 2 || !parts.every(Boolean) || /<[^>]+>/.test(parts[0])) {
    throw Error('장면 번호·낭독문·화면 지시 확인: ' + title);
  }
  return { title, voice: parts[0], screen: parts[1] };
});
const voice = scenes.map(s => s.voice).join('\n\n');
const count = [...voice.replace(/\s/g, '')].length;
const web = sections[2].trim();
if (scenes.length < 7 || count < 1301 || !web.includes('\n') || !/\]\(https?:\/\//.test(web)) {
  throw Error('7장면, 낭독문 1,301자, 웹 본문과 출처 링크를 확인하세요.');
}

const template = readFileSync(join(root, 'reader.html'), 'utf8');
const html = template.replace('/*SCENES*/', () => JSON.stringify(scenes).replaceAll('<', '\\u003c'));
for (const [name, content] of Object.entries({
  'voice.txt': voice, 'web.md': '# ' + web, 'rehearse.html': html,
  'scenes.json': JSON.stringify(scenes, null, 2)
})) writeFileSync(join(dir, name), content + '\n');
console.log(episode, scenes.length + '장면', count + '자', '형식 확인 완료. 사실·연출·공개 승인 별도.');
