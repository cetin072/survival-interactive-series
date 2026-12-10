import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const source = new URL('../public/', import.meta.url)
const { THEME } = JSON.parse(await readFile(new URL('../site-config.json', import.meta.url)))
const marks = {}
for (const name of ['site', 'app']) {
  marks[name] = await readFile(new URL(`barodaebi/brand/mark-${name}.svg`, source), 'utf8')
}
async function markImage(name, size, square = false) {
  let svg = marks[name].replace('<svg ', `<svg width="${size}" height="${size}" `)
  if (square) svg = svg.replace(' rx="15"', '')
  return loadImage(Buffer.from(svg))
}
async function icon(name, size, square = false, inset = 0) {
  const canvas = createCanvas(size, size)
  const ctx = canvas.getContext('2d')
  if (inset) {
    ctx.fillStyle = name === 'site' ? THEME.brand : THEME.accent
    ctx.fillRect(0, 0, size, size)
  }
  const side = size - inset * 2
  ctx.drawImage(await markImage(name, side, square), inset, inset, side, side)
  return canvas.encode('png')
}
// ICO permits PNG entries. Each directory record points at its own full raster.
async function favicon() {
  const sizes = [16, 32, 48]
  const entries = await Promise.all(sizes.map(size => icon('site', size)))
  const header = Buffer.alloc(6 + 16 * sizes.length)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(sizes.length, 4)
  let offset = header.length
  sizes.forEach((size, index) => {
    const at = 6 + 16 * index
    header[at] = header[at + 1] = size
    header.writeUInt16LE(1, at + 4)
    header.writeUInt16LE(32, at + 6)
    header.writeUInt32LE(entries[index].length, at + 8)
    header.writeUInt32LE(offset, at + 12)
    offset += entries[index].length
  })
  return Buffer.concat([header, ...entries])
}

export async function writeIcons(root) {
  for (const [path, bytes] of [
    ['favicon.svg', marks.site], ['favicon.ico', await favicon()],
    ['apple-touch-icon.png', await icon('site', 180, true)],
    ['barodaebi/home-192.png', await icon('site', 192)],
    ['barodaebi/home-512.png', await icon('site', 512)],
    ['barodaebi/home-maskable-512.png', await icon('site', 512, true, 52)],
    ['bag-lab/icons/apple-touch-icon.png', await icon('app', 180, true)],
    ['bag-lab/icons/bag-192.png', await icon('app', 192)],
    ['bag-lab/icons/bag-512.png', await icon('app', 512)],
    ['bag-lab/icons/bag-maskable-512.png', await icon('app', 512, true, 52)],
  ]) await writeFile(new URL(path, root), bytes)
}

function fitTitle(ctx, text) {
  // Prefer a word boundary nearest the middle. Extremely long single words
  // can wrap between graphemes. Never trim characters to make the title fit.
  const chars = [...new Intl.Segmenter('ko').segment(text)].map(part => part.segment)
  const splits = chars.map((_, i) => i).slice(1)
  for (let size = 82; size > 0; size--) {
    ctx.font = `bold ${size}px PretendardOG`
    const width = line => ctx.measureText(line).width
    if (width(text) <= 1040) return {size, lines:[text]}
    const candidates = splits.map(i => {
      const left = chars.slice(0, i).join('').trimEnd()
      const right = chars.slice(i).join('').trimStart()
      return {lines:[left, right], width:Math.max(width(left), width(right)), word:/\s/.test(chars[i-1])}
    }).filter(pair => pair.width <= 1040)
    candidates.sort((a, b) => Number(b.word) - Number(a.word) || a.width - b.width)
    if (candidates.length) return {size, lines:candidates[0].lines}
  }
  throw new Error('Title does not fit: ' + text)
}

export async function writeShareImages(root, entries, categories) {
  if (!GlobalFonts.registerFromPath(fileURLToPath(new URL('barodaebi/fonts/pretendard-1.3.9.woff2', source)), 'PretendardOG'))
    throw new Error('Cannot load the bundled Pretendard font')
  const directory = new URL('barodaebi/share/', root)
  await mkdir(directory, {recursive:true})
  for (const kind of ['site', 'app', ...entries]) {
    const article = typeof kind === 'object'
    const app = kind === 'app'
    if (article && kind.ogImage) continue
    const canvas = createCanvas(1200, 630)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = article ? THEME.bg : app ? THEME.accent : THEME.brand
    ctx.fillRect(0, 0, 1200, 630)
    if (article) {
      ctx.fillStyle = THEME.accent
      ctx.font = 'bold 34px PretendardOG'
      ctx.fillText(categories[kind.category].name, 80, 106)
      ctx.fillStyle = THEME.brand
      const {size, lines} = fitTitle(ctx, kind.title)
      lines.forEach((line, index) => ctx.fillText(line, 80, 330 + (index - (lines.length-1)/2) * size * 1.25))
      ctx.drawImage(await markImage('site', 58), 80, 500)
      ctx.font = 'bold 34px PretendardOG'
      ctx.fillText('바로대비', 156, 544)
    } else {
      ctx.drawImage(await markImage(app ? 'app' : 'site', 280), 90, 175)
      ctx.fillStyle = 'white'
      ctx.font = 'bold 86px PretendardOG'
      ctx.fillText(app ? '내 생존가방' : '바로대비', 425, 315)
      ctx.font = '40px PretendardOG'
      ctx.fillText(app ? '챙긴 물품, 점검일까지 기록' : '바로 쓰는 재난 대비', 430, 398)
    }
    const file = article ? kind.id + '.png' : app ? '../../bag/share.png' : 'site.png'
    await writeFile(new URL(file, directory), await canvas.encode('png'))
  }
}
