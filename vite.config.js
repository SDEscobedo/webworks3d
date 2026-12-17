import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { pages, renderHead, SITE_URL } from './src/seo.js'

// Writes each page's title, description and share-preview tags into the HTML,
// so search engines and link previews see them without running JavaScript:
// - index.html gets the landing page's tags (dev and build)
// - the build adds _pages/g-<Game>.html (and other pages) with that page's tags,
//   a _redirects rule for each, sitemap.xml, and keeps the SPA fallback last
function seoPages() {
  const START = '<!-- seo:start -->', END = '<!-- seo:end -->'
  const block = (page) => `${START}\n    ${renderHead(page)}\n    ${END}`
  let outDir = 'dist'
  return {
    name: 'seo-pages',
    configResolved(config) { outDir = resolve(config.root, config.build.outDir) },
    transformIndexHtml(html) {
      return html.replace(/<!-- seo -->/, block(pages[0]))
    },
    closeBundle() {
      const indexHtml = readFileSync(resolve(outDir, 'index.html'), 'utf8')
      const re = new RegExp(`${START}[\\s\\S]*?${END}`)
      if (!re.test(indexHtml)) throw new Error('seo-pages: tags missing from dist/index.html')
      const rules = []
      for (const page of pages) {
        if (page.path === '/') continue
        // Kept apart from the page's own path: when a file matches the address
        // (g/SixDays.html for /g/SixDays), Netlify redirects to a lowercase
        // address (/g/sixdays). Under /_pages/ only the rewrite rule serves it.
        const file = `/_pages/${page.path.slice(1).replace(/\//g, '-')}.html`
        mkdirSync(dirname(resolve(outDir, `.${file}`)), { recursive: true })
        writeFileSync(resolve(outDir, `.${file}`), indexHtml.replace(re, block(page)))
        rules.push(`${page.path} ${file} 200`)
      }
      const redirects = readFileSync(resolve(outDir, '_redirects'), 'utf8')
      writeFileSync(resolve(outDir, '_redirects'), `${rules.join('\n')}\n${redirects}`)
      const urls = pages.filter((p) => p.inSitemap)
        .map((p) => `  <url><loc>${SITE_URL}${p.path}</loc></url>`).join('\n')
      writeFileSync(resolve(outDir, 'sitemap.xml'),
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`)
    },
  }
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [vue(), seoPages()]
})
