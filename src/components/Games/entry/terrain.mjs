import { RADIUS, SEED, terrainHeight, moisture } from './planet.mjs'

export const TILE_SEGMENTS = 18

export function direction(face, u, v) {
    let point
    switch (face) {
        case 0: point = [1, u, v]; break
        case 1: point = [-1, -u, v]; break
        case 2: point = [-u, 1, v]; break
        case 3: point = [u, -1, v]; break
        case 4: point = [u, v, 1]; break
        default: point = [u, -v, -1]
    }
    const length = Math.hypot(...point)
    return point.map(x => x / length)
}

export function tileDirection(tile, u, v) {
    const count = 2 ** tile.level
    return direction(tile.face, (tile.x + u) * 2 / count - 1, (tile.y + v) * 2 / count - 1)
}

export function makeTile(tile, segments, seed = SEED) {
    const side = segments + 1
    const count = side * side + side * 4
    const vertices = new Float32Array(count * 3)
    const normals = new Float32Array(count * 3)
    const climate = new Float32Array(count * 2)
    const indices = new Uint16Array(segments * segments * 6 + 24 * segments)
    const centre = tileDirection(tile, 0.5, 0.5).map(x => x * RADIUS / 1000)
    const skirt = Math.max(0.012, 75 / 2 ** tile.level)
    let index = 0
    function write(i, n, h, m, depth = 0) {
        const radius = (RADIUS + Math.max(h, 0)) / 1000 - depth
        for (let axis = 0; axis < 3; axis++) {
            vertices[i * 3 + axis] = n[axis] * radius - centre[axis]
            normals[i * 3 + axis] = n[axis]
        }
        climate[i * 2] = h
        climate[i * 2 + 1] = m
    }
    for (let y = 0; y < side; y++) {
        for (let x = 0; x < side; x++) {
            const n = tileDirection(tile, x / segments, y / segments)
            const h = terrainHeight(...n, seed)
            const m = moisture(...n, seed)
            const i = y * side + x
            write(i, n, h, m)
            if (tile.level >= 7 && h > 0) {
                const epsilon = 0.000012
                for (let axis = 0; axis < 3; axis++) {
                    const sample = n.slice()
                    sample[axis] += epsilon
                    const length = Math.hypot(...sample)
                    const dh = terrainHeight(...sample.map(value => value / length), seed) - h
                    normals[3 * i + axis] -= dh / (epsilon * RADIUS)
                }
            }
            if (x < segments && y < segments) {
                indices.set([i, i + 1, i + side, i + 1, i + side + 1, i + side], index)
                index += 6
            }
        }
    }
    const edges = [
        Array.from({ length: side }, (_, i) => i),
        Array.from({ length: side }, (_, i) => i * side + segments),
        Array.from({ length: side }, (_, i) => segments * side + segments - i),
        Array.from({ length: side }, (_, i) => (segments - i) * side),
    ]
    let next = side * side
    for (const edge of edges) {
        for (let i = 0; i < side; i++, next++) {
            const original = edge[i]
            const n = tileDirection(tile, (original % side) / segments, Math.floor(original / side) / segments)
            write(next, n, climate[original * 2], climate[original * 2 + 1], skirt)
            if (i > 0) {
                indices.set([edge[i - 1], next - 1, edge[i], edge[i], next - 1, next], index)
                index += 6
            }
        }
    }
    return { centre, vertices, normals, climate, indices }
}
