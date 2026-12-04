// Legacy URLs use the query string (or root search hash) to select the React app.
const { script, style } = document.currentScript.dataset
const operator = /^\/operator(?:\/|$)/.test(location.pathname)
if (operator || new URLSearchParams(location.search).has('view') || location.hash === '#site-search') {
  const css = document.createElement('link')
  css.rel = 'stylesheet'
  css.href = style
  document.head.append(css)
  const app = document.createElement('div')
  app.id = 'root'
  document.body.append(app)
  const entry = document.createElement('script')
  entry.type = 'module'
  entry.src = script
  entry.addEventListener('load', () => {
    document.getElementById('static-site').hidden = true
    document.querySelectorAll('[data-static-style]').forEach(link => { if (!link.href.endsWith('/barodaebi/typography.css')) link.remove() })
    document.body.removeAttribute('data-category')
  })
  document.head.append(entry)
}
