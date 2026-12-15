// Package a single approved scene for the static site. No external services.
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { readFile, writeFile, unlink } from 'node:fs/promises'
import { illustrations } from '../../content/barodaebi/illustrations.mjs'

const [slug, source, description] = process.argv.slice(2)
const alt = description?.trim()
if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug || '') || !source || !alt || /[\r\n]/.test(alt)) {
  throw Error('사용법: node archive/web/lib/prepare-guide-image.mjs <slug> <로컬 원본 파일> "<그림 설명>"')
}
if (Object.hasOwn(illustrations, slug)) throw Error('이미 등록한 그림 · ' + slug)
const photo = await loadImage(await readFile(source))
if (photo.width < 1200 || photo.height < 675) throw Error('원본은 1200×675 이상이어야 해요.')
const canvas = createCanvas(1200, 675)
const ratio = Math.max(1200 / photo.width, 675 / photo.height)
const w = photo.width * ratio, h = photo.height * ratio
const context = canvas.getContext('2d')
context.imageSmoothingQuality = 'high'
context.drawImage(photo, (1200 - w) / 2, (675 - h) / 2, w, h)
const root = new URL('../../content/barodaebi/', import.meta.url)
const image = new URL(`illustrations/${slug}.webp`, root)
const index = new URL('illustrations.mjs', root)
const before = await readFile(index, 'utf8')
if (!before.endsWith(',\n}\n')) throw Error('그림 목록 형식을 확인하세요.')
const row = `  '${slug}': ${JSON.stringify(alt)},\n`
await writeFile(image, await canvas.encode('webp', 81), { flag: 'wx' })
try {
  await writeFile(index, before.slice(0, -2) + row + '}\n')
} catch (error) {
  await unlink(image)
  throw error
}
console.log('WebP 1200×675 · ' + slug)
