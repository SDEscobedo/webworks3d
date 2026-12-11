import { BufferAttribute, BufferGeometry, Mesh, Vector3 } from 'three'
import { tileDirection, makeTile } from './terrain.mjs'
import { RADIUS } from './planet.mjs'

const roots = Array.from({ length: 6 }, (_, face) => ({ face, level: 0, x: 0, y: 0 }))
const key = tile => `${tile.face}/${tile.level}/${tile.x}/${tile.y}`
const radius = RADIUS / 1000

export function createChunks(scene, material, quality) {
    const tiles = new Map()
    const completed = []
    const worker = new Worker(new URL('./terrain.worker.js', import.meta.url), { type: 'module' })
    let working = 0
    let revision = 0
    let drawn = []
    let stagedCount = 0
    const focus = new Vector3()
    const targetNormal = new Vector3()
    const surfaceNormal = new Vector3()
    const cameraNormal = new Vector3()

    function install(record, data) {
        const geometry = new BufferGeometry()
        geometry.setAttribute('position', new BufferAttribute(data.vertices, 3))
        geometry.setAttribute('normal', new BufferAttribute(data.normals, 3))
        geometry.setAttribute('climate', new BufferAttribute(data.climate, 2))
        geometry.setIndex(new BufferAttribute(data.indices, 1))
        geometry.computeBoundingSphere()
        record.mesh = new Mesh(geometry, material)
        record.mesh.frustumCulled = false
        record.mesh.visible = false
        scene.add(record.mesh)
    }

    function get(tile) {
        const id = key(tile)
        if (!tiles.has(id)) {
            const centre = new Vector3(...tileDirection(tile, 0.5, 0.5)).multiplyScalar(radius)
            const size = radius * 1.57 / 2 ** tile.level
            tiles.set(id, { tile, centre, size, last: revision })
        }
        const record = tiles.get(id)
        record.last = revision
        return record
    }

    function children({ tile: { face, level, x, y } }) {
        return [get({ face, level: level + 1, x: x * 2, y: y * 2 }),
            get({ face, level: level + 1, x: x * 2 + 1, y: y * 2 }),
            get({ face, level: level + 1, x: x * 2, y: y * 2 + 1 }),
            get({ face, level: level + 1, x: x * 2 + 1, y: y * 2 + 1 })]
    }

    worker.onmessage = ({ data }) => {
        working--
        completed.push(data)
    }
    worker.onerror = event => console.error('Entry terrain worker:', event.message)

    // A small, continuous fallback globe covers the first frame while workers refine it.
    for (const root of roots) install(get(root), makeTile(root, 18))

    function update(origin, camera, local, staged) {
        revision++
        for (let i = 0; i < quality.uploads && completed.length; i++) {
            const { tile, geometry } = completed.shift()
            install(get(tile), geometry)
        }
        for (const record of drawn) record.mesh.visible = false
        const cameraWorld = focus.copy(camera.position).add(origin)
        const height = Math.max(0.001, cameraWorld.length() - radius)
        cameraNormal.copy(cameraWorld).normalize()
        const horizon = radius / (radius + height)
        const pending = new Set()
        const maxLevel = local || staged ? quality.level : quality.orbitLevel
        const active = []
        function score(record) {
            return record.size / Math.max(0.012, height * 0.67, cameraWorld.distanceTo(record.centre) - record.size * 0.4)
        }
        function visible(record) {
            return cameraNormal.dot(surfaceNormal.copy(record.centre).normalize()) + record.size / radius * 1.3 + 0.006 >= horizon
        }
        const refinable = []
        for (const tile of roots) {
            const record = get(tile)
            if (visible(record)) {
                active.push(record)
                refinable.push(record)
            }
        }
        const threshold = local || staged ? quality.error : quality.error * 1.35
        while (refinable.length && active.length + 3 <= quality.tiles) {
            refinable.sort((a, b) => score(b) - score(a))
            const record = refinable.shift()
            if (record.tile.level >= maxLevel || score(record) < threshold) continue
            const next = children(record)
            for (const child of next) {
                if (!child.mesh && !child.requested) pending.add(child)
            }
            if (next.every(child => child.mesh)) {
                active.splice(active.indexOf(record), 1, ...next.filter(visible))
                refinable.push(...next.filter(visible))
            }
        }
        const ordered = [...pending].sort((a, b) => score(b) - score(a))
        while (working + completed.length < quality.uploads * 3 && ordered.length) {
            const record = ordered.shift()
            record.requested = true
            working++
            worker.postMessage({ tile: record.tile, segments: quality.segments })
        }
        // The staged quadtree is built invisibly. Collapse it to the orbital
        // selection until handoff so close-in detail only enters the view under plasma.
        const orbit = new Set()
        if (!local) {
            for (const record of active) {
                const { face, level, x, y } = record.tile
                let selected = record
                for (let ancestor = level - 1; ancestor >= 0; ancestor--) {
                    const span = 2 ** (level - ancestor)
                    const parent = get({ face, level: ancestor, x: Math.floor(x/span), y: Math.floor(y/span) })
                    if (ancestor >= quality.orbitLevel || score(parent) < quality.error*1.85) selected = parent
                }
                orbit.add(selected)
            }
        }
        drawn = local ? active : [...orbit]
        stagedCount = active.length
        const nearest = active.reduce((closest, record) => !closest ||
            targetNormal.copy(record.centre).normalize().dot(cameraNormal) >
                surfaceNormal.copy(closest.centre).normalize().dot(cameraNormal) ? record : closest, null)
        const ready = Boolean(nearest?.tile.level >= 3)
        for (const record of drawn) {
            record.mesh.position.copy(record.centre).sub(origin)
            record.mesh.visible = true
        }
        if (tiles.size > quality.cache) {
            const oldest = [...tiles.entries()].sort((a, b) => a[1].last - b[1].last)
            for (const [id, record] of oldest) {
                if (tiles.size <= quality.cache || revision - record.last < 18) break
                if (record.tile.level === 0 || (record.requested && !record.mesh)) continue
                if (record.mesh) {
                    scene.remove(record.mesh)
                    record.mesh.geometry.dispose()
                }
                tiles.delete(id)
            }
        }
        return ready
    }

    return {
        update,
        dispose() {
            worker.terminate()
            for (const record of tiles.values()) record.mesh?.geometry.dispose()
        },
        stats: () => ({ visible: drawn.length, staged: stagedCount, cached: [...tiles.values()].filter(record => record.mesh).length, working }),
    }
}
