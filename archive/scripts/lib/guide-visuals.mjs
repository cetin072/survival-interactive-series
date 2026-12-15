// Render the optional manuscript illustrations into the initial article HTML.
import { esc } from './bag-item-article.mjs'

const icon = name => `<svg class="glance-icon" width="24" height="24" aria-hidden="true" focusable="false"><use href="/barodaebi/guide-icons.svg#${esc(name)}"/></svg>`
const list = (style, rows, render, tag = 'ul') =>
  `<${tag} class="glance-${style}">${rows.map(row => `<li>${render(row)}</li>`).join('')}</${tag}>`

const layouts = {
  flow: rows => list('flow', rows, row => `
    <span class="glance-situation">${icon(row.icon)}<span>${esc(row.when)}</span></span>
    <span class="glance-arrow" aria-hidden="true">→</span>
    <strong class="glance-outcome ${row.status === 'contact' ? 'is-contact' : ''}">${esc(row.text)}</strong>`),
  actions: rows => list('actions', rows, row => `${icon(row.icon)}<strong>${esc(row.text)}</strong>`),
  facts: (rows, guide) => `<dl class="glance-facts">${rows.map(row => {
    const href = row.section ? '#part-' + row.section : guide.sources?.[row.source]?.url
    const text = href ? `<a href="${esc(href)}">${esc(row.text)}</a>` : esc(row.text)
    return `<div><dt>${icon(row.icon)}${esc(row.label)}</dt><dd>${text}</dd></div>`
  }).join('')}</dl>`,
  steps: rows => list('steps', rows, ({ icon: name, text }) =>
    `${icon(name)}<strong>${esc(text)}</strong>`, 'ol'),
  checklist: (rows, guide, bagUrl, bagLabel) => list('checks', rows, row =>
    `<label><input type="checkbox"><span>${esc(guide.checks[row.check])}</span></label>`) +
    (bagUrl ? `<a class="btn primary glance-record" href="${esc(bagUrl)}">${icon('bag')}${esc(bagLabel)}</a>` : ''),
}

export function guideVisuals(guide, bagUrl, bagLabel = '생존가방에 기록하기') {
  if (!guide.visuals?.length) return ''
  const panels = guide.visuals.map(({ type, title, rows }) =>
    `<section class="glance-panel" id="${type === 'checklist' ? 'checklist' : 'glance-' + type}"><h3>${esc(title)}</h3>${layouts[type](rows, guide, bagUrl, bagLabel)}</section>`)
  return `<section class="guide-glance" id="at-a-glance" aria-labelledby="glance-title">
    <div class="glance-heading"><h2 id="glance-title">한눈에 보기</h2><a href="#details">자세한 설명 ↓</a></div>
    ${panels.join('')}</section>`
}
