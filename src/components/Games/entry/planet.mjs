export const RADIUS = 6_371_000
export const GRAVITY = 9.80665
export const MU = GRAVITY * RADIUS ** 2
export const SCALE_HEIGHT = 8_500
export const ATMOSPHERE = 110_000
export const SEED = 581473
export const SUN = [0.70, 0.58, 0.416653]
export const RUNWAY = { longitude: 1.586, elevation: 110, length: 5400, width: 110, sign: 1 }

export const clamp = (x, low, high) => Math.min(high, Math.max(low, x))
export const mix = (a, b, t) => a + (b - a) * t
export function smooth(a, b, x) {
    const t = clamp((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)
}

function hash(x, y, z, seed) {
    let h = Math.imul(x, 1597334677) ^ Math.imul(y, 3812015801) ^ Math.imul(z, 958689101) ^ seed
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b)
    return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1
}

function noise(x, y, z, seed) {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z)
    const a = smooth(0, 1, x - i), b = smooth(0, 1, y - j), c = smooth(0, 1, z - k)
    return mix(
        mix(mix(hash(i,j,k,seed), hash(i+1,j,k,seed), a), mix(hash(i,j+1,k,seed), hash(i+1,j+1,k,seed), a), b),
        mix(mix(hash(i,j,k+1,seed), hash(i+1,j,k+1,seed), a), mix(hash(i,j+1,k+1,seed), hash(i+1,j+1,k+1,seed), a), b), c)
}

function fractal(x, y, z, seed, octaves, ridge = false) {
    let value = 0, weight = 0.54
    for (let i = 0; i < octaves; i++) {
        const n = noise(x, y, z, seed + i * 1723)
        value += weight * (ridge ? (1 - Math.abs(n)) ** 3 : n)
        x *= 2.05
        y *= 2.05
        z *= 2.05
        weight *= 0.49
    }
    return value
}

export function runwayCoordinates(x, y, z) {
    const delta = Math.atan2(y, x) - RUNWAY.longitude
    return [Math.atan2(Math.sin(delta), Math.cos(delta)) * RADIUS * RUNWAY.sign, Math.asin(clamp(z, -1, 1)) * RADIUS]
}

export function terrainHeight(x, y, z, seed = SEED) {
    const wx = x * 3.4 + 0.52 * noise(x * 5 + 5, y * 5, z * 5, seed)
    const wy = y * 3.4 + 0.52 * noise(x * 5, y * 5 + 9, z * 5, seed)
    const wz = z * 3.4 + 0.52 * noise(x * 5, y * 5, z * 5 + 7, seed)
    const land = fractal(wx, wy, wz, seed, 5) + 0.055
    const massif = smooth(0.08, 0.37, land) * smooth(-0.25, 0.45, noise(wx * 7, wy * 7, wz * 7, seed + 16))
    const erosion = Math.abs(noise(x * 112, y * 112, z * 112, seed + 27))
    const foothills = fractal(x * 72, y * 72, z * 72, seed + 19, 5)
    let h = land * (land < 0 ? 12_000 : 3_300)
        + massif * (5900 * fractal(wx * 12, wy * 12, wz * 12, seed + 13, 6, true) - 520 * (1 - erosion) ** 6)
        + smooth(0, 0.18, land) * (460 * foothills + 62 * fractal(x * 1350, y * 1350, z * 1350, seed + 81, 4))
    if (Math.abs(z) < 0.0094 && x * Math.cos(RUNWAY.longitude) + y * Math.sin(RUNWAY.longitude) > 0.99984) {
        const [along, across] = runwayCoordinates(x, y, z)
        const range = 1 - smooth(31_000,84_000,Math.abs(along))
        const crest = 16_300 + 3100 * noise(along / 18_700,across / 29_000,8,seed+224)
        const north = Math.exp(-(((across-crest) / 5650) ** 2))
        const south = Math.exp(-(((across+26_000) / 8900) ** 2)) * 0.68
        const gullies = fractal(along/7800,across/6800,11,seed+326,5,true)
        const corridor = smooth(4200,8400,Math.abs(across))
        h += range * corridor * (north+south) * (1350+2120*gullies)
        const airfield = 1 - smooth(3200, 17_000, Math.hypot(along * 0.62, across * 1.5))
        h = mix(h, RUNWAY.elevation, airfield)
    }
    return h
}

export function moisture(x, y, z, seed = SEED) {
    return clamp(0.52 + fractal(x * 13, y * 13, z * 13, seed + 732, 4), 0, 1)
}
