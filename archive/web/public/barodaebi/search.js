
const query = new URLSearchParams(location.search).get('q')?.trim().slice(0, 100) ?? ''
const box = document.getElementById('site-query')
const status = document.getElementById('search-status')
const results = document.getElementById('search-results')
box.value = query

const normalize = value => String(value ?? '').normalize('NFC').toLowerCase().replace(/\s+/g, '')
function rank(entry, query) {
  const normalized = normalize(query)
  const terms = query.toLowerCase().split(/\s+/).map(normalize).filter(Boolean)
  const title = normalize(entry.title)
  const summary = normalize(entry.summary)
  const aliases = entry.aliases.map(normalize)
  if (aliases.includes(normalized)) return 500
  if (title === normalized) return 450
  if (title.includes(normalized)) return 350
  if (aliases.some(alias => alias.length >= 2 && normalized.includes(alias))) return 310
  if (summary.includes(normalized)) return 250
  if (terms.every(term => [title, summary, ...aliases].some(value => value.includes(term)))) return 180
  return 0
}
if (!query) status.textContent = '검색어를 입력하세요.'
else {
  try {
    const response = await fetch('/barodaebi/search-index.json')
    if (!response.ok) throw new Error('search index unavailable')
    const index = await response.json()
    const matches = index.map(entry => ({ entry, score: rank(entry, query) }))
      .filter(match => match.score > 0).sort((a, b) => b.score - a.score)
    status.textContent = matches.length ? `${matches.length}개를 찾았습니다.` : '검색 결과가 없습니다.'
    results.replaceChildren(...matches.slice(0, 25).map(({ entry }) => {
      const item = document.querySelector('#result-row').content.firstElementChild.cloneNode(true)
      item.querySelector('a').href = entry.href
      item.querySelector('strong').textContent = entry.title
      item.querySelector('small').textContent = entry.caption || ''
      return item
    }))
  } catch {
    status.textContent = '검색 목록을 불러오지 못했습니다. 잠시 후 페이지를 새로고침하거나 생존 지식 목록을 이용해 주세요.'
  }
}
