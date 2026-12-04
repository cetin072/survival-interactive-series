const card = document.querySelector('#card');
const entries = [...card.querySelectorAll('dd')].map(cell => ({
  label: cell.previousElementSibling.textContent,
  field: document.getElementById(cell.dataset.key),
  cell
}));
const buttons = [...document.querySelectorAll('.actions button')];
const status = document.querySelector('#status');
function refresh() {
  for (const {field, cell} of entries) cell.textContent = field.value.trim() || '—';
  const empty = entries.every(({field}) => !field.value.trim());
  for (const button of buttons) button.disabled = empty;
  status.textContent = '';
}
document.querySelector('#fields').addEventListener('input', refresh);
refresh();

async function renderImage() {
  const family = getComputedStyle(card).fontFamily;
  await document.fonts.load(`600 32px ${family}`, '가');
  const canvas = document.createElement('canvas');
  canvas.width = 840;
  const ctx = canvas.getContext('2d');
  const font = `600 32px ${family}`;
  ctx.font = font;
  const rows = entries.map(({label, cell}) => {
    const lines = [''];
    for (const ch of cell.textContent) {
      if (ctx.measureText(lines.at(-1) + ch).width > 740) lines.push('');
      lines[lines.length - 1] += ch;
    }
    return {label, lines};
  });
  canvas.height = 205 + rows.reduce((height, row) => height + 65 + 46 * row.lines.length, 0);
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 840, canvas.height);
  ctx.fillStyle = '#243754'; ctx.fillRect(0, 0, 840, 140);
  ctx.fillStyle = '#fff'; ctx.font = `24px ${family}`; ctx.fillText('바로대비', 48, 50);
  ctx.font = `bold 40px ${family}`; ctx.fillText('우리 가족 비상연락 카드', 48, 108);
  let y = 196;
  for (const {label, lines} of rows) {
    ctx.fillStyle = '#48596e'; ctx.font = `26px ${family}`; ctx.fillText(label, 48, y);
    ctx.font = font; ctx.fillStyle = '#243754';
    for (const line of lines) { y += 46; ctx.fillText(line, 48, y); }
    y += 65;
  }
  return new Promise((resolve, reject) => canvas.toBlob(blob =>
    blob ? resolve(blob) : reject(new Error('PNG')), 'image/png'));
}
const filename = '가족-비상연락-카드.png';
function download(blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
async function exportCard(share) {
  try {
    const blob = await renderImage();
    const file = new File([blob], filename, {type:'image/png'});
    if (share && navigator.canShare?.({files:[file]})) {
      await navigator.share({files:[file]});
      status.textContent = '카드 이미지를 공유했어요.';
    } else {
      download(blob);
      status.textContent = share ? '이 기기는 파일 공유를 지원하지 않아 이미지를 내려받아요. 저장된 이미지를 가족에게 보내세요.' : '카드 이미지를 내려받아요.';
    }
  } catch (error) {
    status.textContent = error.name === 'AbortError' ? '공유를 취소했어요.' : '이미지를 내보내지 못했어요. 이미지 저장이나 인쇄를 이용해 주세요.';
  }
}
document.querySelector('#save').onclick = () => exportCard(false);
document.querySelector('#share').onclick = () => exportCard(true);
document.querySelector('#print').onclick = async () => {
  await document.fonts.ready;
  window.print();
};
