// Page titles, descriptions and share previews (Open Graph and Twitter cards).
// The build (vite.config.js) writes these tags into index.html and into a
// copy of it for each game, so link previews and search engines see them
// without running JavaScript. The router updates them when you move between
// pages in the browser. Add a game in games.js and it is picked up here.
import games from './components/Games/games.js'

export const SITE_URL = 'https://webworks3d.sdescobedo.com'
export const SITE_NAME = 'Web Works 3D'

// Share images are 1200x630 JPEGs in public/og/ (made by scripts/make-og-images.py)
const OG = { width: 1200, height: 630, type: 'image/jpeg' }

const home = {
    path: '/',
    title: 'Web Works 3D: free three.js games in your browser',
    description: 'Free 3D browser games made with three.js: mine asteroids, sling probes round planets, fly near light speed, build rockets and survive Earth\'s past.',
    image: '/og/home.jpg',
    imageAlt: 'Four Web Works 3D games side by side: Six Days, Orbit Slinger, Asteroid Miner and Ascent',
}

// Plain page that is not a card on the landing page
const extra = [
    {
        path: '/p/Particles',
        title: `Particles | ${SITE_NAME}`,
        description: 'A three.js particle experiment from Web Works 3D.',
        image: home.image,
        imageAlt: home.imageAlt,
        inSitemap: false,
    },
]

export const pages = [
    { ...home, inSitemap: true },
    ...games.map((g) => ({
        path: g.route,
        title: `${g.title}: free browser game | ${SITE_NAME}`,
        description: g.description,
        image: `/og/${g.cover.split('/').pop().replace(/-cover\.webp$/, '')}.jpg`,
        imageAlt: g.alt,
        inSitemap: true,
    })),
    ...extra,
]

export function pageFor(path) {
    // the router matches paths without regard to case, so do the same here
    const page = pages.find((p) => p.path.toLowerCase() === path.toLowerCase())
    return page || { ...home, path }
}

const abs = (p) => SITE_URL + p
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// The tags, as [tag, key attribute, key, value attribute, value]
function tags(page) {
    const url = abs(page.path)
    return [
        ['meta', 'name', 'description', 'content', page.description],
        ['link', 'rel', 'canonical', 'href', url],
        ['meta', 'property', 'og:type', 'content', 'website'],
        ['meta', 'property', 'og:site_name', 'content', SITE_NAME],
        ['meta', 'property', 'og:locale', 'content', 'en_US'],
        ['meta', 'property', 'og:url', 'content', url],
        ['meta', 'property', 'og:title', 'content', page.title],
        ['meta', 'property', 'og:description', 'content', page.description],
        ['meta', 'property', 'og:image', 'content', abs(page.image)],
        ['meta', 'property', 'og:image:secure_url', 'content', abs(page.image)],
        ['meta', 'property', 'og:image:type', 'content', OG.type],
        ['meta', 'property', 'og:image:width', 'content', String(OG.width)],
        ['meta', 'property', 'og:image:height', 'content', String(OG.height)],
        ['meta', 'property', 'og:image:alt', 'content', page.imageAlt],
        ['meta', 'name', 'twitter:card', 'content', 'summary_large_image'],
        ['meta', 'name', 'twitter:title', 'content', page.title],
        ['meta', 'name', 'twitter:description', 'content', page.description],
        ['meta', 'name', 'twitter:image', 'content', abs(page.image)],
        ['meta', 'name', 'twitter:image:alt', 'content', page.imageAlt],
    ]
}

// HTML for the <head>, used at build time
export function renderHead(page) {
    const lines = [`<title>${esc(page.title)}</title>`]
    for (const [tag, k, key, v, value] of tags(page)) {
        lines.push(`<${tag} ${k}="${key}" ${v}="${esc(value)}" />`)
    }
    return lines.join('\n    ')
}

// Update the tags in the browser after a route change
export function applyHead(path) {
    const page = pageFor(path)
    document.title = page.title
    for (const [tag, k, key, v, value] of tags(page)) {
        let el = document.head.querySelector(`${tag}[${k}="${key}"]`)
        if (!el) {
            el = document.createElement(tag)
            el.setAttribute(k, key)
            document.head.appendChild(el)
        }
        el.setAttribute(v, value)
    }
}
