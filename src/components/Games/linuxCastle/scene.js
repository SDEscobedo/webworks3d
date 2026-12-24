import * as THREE from 'three'
import { byId, halls } from './guide.mjs'
import { bounds, doors, floorHeight, homes, profile, walls } from './level.mjs'

const stone = '#cfac83'
const pale = '#e2c49b'
const base = '#8b715b'
const dark = '#533728'
const wood = '#805238'
const brass = '#c58a42'
const roof = '#485762'
const gold = '#ffe2a0'
const white = '#eee0ba'

function randomGenerator() {
    let seed = 21893
    return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
}

// Each surface uses a scanned CC0 set from Poly Haven, prepared by scripts/fetch-castle-textures.py
// (sources in public/games/linux-castle/textures/SOURCES.md): albedo, a normal map, and an
// ORM map (occlusion, roughness, metalness). Tile sizes are the scans' real-world sizes in metres.
const textureRoot = '/games/linux-castle/textures/'
const tileSize = { stone: 3, flags: 2.24, roof: 3, wood: 1.5, ground: 3 }
const textureCache = new Map()

function surfaceMaterial(kind, phone, renderer, envMap, round = false) {
    const loader = new THREE.TextureLoader()
    const anisotropy = phone ? 1 : Math.min(4, renderer.capabilities.getMaxAnisotropy())
    const load = (map, srgb) => {
        const url = `${textureRoot}${kind}-${map}.webp`
        if (textureCache.has(url)) return textureCache.get(url)
        const texture = loader.load(url)
        textureCache.set(url, texture)
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping
        // Only the albedo pays for anisotropic filtering; relief and roughness fade at grazing angles anyway.
        if (srgb) {
            texture.anisotropy = anisotropy
            texture.encoding = THREE.sRGBEncoding
        }
        return texture
    }
    // Phones keep cheap per-vertex light with only the albedo (its occlusion is baked in).
    const material = phone
        ? new THREE.MeshLambertMaterial({ map: load('color', true) })
        : new THREE.MeshStandardMaterial({
            map: load('color', true),
            normalMap: load('normal'),
            normalScale: new THREE.Vector2(1, 1),
            roughnessMap: load('orm'),
            aoMap: null,
            metalness: 0,
            roughness: 1,
            envMap,
            envMapIntensity: .5,
        })
    if (!phone) {
        material.aoMap = material.roughnessMap
        material.aoMapIntensity = .85
    }
    // Project the maps from world position on the face's dominant axis, so stone courses
    // stay level and the same size on every wall, whatever the box's scale.
    material.onBeforeCompile = shader => {
        shader.vertexShader = shader.vertexShader.replace('#include <fog_vertex>', `
            vec4 castleWorld = vec4(transformed, 1.0);
            vec3 castleAxis = objectNormal;
            #ifdef USE_INSTANCING
                castleWorld = instanceMatrix * castleWorld;
                castleAxis = mat3(instanceMatrix) * castleAxis;
            #endif
            castleWorld = modelMatrix * castleWorld;
            castleAxis = abs(normalize(mat3(modelMatrix) * castleAxis));
            vec2 castleUV = castleAxis.y > .65 ? castleWorld.xz
                : vec2(castleAxis.x > castleAxis.z ? castleWorld.z : castleWorld.x, castleWorld.y);
            ${round ? `
            // Towers wrap the stone around their circumference in a whole number of tiles.
            #ifdef USE_INSTANCING
                if (castleAxis.y <= .65) {
                    float castleRadius = .5 * length(instanceMatrix[0].xyz);
                    float castleTiles = max(1., floor(6.2832 * castleRadius / ${tileSize[kind].toFixed(2)} + .5));
                    castleUV.x = (atan(transformed.z, transformed.x) / 6.2832 + .5) * castleTiles * ${tileSize[kind].toFixed(2)};
                }
            #endif` : ''}
            vUv = castleUV / ${tileSize[kind].toFixed(2)};
            #ifdef USE_UV2
                vUv2 = vUv;
            #endif
            #include <fog_vertex>
        `)
    }
    material.customProgramCacheKey = () => `${kind}-${phone ? 'phone' : 'pbr'}${round ? '-round' : ''}`
    return material
}

// A small sky-and-ground dome, prefiltered once, gives rough surfaces soft daylight reflections.
function daylightEnvironment(renderer) {
    const dome = new THREE.SphereGeometry(10, 32, 16)
    const colors = []
    const position = dome.attributes.position
    const sky = new THREE.Color('#9fc6dc')
    const horizon = new THREE.Color('#e4ddc9')
    const ground = new THREE.Color('#7d7a5c')
    const tone = new THREE.Color()
    for (let i = 0; i < position.count; i++) {
        const y = position.getY(i) / 10
        if (y >= 0) tone.copy(horizon).lerp(sky, Math.pow(y, .6))
        else tone.copy(horizon).lerp(ground, Math.min(1, -y * 3))
        colors.push(tone.r, tone.g, tone.b)
    }
    dome.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    const scene = new THREE.Scene()
    scene.add(new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })))
    const pmrem = new THREE.PMREMGenerator(renderer)
    const target = pmrem.fromScene(scene, 0)
    pmrem.dispose()
    dome.dispose()
    return target.texture
}

export function createCastle(canvas, phone) {
    textureCache.clear()
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: !phone, powerPreference: 'high-performance' })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, phone ? 1.35 : 1.6))
    renderer.outputEncoding = THREE.sRGBEncoding
    const skyColor = '#b7d5df'
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(skyColor)
    scene.fog = new THREE.Fog(skyColor, 120, 440)
    const camera = new THREE.PerspectiveCamera(phone ? 66 : 62, 1, .08, 420)
    camera.rotation.order = 'YXZ'

    const envMap = phone ? null : daylightEnvironment(renderer)
    scene.add(new THREE.HemisphereLight('#f4efd9', '#9e877d', phone ? .73 : .72))
    const sunlight = new THREE.DirectionalLight('#ffe3bc', .84)
    sunlight.position.set(-25, 33, 19)
    scene.add(sunlight)
    const localLight = new THREE.PointLight('#ffad61', 1.1, 6.5, 2)
    scene.add(localLight)

    const shadowArt = document.createElement('canvas')
    shadowArt.width = shadowArt.height = 64
    const pen = shadowArt.getContext('2d')
    const shade = pen.createRadialGradient(32, 32, 4, 32, 32, 32)
    shade.addColorStop(0, '#48312285')
    shade.addColorStop(.52, '#48312245')
    shade.addColorStop(1, '#48312200')
    pen.fillStyle = shade
    pen.fillRect(0, 0, 64, 64)
    const geometries = {
        plane: new THREE.PlaneGeometry(1, 1),
        box: new THREE.BoxGeometry(1, 1, 1),
        round: new THREE.CylinderGeometry(.5, .5, 1, 12),
        cone: new THREE.ConeGeometry(.5, 1, 12),
        ball: new THREE.IcosahedronGeometry(.5, 1),
        ring: new THREE.TorusGeometry(.38, .065, 7, 24),
    }
    const materials = {
        plain: new THREE.MeshLambertMaterial(),
        contact: new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(shadowArt), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
        stone: surfaceMaterial('stone', phone, renderer, envMap),
        stoneRound: surfaceMaterial('stone', phone, renderer, envMap, true),
        tiles: surfaceMaterial('flags', phone, renderer, envMap),
        roof: surfaceMaterial('roof', phone, renderer, envMap),
        wood: surfaceMaterial('wood', phone, renderer, envMap),
        ground: surfaceMaterial('ground', phone, renderer, envMap),
        metal: phone ? new THREE.MeshLambertMaterial() : new THREE.MeshStandardMaterial({ metalness: .8, roughness: .38, envMap, envMapIntensity: 1 }),
        amber: new THREE.MeshBasicMaterial({ color: '#ffd48a' }),
        flame: new THREE.MeshBasicMaterial({ color: '#ffae58' }),
    }
    const rng = randomGenerator()
    const stamp = new THREE.Object3D()
    const tint = new THREE.Color()
    const batches = new Map()
    const groups = new Map()
    const textures = new Map()
    const actors = []
    const effects = []
    const doorModels = new Map()
    let zone = 'outside'
    let parent = scene

    const woodTones = new Set([wood, dark, '#714732', '#6b5140', '#493c38'])
    function put(shape, x, y, z, w, h, d, color, material = 'plain', rx = 0, ry = 0, rz = 0) {
        if (material === 'plain' && woodTones.has(color)) material = 'wood'
        if (material === 'plain' && color === brass) material = 'metal'
        if (material === 'stone' && shape === 'round') material = 'stoneRound'
        const key = [zone, shape, material].join('/')
        if (!batches.has(key)) batches.set(key, { zone, shape, material, items: [] })
        const batch = batches.get(key)
        stamp.position.set(x, y, z)
        stamp.scale.set(w, h, d)
        stamp.rotation.set(rx, ry, rz)
        stamp.updateMatrix()
        batch.items.push({ matrix: stamp.matrix.clone(), color })
    }

    function contact(x, y, z, w, d) {
        put('plane', x, y + .017, z, w, d, 1, '#ffffff', 'contact', -Math.PI / 2)
    }

    function box(x, y, z, w, h, d, color, material, rz = 0, rx = 0) {
        put('box', x, y, z, w, h, d, color, material, rx, 0, rz)
    }
    function cylinder(x, y, z, w, h, color, material, rx = 0, rz = 0) {
        put('round', x, y, z, w, h, w, color, material, rx, 0, rz)
    }

    function movingMesh(shape, color, sx, sy, sz, x, y, z, owner, surface) {
        const material = surface && !phone ? materials[surface].clone() : new THREE.MeshLambertMaterial({ color })
        material.color?.set(color)
        if (surface) material.aoMap = null
        const mesh = new THREE.Mesh(geometries[shape], material)
        mesh.scale.set(sx, sy, sz)
        mesh.position.set(x, y, z)
        owner.add(mesh)
        return mesh
    }

    function label(lines, x, y, z, width, angle = 0, style = 'wood') {
        const cacheKey = [style, ...lines].join('|')
        if (!textures.has(cacheKey)) {
            const art = document.createElement('canvas')
            art.width = 512
            art.height = lines.length === 1 ? 108 : 64 + 49 * lines.length
            const ctx = art.getContext('2d')
            ctx.fillStyle = style === 'paper' ? '#e7cca0' : '#34251e'
            ctx.fillRect(0, 0, art.width, art.height)
            ctx.strokeStyle = style === 'paper' ? '#976936' : '#bd925c'
            ctx.lineWidth = 4
            ctx.strokeRect(10, 10, art.width - 20, art.height - 20)
            ctx.textAlign = 'center'
            ctx.textBaseline = 'middle'
            lines.forEach((line, index) => {
                ctx.font = index === 0 ? 'bold 39px Georgia' : '26px Georgia'
                ctx.fillStyle = style === 'paper' ? '#37261b' : index === 0 ? '#ffe5ab' : '#e2c5a2'
                ctx.fillText(line, 256, art.height / 2 + (index - (lines.length - 1) / 2) * 45, 466)
            })
            const texture = new THREE.CanvasTexture(art)
            texture.encoding = THREE.sRGBEncoding
            textures.set(cacheKey, texture)
        }
        const map = textures.get(cacheKey)
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, width * map.image.height / 512),
            new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide }))
        mesh.position.set(x, y, z)
        mesh.rotation.y = angle
        parent.add(mesh)
        return mesh
    }

    function pennant(x, y, z, width, height, color, symbol, angle = 0) {
        const cloth = new THREE.Shape()
        cloth.moveTo(-.5, .5)
        cloth.lineTo(.5, .5)
        cloth.lineTo(.5, -.33)
        cloth.lineTo(0, -.5)
        cloth.lineTo(-.5, -.33)
        cloth.closePath()
        const art = document.createElement('canvas')
        art.width = 128
        art.height = 160
        const ctx = art.getContext('2d')
        ctx.fillStyle = color
        ctx.fillRect(0, 0, 128, 160)
        for (let stripe = 0; stripe < 128; stripe += 3) {
            ctx.fillStyle = stripe % 12 ? '#20100b0b' : '#fff1cb20'
            ctx.fillRect(stripe, 0, 2, 160)
        }
        ctx.strokeStyle = '#dfb46d'
        ctx.lineWidth = 4
        ctx.strokeRect(9, 8, 110, 142)
        ctx.fillStyle = '#ffe4a6'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.font = 'bold 63px Georgia'
        ctx.fillText(symbol, 64, 71)
        const map = new THREE.CanvasTexture(art)
        map.encoding = THREE.sRGBEncoding
        const geometry = new THREE.ShapeGeometry(cloth)
        const uv = geometry.attributes.uv
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + .5, uv.getY(i) + .5)
        const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide }))
        mesh.position.set(x, y, z)
        mesh.scale.set(width, height, 1)
        mesh.rotation.y = angle
        parent.add(mesh)
        put('round', x, y + height / 2, z, .075, width * 1.2, .075, brass, 'plain', angle, 0, Math.PI / 2)
    }

    function torch(x, y, z) {
        cylinder(x, y - .27, z, .1, .63, dark)
        cylinder(x, y, z, .29, .15, brass)
        put('cone', x, y + .18, z, .3, .38, .3, '#ffad61', 'flame')
        put('ball', x, y + .16, z, .12, .25, .13, gold, 'amber')
        effects.push({ torch: { x, y: y + .24, z, zone } })
    }

    function turret(x, z, diameter, height, cap = true) {
        cylinder(x, height / 2, z, diameter, height, stone, 'stone')
        cylinder(x, 0.37, z, diameter + .45, .74, base, 'stone')
        cylinder(x, height - .55, z, diameter + .48, .36, pale, 'stone')
        for (let i = 0; i < 10; i++) {
            const a = i * Math.PI / 5
            box(x + Math.cos(a) * diameter * .47, height + .23, z + Math.sin(a) * diameter * .47, .65, .75, .65, pale, 'stone')
        }
        if (cap) put('cone', x, height + 1.55, z, diameter + .44, 3.6, diameter + .44, roof)
    }

    function gable(x, z, y, width, length, color) {
        const rise = width * .25
        const slope = Math.atan2(rise, width / 2)
        const slant = Math.hypot(width / 2, rise)
        for (const side of [-1, 1]) {
            box(x + side * width / 4, y + rise / 2, z, slant + .37, .19, length + .65, color, 'roof', -side * slope)
        }
        cylinder(x, y + rise, z, .19, length + .65, dark, 'plain', Math.PI / 2)
        const triangle = new THREE.Shape()
        triangle.moveTo(-width / 2, 0)
        triangle.lineTo(0, rise)
        triangle.lineTo(width / 2, 0)
        triangle.closePath()
        const material = new THREE.MeshLambertMaterial({ color: '#967555', side: THREE.DoubleSide })
        for (const side of [-1, 1]) {
            const face = new THREE.Mesh(new THREE.ShapeGeometry(triangle), material)
            face.position.set(x, y - .09, z + side * length / 2)
            parent.add(face)
        }
    }

    for (const wall of walls) {
        const { x, z, w, d, bottom, height, type } = wall
        const plaster = type === 'plaster' || type === 'partition'
        box(x, bottom + height / 2, z, w, height, d, plaster ? '#dac4a4' : stone, plaster ? 'plain' : 'stone')
        box(x, bottom + .24, z, w + .08, .48, d + .08, base, 'stone')
        box(x, bottom + height - .1, z, w + .16, .3, d + .16, plaster ? dark : pale, plaster ? 'plain' : 'stone')
        if (plaster) continue
        if (w > 28 || d > 24) {
            const alongX = w > d
            const length = alongX ? w : d
            if (length > 80) continue
            for (let mark = -length / 2 + .55; mark < length / 2; mark += 1.52) {
                box(x + (alongX ? mark : 0), bottom + height + .28, z + (alongX ? 0 : mark), alongX ? .78 : w, .71, alongX ? d : .78, pale, 'stone')
            }
        }
    }

    function arch(door) {
        const { x, z, axis, width, id } = door
        const xWall = axis === 'x'
        const local = (horizontal, y, thickness, h, span, color, tilt = 0) => {
            if (xWall) box(x, y, z + horizontal, thickness, h, span, color, 'stone', 0, tilt)
            else box(x + horizontal, y, z, span, h, thickness, color, 'stone', -tilt)
        }
        const r = width / 2
        const spring = id === 'gate' ? 2.55 : 2.04
        const top = halls.find(hall => hall.id === id)?.roof ?? (id === 'gate' ? 7.4 : 2.75)
        const shallow = top < 3
        for (const side of [-1, 1]) local(side * r, spring / 2, .92, spring, .35, pale)
        if (!shallow) {
            const band = id === 'gate' ? .39 : .28
            const stones = id === 'gate' ? 13 : 1
            for (let i = 0; i < stones; i++) {
                const start = i * Math.PI / stones + .009
                const end = (i + 1) * Math.PI / stones - .009
                const block = new THREE.Shape()
                block.moveTo(Math.cos(start) * r, Math.sin(start) * r * .65)
                block.absellipse(0, 0, r, r * .65, start, end, false, 0)
                block.lineTo(Math.cos(end) * (r + band), Math.sin(end) * (r * .65 + band))
                block.absellipse(0, 0, r + band, r * .65 + band, end, start, true, 0)
                block.closePath()
                const material = new THREE.MeshLambertMaterial({ color: i === 6 ? '#e9cda4' : i % 2 ? '#c9a680' : pale })
                const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(block, {
                    depth: .91, steps: 1, bevelEnabled: false, curveSegments: stones === 1 ? 18 : 3,
                }), material)
                mesh.position.set(x + (xWall ? .455 : 0), spring, z - (xWall ? 0 : .455))
                mesh.rotation.y = xWall ? -Math.PI / 2 : 0
                parent.add(mesh)
            }
            for (let i = 0; i < 20; i++) {
                const across = -r + (i + .5) * width / 20
                const start = spring + Math.sqrt(r * r - across * across) * .65
                local(across, (start + top) / 2, .64, top - start + .045, width / 20 + .035, stone)
            }
        } else {
            local(0, 2.47, .72, .55, width, dark)
        }
        if (shallow) return
        const leaves = []
        for (const side of [-1, 1]) {
            const pivot = new THREE.Group()
            pivot.position.set(x + (xWall ? 0 : side * (r - .14)), 0, z + (xWall ? side * (r - .14) : 0))
            pivot.rotation.y = xWall ? Math.PI / 2 : 0
            scene.add(pivot)
            const leaf = new THREE.Group()
            pivot.add(leaf)
            const direction = xWall ? side : -side
            movingMesh('box', dark, r - .14, 2.12, .14, direction * (r - .14) / 2, 1.06, 0, leaf, 'wood')
            for (let i = 0; i < 5; i++) {
                movingMesh('box', i % 2 ? wood : '#714732', (r - .18) / 5, 2.07, .045,
                    direction * (r - .15) * (i + .5) / 5, 1.06, .075, leaf, 'wood')
            }
            for (const rail of [.45, 1.63]) movingMesh('box', '#493c38', r - .18, .075, .185, direction * (r - .14) / 2, rail, 0, leaf)
            movingMesh('round', brass, .12, .11, .16, direction * (r - .34), 1.07, .13, leaf)
            leaves.push({ leaf, sign: xWall ? side : -side })
        }
        doorModels.set(id, { door, leaves, open: 0 })
    }

    for (const door of doors) arch(door)
    function terrain(left, right, top, bottom) {
        box((left + right) / 2, -.16, (top + bottom) / 2, right - left, .27, bottom - top, '#86915c', 'ground')
    }
    terrain(-89, -26, -174, 64)
    terrain(-9, 89, -174, 64)
    terrain(-26, -9, -174, -155.2)
    terrain(-26, -9, -138.8, -29.2)
    terrain(-26, -9, -12.8, 64)
    box(0, -.067, -67, 13, .12, 165, '#b4a186', 'tiles')
    box(0, -.065, 28.5, 5.4, .12, 39, '#b9a589', 'tiles')
    for (const hall of halls.filter(hall => hall.side === 1)) box(0, -.058, hall.z, 18, .11, 3.4, '#baaa90', 'tiles')

    for (const side of [-1, 1]) {
        turret(side * 5.25, 14.35, 5, 8.65)
        turret(side * 34.2, 13.6, 5.4, 8.35)
        turret(side * 34.6, -153.7, 4.7, 7.4)
        pennant(side * 4.8, 5.45, 16.91, 1.32, 2.25, '#a74736', '⚿')
        torch(side * 2.22, 2.15, 15.95)
        torch(side * 2.16, 2.1, 8.63)
        for (let i = 0; i < 14; i++) {
            const x = side * (7 + i * 1.8)
            box(x, .025, 17.5, 1.0, .05, .22, '#ccbc95', 'tiles')
        }
    }
    box(0, 7.6, 11.65, 6.25, .39, 7.45, base, 'stone')
    for (let i = -2; i <= 2; i++) box(i * 1.21, 8.02, 15, .66, .67, .68, pale, 'stone')
    label(['WICKET GATE', 'USER MODE  /  KERNEL MODE'], 0, 5.35, 15.48, 4.18)
    label(['x86-64  ·  SYSCALL TABLE', '0 read   ·   1 write', '3 close   ·   9 mmap'], -2.23, 1.7, 12.7, 2.25, Math.PI / 2)
    label(['vDSO', 'PUBLIC TIME WINDOW'], 3.45, 1.98, 16.08, 1.95)
    box(3.45, 1.39, 16.05, 1.72, .28, .45, wood)
    box(3.45, 1.58, 15.85, 1.2, .52, .15, dark)
    label(['RETURN WICKET'], 2.22, 1.73, 14.5, 1.4, -Math.PI / 2)
    label(['PRIVILEGE BOUNDARY'], 2.25, 1.8, 10.7, 1.65, -Math.PI / 2)
    label(['MARKET TOWN', 'USER SPACE'], 3.07, 1.47, 29.9, 1.83, -.31)
    box(3.07, .72, 29.83, .14, 1.46, .14, dark)

    for (const home of homes) {
        gable(home.x, home.z, 2.79, 5.6, 5.4, home.color)
        box(home.x - home.side * 1.65, 3.65, home.z - 1.23, .53, 2.15, .58, '#a98467', 'stone')
        box(home.x, -.04, home.z, 5.15, .11, 4.89, '#b58e65', 'tiles')
        for (const z of [-2.25, 2.25]) box(home.x, 1.48, home.z + z, 5.2, .12, .15, dark)
        label([home.label], home.x - home.side * 2.98, 2.43, home.z, 2.2, -home.side * Math.PI / 2)
        label([home.label], home.x, 1.64, home.z + 2.82, 2.2)
        box(home.x + home.side * 1.45, .49, home.z, .96, .14, 2, wood)
        box(home.x + home.side * 1.45, .24, home.z, .7, .49, 1.55, dark)
        label(['PROCESS LEDGER'], home.x + home.side * 1.34, 1.28, home.z - .92, 1.12, -home.side * Math.PI / 2)
    }

    function market(x, z, color, name) {
        for (const dx of [-1.2, 1.2]) for (const dz of [-.78, .78]) box(x + dx, 1.23, z + dz, .1, 2.5, .1, dark)
        box(x, .88, z, 2.65, .14, 1.23, wood)
        for (let i = 0; i < 8; i++) box(x - 1.18 + i * .34, 2.39, z, .34, .075, 1.95, i % 2 ? '#dec39a' : color, 'plain', 0, -.16)
        for (let i = 0; i < 4; i++) box(x - .85 + i * .55, 1.02, z + .16, .34, .11, .37, i % 2 ? '#b78b4c' : '#d3ba92')
        label([name], x, 2.15, z + .88, 2.18)
    }
    market(-4.4, 24, '#9b4a3b', 'glibc · Market scribes')
    market(5.75, 25.4, '#52786b', 'REQUESTS & RESULTS')

    // Low-poly trees frame the town and the outer walls.
    for (let i = 0; i < (phone ? 87 : 155); i++) {
        const side = rng() > .5 ? 1 : -1
        const z = 46 - rng() * 218
        const x = side * (z < 18 ? 38 + rng() * 14 : 15 + rng() * 30)
        const h = 1.7 + rng() * 2.9
        cylinder(x, h * .37, z, .17, h * .75, '#6b5140')
        put('cone', x, h * .8, z, h * .77, h * .96, h * .77, i % 3 ? '#566b55' : '#71835d')
        put('cone', x, h * 1.05, z, h * .59, h * .8, h * .59, '#637b59')
    }
    const siteX = (bounds.left + bounds.right) / 2
    const siteZ = (bounds.top + bounds.bottom) / 2
    const siteRadius = Math.hypot(bounds.right - siteX, bounds.bottom - siteZ)
    // Leave room for each mesh's full footprint beyond the playable site's corners.
    zone = 'hills'
    groups.set(zone, new THREE.Group())
    scene.add(groups.get(zone))
    const hillRadius = siteRadius + 46
    for (let i = 0; i < 15; i++) {
        const a = i * Math.PI * 2 / 15
        put('ball', siteX + Math.cos(a) * hillRadius, 2 + rng() * 7, siteZ + Math.sin(a) * hillRadius,
            30 + rng() * 28, 17 + rng() * 16, 38, '#8fa6a0')
    }
    zone = 'clouds'
    groups.set(zone, new THREE.Group())
    scene.add(groups.get(zone))
    for (let i = 0; i < 15; i++) {
        const angle = (i + rng()) * Math.PI * 2 / 15
        const distance = siteRadius + 24 + rng() * 35
        const x = siteX + Math.cos(angle) * distance
        const z = siteZ + Math.sin(angle) * distance
        const y = 28 + rng() * 14
        for (let j = -1; j <= 1; j++) put('ball', x + j * 4, y + rng() * 1.6, z, 9, 1.5 + rng() * 2, 4, '#f6ead6')
    }
    zone = 'outside'
    for (let i = 0; i < 85; i++) {
        const x = (rng() - .5) * 54
        const z = 17 + rng() * 31
        if (Math.abs(x) < 3) continue
        put('ball', x, .09, z, .3 + rng() * .48, .18, .37, i % 2 ? '#9ea27a' : '#a7a486')
    }

    function exhibit(hall, point, index) {
        const { id, side, color } = hall
        const { x, z } = point
        const y = floorHeight(x, z)
        const name = hall.exhibits[index][0]
        const angle = z < hall.z ? 0 : Math.PI
        const signZ = z + (z < hall.z ? .72 : -.72)
        contact(x, y, z, 3.4, 2.9)
        box(x, y + .045, z, 1.9, .1, 1.64, base, 'stone')

        function bench() {
            box(x, y + .79, z, 1.68, .16, .96, wood)
            for (const dx of [-.69, .69]) for (const dz of [-.33, .33]) box(x + dx, y + .4, z + dz, .13, .75, .13, dark)
        }
        function folio(dx, dz, shade = white) {
            box(x + dx, y + .92, z + dz, .41, .075, .33, shade)
            for (let i = 0; i < 3; i++) box(x + dx, y + .962, z + dz + (i - 1) * .066, .29, .009, .018, '#887054')
        }
        function shelves() {
            box(x, y + 1, z, 1.5, 1.94, .56, dark)
            for (let row = 0; row < 3; row++) {
                box(x, y + .16 + row * .57, z, 1.71, .095, .79, wood)
                for (let i = 0; i < 6; i++) {
                    box(x - .62 + i * .24, y + .34 + row * .57, z, .17, .25 + rng() * .13, .65, [color, '#c69954', '#8e5142', '#657961'][i % 4])
                }
            }
        }
        function crate(dx = 0, dz = 0, dy = 0, size = .58) {
            box(x + dx, y + size / 2 + dy, z + dz, size, size, size, wood)
            for (const side of [-1, 1]) box(x + dx + side * size * .39, y + size / 2 + dy, z + dz, .065, size + .02, size + .035, '#b48759')
        }
        function dial(dx, dy, dz, size) {
            cylinder(x + dx, y + dy, z + dz, size, .18, brass, 'plain', Math.PI / 2)
            cylinder(x + dx, y + dy, z + dz + .095, size * .83, .035, '#dccc9e', 'plain', Math.PI / 2)
            for (let i = 0; i < 12; i++) {
                const angle = i * Math.PI / 6
                box(x + dx + Math.sin(angle) * size * .32, y + dy + Math.cos(angle) * size * .32, z + dz + .12, .033, .085, .018, dark, 'plain', -angle)
            }
            box(x + dx + .065, y + dy + .085, z + dz + .13, .055, size * .32, .03, dark, 'plain', -.55)
        }

        if (id === 'scheduler') {
            box(x, y + .18, z, 1.43, .25, 1.32, pale, 'stone')
            box(x, y + .63, z, .83, .15, .73, wood)
            box(x, y + 1.04, z + (index ? .39 : -.39), .94, 1.02, .15, color)
            box(x, y + 1.59, z + (index ? .39 : -.39), .95, .1, .2, brass)
            for (const dx of [-.35, .35]) box(x + dx, y + .45, z, .14, .42, .66, dark)
            for (let i = 1; i <= 3; i++) {
                const queueZ = z + (index ? 1 : -1) * i * .85
                box(x, y + .015, queueZ, 1.05, .028, .53, index ? '#56766a' : '#8f4736')
            }
        } else if (id === 'memory' && index === 1 || id === 'vfs' && index < 3) {
            shelves()
        } else if (id === 'memory' && index >= 2 || id === 'block' || id === 'network' && index === 3) {
            for (const dx of [-.43, .43]) for (const dz of [-.32, .32]) crate(dx, dz, 0, .52)
            crate(.43, -.32, .56)
        } else if (id === 'vfs') {
            box(x, y + 1.07, z, 1.38, 1.92, .29, brass)
            box(x, y + 1.12, z, 1.14, 1.55, .32, index === 3 ? '#64958e' : '#718eb6')
            box(x + .19, y + 1.21, z, .085, 1.2, .33, '#b6cfc2', 'plain', -.5)
        } else if (id === 'irq' && index === 0) {
            box(x, y + 2.25, z, 1.65, .17, .52, dark)
            for (const dx of [-.73, .73]) box(x + dx, y + 1.12, z, .16, 2.27, .56, wood)
            put('cone', x, y + 1.69, z, 1.02, .85, 1.02, brass)
            cylinder(x, y + 1.27, z, 1.12, .13, '#b7803e')
            put('ball', x, y + 1.17, z, .24, .33, .24, base)
        } else if (id === 'time' || id === 'crypto') {
            bench()
            dial(0, 1.42, 0, id === 'time' ? 1.12 : .83)
            if (id === 'crypto') {
                dial(-.53, 1.27, -.09, .54)
                dial(.53, 1.27, -.09, .54)
            }
        } else if (id === 'network') {
            bench()
            if (index === 0) {
                for (const dx of [-.5, 0, .5]) {
                    cylinder(x + dx, y + 1.02, z, .28, .29, brass)
                    cylinder(x + dx, y + 1.17, z, .16, .025, dark)
                }
            } else if (index === 1) {
                folio(-.41, .09, '#e2c6a4')
                folio(.39, .09, '#bcb984')
                label(['TCP'], x - .41, y + 1.15, z + .24, .43)
                label(['UDP'], x + .39, y + 1.15, z + .24, .43)
            } else {
                crate(.33, 0, .88, .34)
                folio(-.32, .06)
                for (const dx of [-.74, .74]) box(x + dx, y + 1.26, z - .31, .095, .85, .09, dark)
                box(x, y + 1.72, z - .31, 1.59, .14, .27, color)
                box(x, y + 1.28, z - .32, 1.59, .095, .1, brass)
            }
        } else if (id === 'ipc' && index === 0) {
            for (const dx of [-.37, .37]) {
                cylinder(x + dx, y + .8, z, .17, 1.55, brass)
                cylinder(x + dx, y + 1.45, z, .32, .4, brass, 'plain', Math.PI / 2)
            }
        } else if (id === 'security') {
            bench()
            for (const dx of [-.46, 0, .46]) {
                put('ring', x + dx, y + 1.52, z, .42, .44, .42, brass)
                box(x + dx, y + 1.23, z, .07, .4, .068, brass)
                box(x + dx + .073, y + 1.1, z, .2, .08, .07, brass)
            }
            box(x, y + 1.77, z, 1.57, .1, .26, dark)
        } else if (id === 'drivers' && index < 6) {
            bench()
            if (index === 0 || index === 1 || index === 4) {
                for (const dx of [-.42, 0, .42]) cylinder(x + dx, y + 1.02, z, .36, .12 + index * .045, '#8c8e85')
            } else {
                box(x, y + .99, z, 1.37, .19, .64, index === 2 ? '#63806e' : '#575f64')
                for (let i = 0; i < 5; i++) box(x - .48 + i * .24, y + 1.1, z, .15, .07, .39, brass)
            }
        } else if (id === 'power') {
            bench()
            for (const dx of [-.53, 0, .53]) {
                box(x + dx, y + 1.1, z, .27, .37, .27, gold, 'amber')
                box(x + dx, y + 1.32, z, .32, .08, .32, dark)
            }
        } else if (id === 'modules' && index === 0) {
            for (const dx of [-.63, .63]) for (const dz of [-.48, .48]) box(x + dx, y + 1, z + dz, .11, 2, .1, wood)
            box(x, y + 1.64, z, 1.45, .14, 1.15, wood)
            box(x, y + .95, z - .51, .09, 2.11, .09, dark, 'plain', -.61)
            const tower = movingMesh('box', '#a38973', .81, 1.35, .7, x, y + .76, z, parent)
            effects.push({ tower, y: y + .76 })
        } else if (id === 'arch') {
            const colors = ['#8b8586', '#b68a5f', '#617b74']
            for (let layer = 0; layer < 4; layer++) box(x, y + .19 + layer * .29, z, 1.59 - layer * .15, .29, 1.21, colors[index], 'stone')
        } else if (id === 'boot' && index === 0) {
            for (let i = 0; i < 7; i++) box(x - .69 + i * .23, y + .36, z, .19, .13, 1.26, wood)
            for (const dz of [-.56, .56]) box(x, y + .73, z + dz, 1.64, .11, .09, dark)
        } else if (id === 'boot' && index === 1) {
            box(x, y + .6, z, 1.11, 1.08, .8, pale, 'stone')
            label(['start_kernel'], x, y + .76, z + .414, .97, 0, 'paper')
        } else {
            bench()
            folio(-.39, .06)
            folio(.24, -.1, '#c9aa74')
        }
        label([name], x, y + (id === 'scheduler' ? 2.15 : 2.36), signZ, 2.47, angle)
    }

    function blindArcade(x, z, y, height, color, side) {
        const arch = new THREE.Shape()
        arch.moveTo(-.66, 0)
        arch.lineTo(.66, 0)
        arch.lineTo(.66, height - .78)
        arch.quadraticCurveTo(.66, height - .29, 0, height)
        arch.quadraticCurveTo(-.66, height - .29, -.66, height - .78)
        arch.closePath()
        const geometry = new THREE.ShapeGeometry(arch, 8)
        const aperture = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide }))
        aperture.position.set(x, y, z)
        aperture.rotation.y = -side * Math.PI / 2
        parent.add(aperture)
        box(x, y - .015, z, .23, .12, 1.66, pale, 'stone')
        box(x - side * .044, y + height * .36, z, .075, height * .72, .075, brass)
        box(x - side * .044, y + height * .42, z, .075, .072, 1.23, brass)
    }

    for (const hall of halls) {
        zone = hall.id
        parent = new THREE.Group()
        scene.add(parent)
        groups.set(zone, parent)
        const { side, z, depth, x, roof: top, color, symbol } = hall
        const rotation = -side * Math.PI / 2
        const floors = profile(hall)
        for (let i = 1; i < floors.length; i++) {
            const [start, a] = floors[i - 1]
            const [end, b] = floors[i]
            const length = Math.hypot(end - start, b - a)
            const angle = side * Math.atan2(b - a, end - start)
            const center = side * (9 + (start + end) / 2)
            box(center, (a + b) / 2 - .083, z, length + .035, .16, 16.4, '#bea27f', 'tiles', angle)
            box(center, (a + b) / 2 + .012, z, length + .045, .026, 2.38, color, 'tiles', angle)
            for (const edge of [-1, 1]) box(center, (a + b) / 2 + .026, z + edge * 1.12, length + .045, .025, .07, brass, 'plain', angle)
            if (b !== a) {
                for (let step = start + .33; step < end; step += .49) {
                    const y = a + (b - a) * (step - start) / (end - start)
                    box(side * (9 + step), y + .018, z, .057, .035, 2.1, '#dbc395', 'plain', angle)
                }
            }
        }
        box(x, top - .02, z, depth + .32, .28, 16.78, '#9b795d', 'stone')
        gable(x, z, top + .13, depth + .55, 16.6, hall.id === 'scheduler' || hall.id === 'boot' ? '#6d524d' : roof)
        const rear = side * (9 + depth - .37)
        const rearFloor = floorHeight(rear, z)
        const grand = hall.id === 'scheduler' || hall.id === 'irq' || hall.id === 'network'
        const height = grand ? 3.25 : 1.85
        for (const offset of [-5.25, -2.79, 2.79, 5.25]) {
            blindArcade(rear, z + offset, rearFloor + (grand ? 1.9 : 2.15), height, offset > 0 ? '#59797d' : '#756651', side)
        }
        for (const offset of [-6.5, -4.0, 4.0, 6.5]) {
            box(rear - side * .17, (rearFloor + top) / 2, z + offset, .58, top - rearFloor, .48, base, 'stone')
        }
        pennant(rear - side * .26, rearFloor + (grand ? 4.0 : 3.1), z, grand ? 2.32 : 1.81, grand ? 3.52 : 2.47, color, symbol, rotation)
        label([hall.title], rear - side * .37, rearFloor + 1.67, z, 2.22, rotation)
        for (const offset of [-5.9, -2.95, 0, 2.95, 5.9]) {
            box(x, top - .44, z + offset, depth - .28, .27, .22, dark)
        }
        for (const v of [-7.86, 7.86]) {
            for (const u of [3, depth - 3]) {
                const px = side * (9 + u)
                const y = floorHeight(px, z + v)
                box(px, (top + y) / 2, z + v, .49, top - y, .49, base, 'stone')
                box(px, y + .14, z + v, .95, .28, .75, pale, 'stone')
                box(px, top - .7, z + v, .77, .24, .66, pale, 'stone')
                pennant(px, y + 3.23, z + v * .97, 1.02, 1.67, color, symbol, v < 0 ? 0 : Math.PI)
            }
        }
        for (const v of [-4.65, 4.65]) {
            pennant(side * 8.55, 3.55, z + v, 1.19, 1.94, color, symbol, rotation)
            torch(side * 8.37, 2.52, z + v * .72)
        }
        label([hall.title, hall.subsystem], side * 8.54, 4, z, 3.72, rotation)
        label([hall.subsystem, hall.source], hall.plaque.x, 1.54, hall.plaque.z, 2.45, Math.PI, 'paper')
        box(hall.plaque.x, .72, hall.plaque.z + .1, .15, 1.43, .15, dark)
        for (const v of [-7.37, 7.37]) {
            const px = side * (9 + depth * .56)
            torch(px, floorHeight(px, z + v) + 2.25, z + v)
        }
        hall.exhibitPoints.forEach((point, index) => exhibit(hall, point, index))
        if (hall.id === 'scheduler') {
            const head = side * 23.4
            contact(head, .004, z, 3.4, 5.2)
            box(head, .14, z, 2.8, .28, 5, pale, 'stone')
            box(head - side * .18, .84, z, .93, .17, 3.85, wood)
            for (const v of [-1.57, 1.57]) box(head - side * .18, .55, z + v, .64, .57, .19, dark)
            label(['Scheduler’s steward'], head - side * .7, 1.12, z, 1.86, rotation)
        }
        if (hall.id === 'memory' || hall.id === 'vfs' || hall.id === 'drivers') {
            for (const v of [-6.55, 6.55]) for (const u of [6, 9, 12, 15]) {
                const px = side * (9 + u)
                const y = floorHeight(px, z + v)
                box(px, y + .67, z + v, 1.7, 1.34, .8, dark)
                for (const dy of [.35, .83, 1.36]) box(px, y + dy, z + v, 1.86, .12, 1.04, wood)
                for (let i = 0; i < 4; i++) {
                    box(px - .57 + i * .38, y + .62, z + v, .29, .33 + rng() * .12, .55,
                        [hall.color, brass, '#6b7866', '#9d6748'][i])
                }
            }
        }
        if (hall.id === 'network') {
            const levels = [[2.5, 'DEVICE QUEUE'], [9, 'IP  ·  NETFILTER'], [15, 'TCP  ·  UDP'], [21, 'SOCKETS']]
            for (const [u, title] of levels) {
                const px = side * (9 + u)
                const y = floorHeight(px, z)
                for (const v of [-1.66, 1.66]) {
                    box(px, y + 1.37, z + v, .26, 2.74, .24, dark)
                    box(px, y + .15, z + v, .39, .3, .39, pale, 'stone')
                }
                box(px, y + 2.68, z, .36, .26, 3.58, wood)
                label([title], px + .19, y + 2.77, z, 2.49, -rotation)
                label([title], px - .19, y + 2.77, z, 2.49, rotation)
            }
        }
    }

    zone = 'outside'
    parent = scene
    // Drainage beds and flower borders dress the unroofed court; they stay out of crossings.
    for (const hall of halls.filter(hall => hall.side === 1)) {
        for (const side of [-1, 1]) {
            const z = hall.z - 9.7
            box(side * 6.65, .23, z, 1.18, .46, 2.55, base, 'stone')
            for (let i = 0; i < 7; i++) put('ball', side * 6.65 + (rng() - .5) * .7, .61, z + (rng() - .5) * 2, .39, .45, .39, i % 2 ? '#87905a' : '#667956')
        }
    }
    const arrows = [
        [1.7, -4, ['INNER WARD', 'Halls along the central avenue']],
        [-1.75, -45, ['STORAGE ROUTE', 'VFS  ↓  Block  ↓  Drivers']],
        [1.6, -86, ['SIGNAL TOWER', 'Device queue connects to drivers']],
        [1.65, -142, ['FOUNDING KEEP', 'Boot and architecture']],
    ]
    for (const [x, z, lines] of arrows) {
        label(lines, x, 1.27, z, 2.2)
        box(x, .53, z - .06, .13, 1.09, .16, wood)
    }

    function person(color, payload = false) {
        const model = new THREE.Group()
        const shadow = new THREE.Mesh(geometries.plane, materials.contact)
        shadow.rotation.x = -Math.PI / 2
        shadow.scale.set(.99, .89, 1)
        shadow.position.y = .018
        model.add(shadow)
        const tunic = movingMesh('cone', color, .46, .72, .37, 0, .91, 0, model)
        tunic.rotation.z = Math.PI
        movingMesh('box', dark, .38, .08, .36, 0, .85, 0, model)
        movingMesh('round', '#c99672', .251, .28, .26, 0, 1.39, 0, model)
        movingMesh('cone', '#5e4939', .32, .22, .31, 0, 1.58, 0, model)
        movingMesh('box', '#e2bd88', .142, .033, .026, 0, 1.49, .113, model)
        for (const side of [-1, 1]) movingMesh('box', '#473a2b', .027, .023, .02, side * .056, 1.411, .124, model)
        movingMesh('box', '#c6a16c', .09, .066, .028, 0, .847, .188, model)
        const limbs = [-1, 1].map(side => {
            const leg = new THREE.Group()
            leg.position.set(side * .115, .62, 0)
            movingMesh('box', '#493e36', .145, .57, .15, 0, -.26, 0, leg)
            movingMesh('box', dark, .17, .12, .25, 0, -.55, .047, leg)
            model.add(leg)
            const arm = movingMesh('box', color, .115, .45, .13, side * .247, 1.02, .02, model)
            arm.rotation.z = side * .17
            return { leg, arm }
        })
        const parcel = payload ? movingMesh('box', '#edca88', .27, .18, .3, .25, .86, .24, model) : null
        if (parcel) movingMesh('box', '#9a5744', .075, .025, .08, .25, .956, .275, model)
        scene.add(model)
        return { model, limbs, parcel }
    }

    function actor(color, payload, path, duration, phase, region, effect) {
        actors.push({ ...person(color, payload), path, duration, phase, region, effect })
    }

    for (let i = 0; i < 5; i++) actor(['#a4543a', '#608076', '#d39a58', '#736287', '#8c674d'][i], true,
        [[-3.5, 25.9], [i % 2 ? .55 : -.78, 21], [.55, 15], [.55, 10], [-.39, 9.7], [-.64, 15], [-.67, 21], [-3.5, 25.9]],
        25, i * .19, 'town')
    actor('#823e31', false, [[2.05, 13.4], [2.05, 13.4]], 6, 0, 'gate')
    actor('#914835', false, [[-2.05, 8.5], [-2.05, 8.5]], 6, .25, 'gate')
    for (let i = 0; i < 2; i++) actor(i ? '#71866b' : '#a66746', false,
        [[4.1, 26], [1.8, 30], [2.3, 38.5], [5.7, 41], [6.4, 29], [4.1, 26]], 20, i * .5, 'town')
    actor('#bd8849', false, [[-23.74, -1.2], [-23.74, 1.2], [-23.74, -1.2]], 8, .45, 'scheduler')
    for (const [index, point] of byId.scheduler.exhibitPoints.entries()) {
        for (let task = 0; task < 3; task++) {
            const start = point.z + (index ? 1 : -1) * (2.15 + task * .31)
            actor(['#aa5944', '#637a62', '#566b91'][task], false,
                [[point.x + .71, start], [point.x + .67, point.z], [point.x, point.z], [point.x, point.z], [point.x - .63, point.z], [point.x + .71, start]],
                index ? 14 : 10, task / 3, 'scheduler', 'seat')
        }
    }
    const net = byId.network
    for (let i = 0; i < 3; i++) actor(['#4b7a84', '#b6814a', '#9f5543'][i], true,
        [[31, net.z + .67], [26, net.z + .67], [21, net.z + .67], [16, net.z + .67], [11, net.z + .67], [8.2, net.z + .67]],
        9, i / 3, 'network')
    const irq = byId.irq
    actor('#a3483e', true, [[-13, irq.z - 3.5], [-15, irq.z - .45], [-19, irq.z + 2.9], [-21, irq.z + 3.2]],
        2.2, 0, 'irq', 'fast')
    actor('#6e7a5d', true, [[-21, irq.z + 3.2], [-24, irq.z + 4.8], [-24.5, irq.z + .4]],
        3.4, 0, 'irq', 'deferred')
    actor('#ae7847', true, [[13.2, -146.3], [12.2, -146.3], [8, -147], [0, -147], [0, -122], [0, -97], [0, -72], [0, -47], [0, -22], [0, 11], [0, 30]],
        52, .09, 'boot', 'pid')

    for (const batch of batches.values()) {
        const { shape, material, items } = batch
        const mesh = new THREE.InstancedMesh(geometries[shape], materials[material], items.length)
        items.forEach(({ matrix, color }, i) => {
            mesh.setMatrixAt(i, matrix)
            mesh.setColorAt(i, tint.set(color))
        })
        mesh.frustumCulled = false
        const group = groups.get(batch.zone)
        if (group) group.add(mesh)
        else scene.add(mesh)
    }

    let bellTime = -10
    let raised = false
    let lamps = true
    let time = 0

    function animateActors(player, dt) {
        const ringing = time - bellTime
        for (const visitor of actors) {
            const elapsed = visitor.effect === 'fast' ? ringing : visitor.effect === 'deferred' ? ringing - 1.55 : null
            if (elapsed !== null && (elapsed < 0 || elapsed >= visitor.duration)) {
                visitor.model.visible = false
                continue
            }
            const loop = visitor.effect === 'pid' ? Math.min(.999, time / visitor.duration + visitor.phase) : (time / visitor.duration + visitor.phase) % 1
            const fraction = elapsed !== null ? elapsed / visitor.duration : loop
            const along = fraction * (visitor.path.length - 1)
            const index = Math.floor(along)
            const [x, z] = visitor.path[index]
            const [nx, nz] = visitor.path[index + 1]
            const f = along - index
            const px = x + (nx - x) * f
            const pz = z + (nz - z) * f
            visitor.model.visible = Math.hypot(px - player.x, pz - player.z) < (phone ? 29 : 48)
            if (!visitor.model.visible) continue
            const sitting = visitor.effect === 'seat' && x === nx && z === nz
            const standing = x === nx && z === nz
            if (visitor.parcel && visitor.region === 'town') visitor.parcel.material.color.set(index >= 3 ? '#a7b783' : '#edca88')
            const swing = standing ? 0 : Math.sin(time * (elapsed === null ? 10 : 18) + visitor.phase * 8) * .48
            visitor.model.position.set(px, floorHeight(px, pz) + (sitting ? -.16 : Math.abs(swing) * .055), pz)
            visitor.model.rotation.y = sitting ? (z > -1 ? Math.PI : 0) : Math.atan2(nx - x, nz - z)
            visitor.limbs.forEach(({ leg, arm }, i) => {
                leg.rotation.x = sitting ? -1.2 : swing * (i ? 1 : -1)
                arm.rotation.x = swing * (i ? -.75 : .75)
            })
        }
        for (const effect of effects) {
            if (effect.tower) effect.tower.position.y = THREE.MathUtils.lerp(effect.tower.position.y, effect.y + (raised ? 1.05 : 0), dt * 3)
        }
    }

    function update(player, dt, render = true) {
        time += dt
        for (const model of doorModels.values()) {
            const { door } = model
            const nearPlayer = Math.hypot(player.x - door.x, player.z - door.z) < 3.3
            const nearCourier = door.id === 'gate' && actors.slice(0, 5).some(actor => actor.model.visible && Math.abs(actor.model.position.z - 15) < 2.4)
            for (const { leaf } of model.leaves) leaf.parent.visible = Math.abs(door.z - player.z) < (phone ? 48 : 64)
            model.open = THREE.MathUtils.clamp(model.open + (nearPlayer || nearCourier ? 1 : -1) * dt * 3.8, 0, 1)
            for (const { leaf, sign } of model.leaves) leaf.rotation.y = sign * model.open * (Math.PI / 2 + .08)
        }
        animateActors(player, dt)
        if (!render) return
        let closest
        let torchDistance = 6.5
        for (const { torch } of effects) {
            if (!torch || (!lamps && torch.zone === 'power')) continue
            const distance = Math.hypot(torch.x - player.x, torch.z - player.z)
            if (distance < torchDistance) {
                closest = torch
                torchDistance = distance
            }
        }
        localLight.intensity = closest ? 1.05 + Math.sin(time * 10) * .13 : 0
        if (closest) localLight.position.set(closest.x, closest.y, closest.z)
        for (const hall of halls) {
            const group = groups.get(hall.id)
            group.visible = Math.abs(hall.z - player.z) < (phone ? 53 : 82)
        }
        camera.position.set(player.x, player.y ?? floorHeight(player.x, player.z) + 1.65, player.z)
        camera.rotation.set(player.pitch, player.yaw, 0)
        renderer.render(scene, camera)
    }

    function sceneryBounds(zone) {
        const boxes = []
        const instance = new THREE.Matrix4()
        scene.updateMatrixWorld(true)
        groups.get(zone).traverse(mesh => {
            if (!mesh.isMesh) return
            mesh.geometry.computeBoundingBox()
            for (let index = 0; index < (mesh.isInstancedMesh ? mesh.count : 1); index++) {
                const box = mesh.geometry.boundingBox.clone()
                if (mesh.isInstancedMesh) {
                    mesh.getMatrixAt(index, instance)
                    box.applyMatrix4(instance)
                }
                box.applyMatrix4(mesh.matrixWorld)
                boxes.push({ min: box.min.toArray(), max: box.max.toArray() })
            }
        })
        return boxes
    }

    return {
        ...(import.meta.env.DEV ? {
            visibility: () => ({
                far: camera.far,
                fog: { near: scene.fog.near, far: scene.fog.far },
                hills: sceneryBounds('hills'),
                clouds: sceneryBounds('clouds'),
            }),
        } : {}),
        update,
        resize(w, h) {
            camera.aspect = w / Math.max(1, h)
            camera.updateProjectionMatrix()
            renderer.setSize(w, h, false)
        },
        doorOpenness: id => doorModels.get(id)?.open ?? 1,
        ring() {
            bellTime = time
        },
        scaffold() {
            raised = !raised
            return raised
        },
        toggleLamps() {
            lamps = !lamps
            const group = groups.get('power')
            group.traverse(object => {
                if (object.isInstancedMesh && (object.material === materials.flame || object.material === materials.amber)) object.visible = lamps
            })
            return lamps
        },
        dispose() {
            const released = new Set()
            const release = resource => {
                if (!resource || released.has(resource)) return
                released.add(resource)
                resource.dispose()
            }
            scene.traverse(object => {
                release(object.geometry)
                release(object.material?.map)
                release(object.material?.normalMap)
                release(object.material?.roughnessMap)
                release(object.material)
                if (object.isInstancedMesh) object.dispose()
            })
            renderer.dispose()
        },
    }
}
