
export function recordMetric(event) {
  if (event !== 'bag-first-save' && event !== 'inventory-download') return
  fetch('/api/metrics/' + event, {
    method: 'POST', keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer',
  }).catch(() => {})
}

document.addEventListener('click', event => {
  if (event.target instanceof Element && event.target.closest('[data-metric="inventory-download"]')) {
    recordMetric('inventory-download')
  }
})
document.addEventListener('bag-first-save', () => recordMetric('bag-first-save'), { once: true })
