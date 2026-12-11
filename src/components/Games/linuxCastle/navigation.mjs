import { blocked, clearSegment, nav, routeBetween } from './level.mjs'

// Find a collision-checked approach from wherever the visitor resumed the tour.
export function walkRoute(from, destination) {
    const nearby = Object.keys(nav).sort((a, b) => distance(from, nav[a]) - distance(from, nav[b]))
    const direct = nearby.find(id => clearSegment(from, nav[id]))
    if (direct) return routeBetween(direct, destination).map(id => nav[id])

    const step = .65
    const pending = [{ ...from, previous: null }]
    const seen = new Set()
    for (const point of pending) {
        const connection = nearby.find(id => distance(point, nav[id]) < 7 && clearSegment(point, nav[id]))
        if (connection) {
            const approach = []
            for (let cell = point; cell.previous; cell = cell.previous) approach.unshift(cell)
            return [...approach, ...routeBetween(connection, destination).map(id => nav[id])]
        }
        for (const [dx, dz] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
            const x = point.x + dx
            const z = point.z + dz
            const key = `${Math.round((x - from.x) / step)},${Math.round((z - from.z) / step)}`
            if (seen.has(key) || distance({ x, z }, from) > 32 || blocked(x, z) || !clearSegment(point, { x, z })) continue
            seen.add(key)
            pending.push({ x, z, previous: point })
        }
    }
    return []
}

function distance(a, b) {
    return Math.hypot(a.x - b.x, a.z - b.z)
}
