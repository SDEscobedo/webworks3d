import * as THREE from 'three'
import { RADIUS, RUNWAY, SUN, SEED, clamp, smooth, terrainHeight } from './planet.mjs'
import { BLIND_THRESHOLD, updateRepresentation } from './flight.mjs'
import { TILE_SEGMENTS } from './terrain.mjs'
import { createChunks } from './chunks.js'
import { makeCraft } from './craft.js'
import { screenVertex, skyFragment, terrainVertex, terrainFragment, plasmaFragment, shockVertex, shockFragment, shadowVertex, shadowFragment } from './shaders.js'

export const PRESETS = {
    Low: { pixelRatio: 0.82, level: 12, orbitLevel: 6, error: 0.39, tiles: 76, cache: 185, uploads: 3, steps: 5, clouds: 1, detail: 1 },
    Medium: { pixelRatio: 1, level: 13, orbitLevel: 7, error: 0.28, tiles: 124, cache: 285, uploads: 4, steps: 8, clouds: 1, detail: 1 },
    High: { pixelRatio: 1.33, level: 14, orbitLevel: 8, error: 0.21, tiles: 170, cache: 395, uploads: 5, steps: 12, clouds: 2, detail: 1 },
}
export function autoQuality() {
    return matchMedia('(pointer: coarse)').matches || (navigator.hardwareConcurrency || 4) <= 4 ? 'Low' : 'Medium'
}

function makeNoiseMap() {
    const data = new Uint8Array(128 * 128 * 4)
    let state = SEED
    for (let i = 0; i < data.length; i += 4) {
        state ^= state << 13
        state ^= state >>> 17
        state ^= state << 5
        data[i] = state & 255
        data[i+3] = 255
    }
    const texture = new THREE.DataTexture(data,128,128)
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping
    texture.magFilter = texture.minFilter = THREE.LinearFilter
    texture.needsUpdate = true
    return texture
}

function makeRunway(scene, sun) {
    const canvas = document.createElement('canvas')
    canvas.width = 96
    canvas.height = 3072
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#393c42'
    ctx.fillRect(0,0,96,3072)
    ctx.fillStyle = '#d8dacf'
    for (let y = 22; y < 3048; y += 39) ctx.fillRect(46,y,4,18)
    ctx.fillRect(5,0,1.5,3072)
    ctx.fillRect(90,0,1.5,3072)
    for (const y of [34,3015]) {
        for (let x = 12; x < 87; x += 9) ctx.fillRect(x,y,5,17)
    }
    ctx.fillStyle = '#e2e3d7'
    ctx.font = '24px monospace'
    ctx.textAlign = 'center'
    ctx.fillText('09',48,82)
    ctx.translate(96,3072)
    ctx.rotate(Math.PI)
    ctx.fillText('27',48,82)
    const texture = new THREE.CanvasTexture(canvas)
    texture.anisotropy = 4
    texture.encoding = THREE.sRGBEncoding
    const at = lon => new THREE.Vector3(Math.cos(lon),Math.sin(lon),0)
    const centre = at(RUNWAY.longitude).multiplyScalar(RADIUS / 1000)
    const geo = new THREE.PlaneGeometry(1,1,2,64)
    const positions = geo.getAttribute('position')
    const direction = new THREE.Vector3()
    for (let i = 0; i < positions.count; i++) {
        const longitude = RUNWAY.longitude + positions.getY(i) * RUNWAY.length / RADIUS
        direction.copy(at(longitude))
        direction.z = -positions.getX(i) * RUNWAY.width / RADIUS
        direction.setLength((RADIUS + RUNWAY.elevation + 0.37)/1000).sub(centre)
        positions.setXYZ(i,direction.x,direction.y,direction.z)
    }
    const mat = new THREE.MeshBasicMaterial({ map: texture, color: 0xffffff, side: THREE.DoubleSide })
    const brightness = 0.26 + 0.88 * Math.max(0,sun.dot(centre.clone().normalize()))
    mat.color.multiplyScalar(brightness)
    const pad = new THREE.Mesh(geo,mat)
    pad.frustumCulled = false
    scene.add(pad)
    return { centre, pad }
}

export function createView(host, name) {
    const settings = { ...PRESETS[name], segments: TILE_SEGMENTS }
    const renderer = new THREE.WebGLRenderer({ antialias: false, logarithmicDepthBuffer: true, powerPreference: 'high-performance' })
    renderer.outputEncoding = THREE.sRGBEncoding
    renderer.autoClear = false
    renderer.domElement.setAttribute('aria-label', 'Spaceplane flight view')
    host.appendChild(renderer.domElement)
    const world = new THREE.Scene()
    const sky = new THREE.Scene()
    const overlay = new THREE.Scene()
    const sun = new THREE.Vector3(...SUN).normalize()
    const key = new THREE.DirectionalLight(0xffe2be, 2.45)
    key.position.copy(sun).multiplyScalar(10)
    world.add(key)
    const ambient = new THREE.HemisphereLight(0x91b8f5,0x575064,0.72)
    world.add(ambient)
    const camera = new THREE.PerspectiveCamera(53, 1, 0.00007, 48000)
    const screenCamera = new THREE.Camera()
    const refract = new THREE.WebGLRenderTarget(1,1)
    const origin = new THREE.Vector3(), radial = new THREE.Vector3()
    const forward = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3()
    const look = new THREE.Vector3(), aim = new THREE.Vector3(), cameraRight = new THREE.Vector3(), cameraUp = new THREE.Vector3()
    const basis = new THREE.Matrix4()
    const craft = makeCraft()
    craft.object.scale.setScalar(0.001)
    world.add(craft.object)
    const runway = makeRunway(world,sun)
    const time = { value: 0 }, eye = { value: new THREE.Vector3() }
    const noiseMap = makeNoiseMap()
    const shared = { noiseMap: { value: noiseMap }, sun: { value: sun }, eye, time, planet: { value: RADIUS / 1000 }, cloudLayers: { value: settings.clouds } }
    const skyMaterial = new THREE.ShaderMaterial({
        vertexShader: screenVertex, fragmentShader: skyFragment, defines: { ATM_STEPS: settings.steps },
        uniforms: { ...shared, look: { value: look }, right: { value: cameraRight }, cameraUp: { value: cameraUp }, aperture: { value: new THREE.Vector2() } },
        depthTest: true, depthWrite: false,
    })
    const ground = new THREE.ShaderMaterial({
        vertexShader: terrainVertex, fragmentShader: terrainFragment, defines: { ATM_STEPS: Math.max(4,settings.steps - 2) },
        uniforms: { ...shared, origin: { value: origin }, detail: { value: settings.detail } },
    })
    const shock = new THREE.ShaderMaterial({
        vertexShader: shockVertex, fragmentShader: shockFragment,
        uniforms: { heat: { value: 0 }, clock: time },
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    })
    const sheath = new THREE.Mesh(new THREE.SphereGeometry(1,32,18),shock)
    sheath.scale.set(12.0,3.2,14.8)
    sheath.position.z = -1.4
    craft.object.add(sheath)
    const plasma = new THREE.ShaderMaterial({
        vertexShader: screenVertex, fragmentShader: plasmaFragment,
        uniforms: { blind: { value: 0 }, clock: time, inFlight: { value: refract.texture } },
        depthTest: false, depthWrite: false,
    })
    const quad = new THREE.PlaneGeometry(2,2)
    sky.add(new THREE.Mesh(quad,skyMaterial))
    overlay.add(new THREE.Mesh(quad,plasma))
    const chunks = createChunks(world,ground,settings)
    const view = { mode: 'Chase', azimuth: 0, pitch: 0, zoom: 1 }
    const shadowCaster = new THREE.ShaderMaterial({
        vertexShader: shadowVertex, fragmentShader: shadowFragment,
        uniforms: { opacity: { value: 0 } }, depthWrite: false, transparent: true,
    })
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(0.026,0.025),shadowCaster)
    const landingNormal = new THREE.Vector3(), landingForward = new THREE.Vector3()
    world.add(shadow)
    const transitions = []
    const pixel = new Uint8Array(4)
    let lastStats = {}
    function resetCamera() {
        view.azimuth = 0
        view.pitch = 0
        view.zoom = 1
    }
    function resize() {
        const w = host.clientWidth, h = host.clientHeight
        renderer.setPixelRatio(Math.min(devicePixelRatio || 1, settings.pixelRatio))
        renderer.setSize(Math.max(w,1),Math.max(h,1),false)
        refract.setSize(renderer.domElement.width,renderer.domElement.height)
        camera.aspect = w/Math.max(h,1)
    }
    function quality(preset) {
        // Keep the vertex grid fixed so cached neighbors share boundary samples.
        Object.assign(settings,PRESETS[preset])
        for (const mat of [skyMaterial,ground]) mat.needsUpdate = true
        skyMaterial.defines.ATM_STEPS = settings.steps
        ground.defines.ATM_STEPS = Math.max(4,settings.steps-2)
        shared.cloudLayers.value = settings.clouds
        ground.uniforms.detail.value = settings.detail
        resize()
    }
    function frameCamera(flight) {
        origin.copy(flight.position).multiplyScalar(0.001)
        radial.copy(flight.position).normalize()
        forward.copy(flight.forward)
        up.copy(flight.up).addScaledVector(forward,-flight.up.dot(forward)).normalize()
        right.crossVectors(up,forward).normalize()
        up.crossVectors(forward,right)
        craft.object.quaternion.setFromRotationMatrix(basis.makeBasis(right,up,forward))
        craft.update(flight)
        craft.object.visible = view.mode !== 'Cockpit'
        const orbital = smooth(125_000,172_000,flight.altitude)
        if (view.mode === 'Cockpit') {
            camera.position.copy(forward).multiplyScalar(0.0043).addScaledVector(up,0.00142)
            aim.copy(forward).applyAxisAngle(up,view.azimuth).applyAxisAngle(right,view.pitch)
            camera.up.copy(up)
        } else {
            forward.copy(flight.velocity).addScaledVector(radial,-flight.velocity.dot(radial)).normalize()
            right.crossVectors(radial,forward).normalize()
            const free = view.mode === 'Free'
            const angle = (free ? -1.15 : -0.37 - 0.27*smooth(2000,52_000,flight.altitude) - orbital*0.58) + view.azimuth
            const elevation = clamp((free ? 0.29 : 0.22 + orbital*0.12)+view.pitch,-1.32,1.32)
            const distance = (free ? 0.054 : 0.038 + 0.013*orbital)*view.zoom
            camera.position.copy(forward).multiplyScalar(-Math.cos(angle)*Math.cos(elevation)*distance)
                .addScaledVector(right,Math.sin(angle)*Math.cos(elevation)*distance)
                .addScaledVector(radial,Math.sin(elevation)*distance)
            aim.copy(camera.position).negate().addScaledVector(radial,0.0025)
            camera.up.copy(radial)
        }
        if (flight.altitude < flight.ground+140 && view.mode !== 'Cockpit') {
            const cameraFloor = flight.ground + 1.4 - flight.altitude
            const projection = camera.position.dot(radial)*1000
            if (projection < cameraFloor) camera.position.addScaledVector(radial,(cameraFloor-projection)/1000)
        }
        camera.fov = view.mode === 'Cockpit' ? clamp(58*view.zoom,27,96) : 51
        camera.updateProjectionMatrix()
        camera.lookAt(camera.position.clone().add(aim))
        camera.updateMatrixWorld()
        camera.getWorldDirection(look)
        cameraRight.setFromMatrixColumn(camera.matrixWorld,0)
        cameraUp.setFromMatrixColumn(camera.matrixWorld,1)
        const half = Math.tan(camera.fov * Math.PI / 360)
        skyMaterial.uniforms.aperture.value.set(half*camera.aspect,half)
        eye.value.copy(camera.position).add(origin)
        runway.pad.position.copy(runway.centre).sub(origin)
        runway.pad.visible = flight.local && Math.hypot(flight.along,flight.across) < 62_000
        const agl = flight.altitude-flight.ground
        const sunAngle = radial.dot(sun)
        shadow.visible = flight.local && agl < 145 && sunAngle > 0.16
        if (shadow.visible) {
            landingNormal.copy(origin).addScaledVector(sun,-agl/(1000*sunAngle)).normalize()
            const floor = Math.max(0,terrainHeight(landingNormal.x,landingNormal.y,landingNormal.z))
            shadow.position.copy(landingNormal).multiplyScalar((RADIUS+floor+0.52)/1000).sub(origin)
            landingForward.copy(flight.forward).addScaledVector(landingNormal,-flight.forward.dot(landingNormal)).normalize()
            right.crossVectors(landingForward,landingNormal).normalize()
            shadow.quaternion.setFromRotationMatrix(basis.makeBasis(right,landingForward,landingNormal))
            shadow.scale.setScalar(1 + agl*0.007)
            shadowCaster.uniforms.opacity.value = 0.46*(1-smooth(14,145,agl))
        }
        ambient.intensity = 0.28 + 0.51*smooth(-0.09,0.25,radial.dot(sun))
    }
    function render(flight, now) {
        const start = performance.now()
        frameCamera(flight)
        const staged = flight.altitude < 135_000
        const ready = chunks.update(origin,camera,flight.local,staged)
        time.value = now
        const glow = smooth(23_000,170_000,flight.heatFlux)
        shock.uniforms.heat.value = glow
        sheath.visible = glow > 0.01
        plasma.uniforms.blind.value = flight.blind
        function draw(showTerrain = false) {
            const distortion = flight.blind > 0.005 && flight.blind < BLIND_THRESHOLD
            if (distortion) renderer.setRenderTarget(refract)
            renderer.clear()
            if (flight.blind < BLIND_THRESHOLD || showTerrain) {
                renderer.render(world,camera)
                renderer.render(sky,screenCamera)
            }
            if (distortion) renderer.setRenderTarget(null)
            if (flight.blind > 0.005) renderer.render(overlay,screenCamera)
        }
        function sample() {
            const gl = renderer.getContext()
            gl.readPixels(Math.floor(gl.drawingBufferWidth/2),Math.floor(gl.drawingBufferHeight/2),1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
            return Array.from(pixel.slice(0,3))
        }
        if (!flight.local && ready && staged && flight.blind >= BLIND_THRESHOLD && flight.altitude < 91_000) {
            if (import.meta.env.DEV) draw(true)
            const before = import.meta.env.DEV ? sample() : null
            const sunBefore = sun.toArray()
            if (updateRepresentation(flight,ready)) {
                frameCamera(flight)
                chunks.update(origin,camera,true,staged)
                draw(import.meta.env.DEV)
                transitions.push({ time: flight.time, blind: flight.blind, altitude: flight.altitude,
                    before, after: import.meta.env.DEV ? sample() : null, sunBefore, sunAfter: sun.toArray() })
            }
        } else draw()
        lastStats = { ...chunks.stats(), submitMs: performance.now()-start }
    }
    const observer = new ResizeObserver(resize)
    observer.observe(host)
    resize()
    return {
        render, view, resize, quality, resetCamera, transitions, stats: () => lastStats,
        dispose() {
            observer.disconnect()
            chunks.dispose()
            const freed = new Set()
            for (const scene of [world,sky,overlay]) scene.traverse(object => {
                for (const asset of [object.geometry,...[].concat(object.material || [])]) {
                    if (asset && !freed.has(asset)) {
                        freed.add(asset)
                        asset.map?.dispose()
                        asset.dispose()
                    }
                }
            })
            noiseMap.dispose()
            refract.dispose()
            renderer.dispose()
            renderer.domElement.remove()
        },
    }
}
