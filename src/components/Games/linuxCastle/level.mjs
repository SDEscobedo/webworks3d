import { byId, halls } from './guide.mjs'

export const spawn = { x: 0, z: 34 }
export const radius = 0.33
export const bounds = { left: -43, right: 43, top: -163, bottom: 49 }
export const walls = []
export const doors = []
export const fixtures = []
const node = (x, z) => ({ x, z })
const roomX = 9
const halfWidth = 8.2
const doorWidth = 3.2

function wall(x, z, w, d, bottom, height, type = 'stone') {
    walls.push({ x, z, w, d, bottom, height, type })
}

function opening(x, z, axis, width, id) {
    doors.push({ x, z, axis, width, id })
}

function roomWalls(x, z, depth, width, low, top, entrance, id, type) {
    const sideX = x - entrance * depth / 2
    const wing = (width - doorWidth) / 2
    const offset = doorWidth / 2 + wing / 2
    wall(x, z - width / 2, depth, .55, low, top - low, type)
    wall(x, z + width / 2, depth, .55, low, top - low, type)
    wall(x + entrance * depth / 2, z, .55, width, low, top - low, type)
    for (const side of [-1, 1]) {
        wall(sideX, z + side * offset, .65, wing, low, top - low, type)
    }
    opening(sideX, z, 'x', doorWidth, id)
}

wall(-19.5, 15, 34, 1.5, 0, 6.3)
wall(19.5, 15, 34, 1.5, 0, 6.3)
wall(-36.5, -70, 1.4, 171, 0, 5.3)
wall(36.5, -70, 1.4, 171, 0, 5.3)
wall(0, -155.5, 73, 1.4, 0, 5.8)
wall(-2.6, 11.4, .6, 7.5, 0, 7.4)
wall(2.6, 11.4, .6, 7.5, 0, 7.4)
opening(0, 15, 'z', 4.95, 'gate')

export const homes = [
    { x: -9, z: 31, side: -1, label: 'Shell house', color: '#b16549' },
    { x: 10, z: 30, side: 1, label: 'Daemon house', color: '#4f7066' },
    { x: -15.5, z: 22, side: -1, label: 'Process cottages', color: '#8f694b' },
]
for (const home of homes) roomWalls(home.x, home.z, 5.3, 5, 0, 2.75, home.side, home.label, 'plaster')

export function profile(hall) {
    if (hall.id === 'network') return [[0, 0], [4, 0], [8, 1.55], [10, 1.55], [14, 3.1], [16, 3.1], [20, 4.65], [24, 4.65]]
    if (hall.id === 'arch') return [[0, 0], [3, 0], [9, -2.6], [17, -2.6]]
    if (hall.id === 'memory') return [[0, 0], [10, 0], [14, -1.45], [17, -1.45]]
    return [[0, 0], [hall.depth, 0]]
}

for (const hall of halls) {
    hall.x = hall.side * (roomX + hall.depth / 2)
    hall.roof = hall.id === 'network' ? 11.5 : hall.id === 'scheduler' ? 8.5 : hall.id === 'irq' ? 9.3 : 5.9
    const low = Math.min(...profile(hall).map(point => point[1]))
    roomWalls(hall.x, hall.z, hall.depth, halfWidth * 2, low, hall.roof, hall.side, hall.id, 'stone')
    hall.plaque = { x: hall.side * 12, z: hall.z + 1.95 }
    hall.station = node(hall.side * 12, hall.z)
    hall.threshold = node(hall.side * 7, hall.z)
    const hasBays = hall.id === 'vfs' || hall.id === 'drivers'
    if (hasBays) {
        for (const v of [-1, 1]) {
            for (const u of [4.65, 7.55, 10.45, 13.35]) {
                wall(hall.side * (roomX + u), hall.z + v * 6.25, .26, 3.8, 0, 2.72, 'partition')
            }
        }
    }
    hall.exhibitPoints = hall.exhibits.map((_, index) => {
        let u = 6.1 + Math.floor(index / 2) * 2.9
        if (hall.id === 'scheduler') u = 10.8
        if (hall.id === 'network') u = [22, 16, 10, 3.4][index]
        if (hall.id === 'arch') u = [10.5, 12.5, 14.8][index]
        if (hall.id === 'memory') u = [5.3, 7.5, 10.4, 15.3][index]
        const v = (index % 2 ? 1 : -1) * (hasBays ? 4.6 : 3.55)
        const point = { x: hall.side * (roomX + u), z: hall.z + v }
        fixtures.push({ ...point, w: 1.65, d: 1.35 })
        return point
    })
}

byId.town.station = spawn
byId.town.plaque = { x: 3.05, z: 29.9 }
byId.town.exhibitPoints = [node(-4.4, 25), node(-8.9, 30), node(9.8, 31)]
byId.gate.station = node(0, 11.9)
byId.gate.plaque = node(1.95, 10.7)
byId.gate.exhibitPoints = [node(-2.15, 12.7), node(3.45, 16.45), node(2.1, 14.5)]

export function floorHeight(x, z) {
    const hall = halls.find(item => item.side * x > roomX && item.side * x <= roomX + item.depth + 0.3 && Math.abs(item.z - z) <= halfWidth + 0.3)
    if (!hall) return 0
    const u = hall.side * x - roomX
    const points = profile(hall)
    for (let i = 1; i < points.length; i++) {
        const [end, height] = points[i]
        if (u <= end) {
            const [start, previous] = points[i - 1]
            return previous + (height - previous) * (u - start) / (end - start)
        }
    }
    return points.at(-1)[1]
}

function overlaps(x, z, { x: cx, z: cz, w, d }) {
    const dx = Math.max(0, Math.abs(x - cx) - w / 2)
    const dz = Math.max(0, Math.abs(z - cz) - d / 2)
    return dx * dx + dz * dz < radius * radius
}

for (const u of [2.5, 9, 15, 21]) {
    for (const side of [-1, 1]) fixtures.push({ x: 9 + u, z: byId.network.z + side * 1.66, w: .39, d: .39 })
}

const towerFootprints = [[5.25, 14.35, 2.5], [34.2, 13.6, 2.7], [34.6, -153.7, 2.35]]
export function blocked(x, z, doorOpenness = () => 1) {
    if (x < bounds.left + radius || x > bounds.right - radius || z < bounds.top + radius || z > bounds.bottom - radius) return true
    const hitsTower = towerFootprints
        .some(([tx, tz, r]) => Math.hypot(Math.abs(x) - tx, z - tz) < radius + r)
    if (hitsTower || walls.some(wall => overlaps(x, z, wall)) || fixtures.some(fixture => overlaps(x, z, fixture))) return true
    return doors.some(door => {
        if (doorOpenness(door.id) >= .78) return false
        const acrossZ = door.axis === 'x'
        return overlaps(x, z, { ...door, w: acrossZ ? .32 : door.width, d: acrossZ ? door.width : .32 })
    })
}

export function roomAt(x, z) {
    return halls.find(hall => hall.side * x >= roomX + .35 && hall.side * x <= roomX + hall.depth && Math.abs(z - hall.z) <= halfWidth)?.id
        ?? (z > 15.6 ? 'town' : z > 7.6 && Math.abs(x) < 3 ? 'gate' : null)
}

export const nav = {}
function connect(a, b) {
    nav[a].links.push(b)
    nav[b].links.push(a)
}
function add(id, p) {
    nav[id] = { ...p, links: [] }
}

add('town', spawn)
add('approach', node(0, 19))
add('gate', byId.gate.station)
connect('town', 'approach')
connect('approach', 'gate')
let previous = 'gate'
for (let row = 0; row < halls.length / 2; row++) {
    const spine = 'ward-' + row
    add(spine, node(0, -row * 21))
    connect(previous, spine)
    for (const hall of halls.filter(item => item.row === row)) {
        const entrance = hall.id + '-entrance'
        add(entrance, hall.threshold)
        add(hall.id, hall.station)
        connect(spine, entrance)
        connect(entrance, hall.id)
    }
    previous = spine
}

export function routeBetween(start, end) {
    const queue = [[start]]
    const seen = new Set([start])
    for (const path of queue) {
        const last = path.at(-1)
        if (last === end) return path
        for (const next of nav[last].links) {
            if (seen.has(next)) continue
            seen.add(next)
            queue.push([...path, next])
        }
    }
    return []
}

export function clearSegment(a, b) {
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / .15)
    for (let i = 0; i <= steps; i++) {
        const t = steps ? i / steps : 0
        if (blocked(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)) return false
    }
    return true
}
