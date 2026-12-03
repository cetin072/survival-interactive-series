import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// @ts-expect-error Build-only Node module; never shipped to the browser.
import { publicKnowledgeModule } from '../scripts/lib/knowledge-public.mjs'
// @ts-expect-error Build-only Node module; never shipped to the browser.
import { loadPublicWikiData } from '../scripts/lib/wiki-public-sources.mjs'

// @ts-expect-error Build-only source mapping.
import {approvedBagArticles,publicationFiles} from '../scripts/lib/bag-item-publication.mjs'

// @ts-expect-error Build-only validation.
import { loadReaderWikiSeeds, readerWikiProjection } from '../scripts/lib/reader-wiki-seed.mjs'

const archiveBuildRef = process.env.ARCHIVE_BUILD_REF ?? process.env.COMMIT_REF ?? process.env.CF_PAGES_COMMIT_SHA ?? process.env.GITHUB_SHA ?? 'unknown'
let publicWikiData: ReturnType<typeof loadPublicWikiData> | undefined

export default defineConfig({
  plugins: [react(), {
    name: 'knowledge-public',
    resolveId(id) { if (id === 'virtual:knowledge-public') return '\0knowledge-public' },
    async load(id) {
      if (id === '\0knowledge-public') return 'export default ' + await publicKnowledgeModule()
    },
  }, {
    name: 'archive-public-sources',
    buildStart() { publicWikiData = undefined },
    watchChange() { publicWikiData = undefined },
    resolveId(id) {
      if (id === 'virtual:wiki-sources' || id === 'virtual:archive-public-transcripts') return '\0' + id
    },
    async load(id) {
      if (id !== '\0virtual:wiki-sources' && id !== '\0virtual:archive-public-transcripts') return
      const data = await (publicWikiData ??= loadPublicWikiData())
      for (const file of data.files) this.addWatchFile(file)
      return 'export default ' + JSON.stringify(id === '\0virtual:wiki-sources' ? data.sources : data.transcripts)
    },
  }, {
    name: 'reader-wiki-seeds',
    resolveId(id) { if (id === 'virtual:reader-wiki-seeds') return '\0reader-wiki-seeds' },
    async load(id) {
      if (id !== '\0reader-wiki-seeds') return
      const seeds = await loadReaderWikiSeeds()
      // Approval digest changes trigger a fresh dev/Preview projection.
      this.addWatchFile('../content/wiki/PUBLIC_APPROVALS.json')
      for (const seed of seeds) {
        this.addWatchFile('../content/wiki/' + seed.chronicleId + '/SEED.json')
        this.addWatchFile('../content/stories/' + seed.chronicleId + '/BOOK.json')
      }
      return 'export default ' + JSON.stringify(readerWikiProjection(seeds))
    },
  }, {
    name: 'bag-item-public-search',
    resolveId(id) { if (id === 'virtual:bag-knowledge-public') return '\0bag-knowledge-public' },
    async load(id) {
      if (id !== '\0bag-knowledge-public') return
      const approved = await approvedBagArticles()
      for (const file of publicationFiles) this.addWatchFile(file.pathname)
      for (const item of approved) this.addWatchFile(item.source)
      return 'export default ' + JSON.stringify(approved.map(({ id, title, summary, href, keyword, publishedAt }) => ({ id, title, summary, href, keyword, publishedAt })))
    },
  }, {
    name: 'archive-build-ref',
    transformIndexHtml(html) {
      return html.replace('</head>', `  <meta name="archive-build-ref" content="${archiveBuildRef}" />\n  </head>`)
    },
  }],
})
