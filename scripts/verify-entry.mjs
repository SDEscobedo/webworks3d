// Run with Node 22+ from the checkout. Pass an existing Vite development URL
// as the first argument to reuse it. ENTRY_SHOTS overrides the screenshot path.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium, devices } from 'playwright'
import { Flight, STEP, BLIND_THRESHOLD, HEAT_LIMIT, updateRepresentation } from '../src/components/Games/entry/flight.mjs'
import { terrainHeight, RADIUS, RUNWAY, SEED } from '../src/components/Games/entry/planet.mjs'
import { TILE_SEGMENTS, makeTile, tileDirection } from '../src/components/Games/entry/terrain.mjs'

const shots = process.env.ENTRY_SHOTS || '/tmp/claude-1000/s/120586885155/scratchpad/shots'
const url = process.argv[2] || 'http://127.0.0.1:5198'
const stages = ['orbit','plasma','high','low','landing']
const segments = TILE_SEGMENTS
const edgePosition = (data, index) => data.centre.map((origin, axis) => origin + data.vertices[index * 3 + axis])
const percentile = (list, rank) => [...list].sort((a,b) => a-b)[Math.floor((list.length-1)*rank)]
const timing = list => `p50 ${percentile(list,0.5).toFixed(4)} ms, p95 ${percentile(list,0.95).toFixed(4)} ms (n=${list.length})`
const field = (longitude,latitude) => [Math.cos(longitude)*Math.cos(latitude),Math.sin(longitude)*Math.cos(latitude),Math.sin(latitude)]
const degrees = angle => angle * Math.PI / 180

function verifyWorld() {
    const points = Array.from({ length: 512 }, (_, i) => field((i * 2.39996322973) % (2*Math.PI),Math.asin(2*(i+0.5)/512-1)))
    const terrain = points.map(point => terrainHeight(...point,SEED))
    assert.deepEqual(terrain,points.map(point => terrainHeight(...point,SEED)))
    const changed = terrain.filter((height,index) => height !== terrainHeight(...points[index],SEED+7)).length
    assert.ok(changed > 490)
    console.log(`Determinism: ${points.length} identical samples, ${changed} changed with a second seed, range ${Math.min(...terrain).toFixed(0)} to ${Math.max(...terrain).toFixed(0)} m`)

    let shared = 0, skirts = 0, maxError = 0
    for (let level = 1; level <= 13; level++) {
        const half = 2 ** (level-1)
        const west = { face: 0, level, x: half-1, y: half-1 }
        const east = { face: 0, level: level+1, x: 2*half, y: (half-1)*2 }
        const a = makeTile(west,segments), b = makeTile(east,segments)
        const side = segments+1
        for (let i = 0; i <= segments; i += 2) {
            const coarse = (i/2)*side+segments, fine = i*side
            assert.deepEqual(tileDirection(west,1,i/2/segments),tileDirection(east,0,i/segments))
            assert.equal(a.climate[coarse*2], b.climate[fine*2])
            const pa = edgePosition(a,coarse), pb = edgePosition(b,fine)
            const difference = Math.hypot(...pa.map((axis,j) => axis-pb[j]))*1000
            maxError = Math.max(maxError,difference)
            assert.ok(difference < 0.25,`LOD vertex error ${difference} m`)
            shared++
        }
        for (const mesh of [a,b]) {
            for (let i = 0; i < side; i++) {
                const upper = Math.hypot(...edgePosition(mesh,i))
                const lower = Math.hypot(...edgePosition(mesh,side*side+i))
                assert.ok(upper-lower >= 0.011)
                skirts++
            }
        }
    }
    const cubeEdges = new Map()
    for (let face = 0; face < 6; face++) {
        const tile = { face, level: 0, x: 0, y: 0 }
        for (let i = 0; i <= segments; i++) {
            const t = i/segments
            for (const [u,v] of [[t,0],[t,1],[0,t],[1,t]]) {
                const point = tileDirection(tile,u,v)
                const id = point.map(value => Math.abs(value) < 1e-12 ? '0' : value.toFixed(12)).join(',')
                const height = terrainHeight(...point)
                const previous = cubeEdges.get(id)
                if (previous) {
                    assert.ok(Math.abs(height-previous.height) < 1e-8)
                    previous.faces.add(face)
                    shared++
                } else cubeEdges.set(id,{ height, faces: new Set([face]) })
            }
        }
    }
    assert.equal(cubeEdges.size, 12*(segments-1)+8)
    assert.ok([...cubeEdges.values()].every(({ faces }) => faces.size >= 2))
    console.log(`LOD: ${shared} shared samples including all twelve cube-face boundaries, ${skirts} skirt depths, max float geometry error ${maxError.toFixed(4)} m`)
}

function verifyFlight() {
    const circular = new Flight()
    const initialAltitude = circular.altitude
    const initialSpeed = circular.speed
    let drift = 0, speedError = 0
    const stepTimes = []
    for (let i = 0; i < 57_000; i++) {
        const begin = performance.now()
        circular.step()
        stepTimes.push(performance.now()-begin)
        drift = Math.max(drift, Math.abs(circular.altitude-initialAltitude))
        speedError = Math.max(speedError, Math.abs(circular.speed-initialSpeed))
    }
    assert.ok(drift < 1 && speedError < 0.01)
    console.log(`Circular orbit: 5,700 s, max altitude excursion ${drift.toFixed(4)} m, speed excursion ${speedError.toFixed(6)} m/s`)
    console.log(`Physics step (${STEP} s simulated): ${timing(stepTimes)}`)

    const good = new Flight()
    good.assist = true
    good.deorbit()
    let peak = { flux: 0 }
    let maxHeat = 0, transition
    for (let i = 0; i < 49_000 && !good.done; i++) {
        good.step()
        if (good.heatFlux > peak.flux) peak = { flux: good.heatFlux, time: good.time, altitude: good.altitude }
        maxHeat = Math.max(maxHeat,good.heat)
        if (!transition && updateRepresentation(good,true)) transition = { time: good.time, blind: good.blind }
    }
    assert.ok(peak.altitude < 100_000 && peak.altitude > 50_000 && peak.flux > 500_000 && good.heatFlux < peak.flux / 100)
    assert.ok(maxHeat < HEAT_LIMIT && transition.blind >= BLIND_THRESHOLD)
    assert.equal(good.done,'Soft landing')
    assert.ok(Math.abs(good.touchdown.along) < RUNWAY.length/2 && Math.abs(good.touchdown.across) < RUNWAY.width/2)
    assert.ok(good.touchdown.bank < 13 && good.touchdown.vertical > -4.5)
    assert.ok(terrainHeight(...field(RUNWAY.longitude,degrees(0))) > 0)
    console.log(`Assisted entry: peak ${(peak.flux/1000).toFixed(1)} kW/m² at ${(peak.altitude/1000).toFixed(2)} km, max shield load ${(100*maxHeat/HEAT_LIMIT).toFixed(1)}%, handoff at ${(transition.blind*100).toFixed(0)}% blind`)
    console.log(`Assist: ${good.done} after ${good.time.toFixed(1)} s at ${good.touchdown.speed.toFixed(1)} m/s, vertical ${good.touchdown.vertical.toFixed(2)} m/s, ${good.touchdown.along.toFixed(1)} m along runway, ${good.touchdown.across.toFixed(1)} m cross-track`)

    for (let i = 0; i < 650 && good.rollout; i++) good.step()
    assert.ok(!good.rollout && good.speed < 0.01 && Math.abs(good.along) < RUNWAY.length/2)
    console.log(`Rollout: stopped at ${good.along.toFixed(1)} m along runway`)

    const wrong = new Flight()
    wrong.deorbit()
    for (let i = 0; i < 20_000 && !wrong.done; i++) wrong.step()
    assert.equal(wrong.done,'Heat shield failure')
    assert.ok(wrong.heat > HEAT_LIMIT)
    console.log(`Bad attitude: failure at ${(wrong.altitude/1000).toFixed(2)} km and ${(100*wrong.heat/HEAT_LIMIT).toFixed(1)}% shield limit`)
}

async function connect() {
    if (process.argv[2]) return
    for (let i = 0; i < 55; i++) {
        try {
            if ((await fetch(url)).ok) return
        } catch { /* Vite is still starting. */ }
        await new Promise(resolve => setTimeout(resolve,180))
    }
    throw new Error('Vite did not start')
}

async function settle(page, count = 18) {
    let stats
    const samples = []
    for (let i = 0; i < count; i++) {
        stats = await page.evaluate(() => window.__entry.draw())
        samples.push(stats.submitMs)
        await page.waitForTimeout(32)
    }
    return { ...stats, submit: timing(samples) }
}

async function openGame(context, errors) {
    const page = await context.newPage()
    page.on('pageerror',error => errors.push(error.message))
    page.on('console',entry => {
        if (entry.type() === 'error') errors.push(entry.text())
    })
    await page.goto(url+'/g/Entry')
    await page.waitForFunction(() => window.__entry)
    return page
}

const onlyPhysics = process.argv.includes('--physics')
verifyWorld()
verifyFlight()
if (onlyPhysics) process.exit(0)

await mkdir(shots,{ recursive: true })
const server = process.argv[2] ? null : spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port','5198','--strictPort'],{ stdio: 'inherit' })
if (server) console.log(`Started Vite PID ${server.pid}`)
let browser
try {
    await connect()
    browser = await chromium.launch({ args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader'] })
    const desktop = await browser.newContext({ viewport: { width: 1200,height: 750 }, deviceScaleFactor: 1 })
    const errors = []
    const page = await openGame(desktop,errors)
    await page.waitForTimeout(2200)
    const before = await page.evaluate(() => window.__entry.inspect())
    assert.equal(before.canvas.width,1200)
    assert.ok(before.frameTimes.length > 4)
    console.log(`Desktop animation (headless SwiftShader): ${timing(before.frameTimes)}. CPU render submit: ${timing(before.submissions)}`)
    await page.keyboard.press('KeyC')
    assert.equal(await page.evaluate(() => window.__entry.inspect().camera),'Cockpit')
    await page.keyboard.press('KeyC')
    assert.equal(await page.evaluate(() => window.__entry.inspect().camera),'Free')
    await page.keyboard.press('KeyC')
    await page.mouse.move(630,340)
    await page.mouse.down()
    await page.mouse.move(720,360,{ steps:4 })
    await page.mouse.up()
    assert.notEqual(await page.evaluate(() => window.__entry.inspect().azimuth),0)
    await page.mouse.wheel(0,155)
    await page.waitForFunction(() => window.__entry.inspect().zoom > 1)
    await page.keyboard.press('KeyR')
    assert.equal(await page.evaluate(() => window.__entry.inspect().zoom),1)
    for (const preset of ['Low','High','Medium','Auto']) {
        await page.getByLabel('Rendering quality').selectOption(preset)
        if (preset !== 'Auto') assert.equal(await page.evaluate(() => window.__entry.inspect().quality),preset)
    }
    await page.getByRole('button',{ name:'Deorbit burn' }).click()
    await page.getByText('Aligning retrograde and lowering periapsis').waitFor()
    await page.evaluate(() => window.__entry.begin())

    // Use a fresh orbital page for the orbit screenshot and cover before the burn.
    const orbitPage = await openGame(desktop,errors)
    await orbitPage.getByLabel('Rendering quality').selectOption('Medium')
    await orbitPage.waitForTimeout(2300)
    await orbitPage.screenshot({ path: resolve(shots,'entry-orbit.png') })
    if (process.env.ENTRY_WRITE_COVER === '1') {
        await orbitPage.evaluate(() => window.__entry.cover())
        const buffer = await orbitPage.screenshot()
        const convert = spawnSync('convert',['png:-','-quality','89','public/games/entry-cover.webp'],{ input:buffer, stdio:['pipe','ignore','inherit'] })
        assert.equal(convert.status,0)
    }
    await orbitPage.close()

    for (const stage of stages.slice(1)) {
        const move = stage === 'high' ? 'switch' : stage
        const performance = await page.evaluate(marker => window.__entry.advance(marker),move)
        let stats = await settle(page,stage === 'low' || stage === 'landing' ? 34 : 24)
        if (stage === 'high') {
            const { transitions } = await page.evaluate(() => window.__entry.inspect())
            assert.equal(transitions.length,1)
            const cut = transitions[0]
            const colorDelta = Math.hypot(...cut.before.map((channel,index) => channel-cut.after[index]))/255
            const sunDelta = Math.hypot(...cut.sunBefore.map((axis,index) => axis-cut.sunAfter[index]))
            assert.ok(cut.blind >= BLIND_THRESHOLD && colorDelta < 0.02 && sunDelta < 0.0001)
            console.log(`WebGL handoff: ${cut.altitude.toFixed(0)} m, blind ${cut.blind.toFixed(3)}, centre RGB ${cut.before} → ${cut.after}, color Δ ${colorDelta.toFixed(5)}, sun Δ ${sunDelta.toFixed(6)}`)
            const high = await page.evaluate(() => window.__entry.advance('high'))
            assert.ok(high.local && high.blind < 0.02 && high.altitude > 35_000)
            console.log(`Post-handoff physics batch: ${high.ms.toFixed(2)} ms / ${high.steps} steps`)
            stats = await settle(page,24)
        }
        if (stage === 'landing') assert.equal(performance.done,'Soft landing')
        await page.screenshot({ path: resolve(shots,`entry-${stage}.png`) })
        console.log(`${stage}: ${performance.ms.toFixed(2)} ms / ${performance.steps} physics steps, CPU submit ${stats.submit}, ${stats.visible} chunks, ${stats.cached} cached`)
    }

    const home = await desktop.newPage()
    await home.goto(url)
    const cards = home.locator('a[href^="/g/"]')
    assert.equal(await cards.last().getAttribute('href'),'/g/Entry')
    await cards.last().locator('img').evaluate(image => image.decode())
    await home.close()
    await desktop.close()
    const phone = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1 })
    const mobile = await openGame(phone,errors)
    await mobile.getByLabel('Virtual flight stick').waitFor({ state:'visible' })
    await mobile.getByRole('button',{ name:'Assist on' }).tap()
    await mobile.getByRole('button',{ name:'Gear' }).tap()
    assert.equal(await mobile.getByRole('button',{ name:'Gear' }).getAttribute('aria-pressed'),'true')
    await mobile.getByRole('button',{ name:'Gear' }).tap()
    await mobile.getByRole('button',{ name:'Manual' }).tap()
    const touch = await phone.newCDPSession(mobile)
    const dispatch = (type, touchPoints) => touch.send('Input.dispatchTouchEvent',{ type, touchPoints })
    await dispatch('touchStart',[{x:145,y:280,id:1},{x:246,y:280,id:2}])
    await dispatch('touchMove',[{x:100,y:280,id:1},{x:285,y:280,id:2}])
    await dispatch('touchEnd',[])
    assert.ok(await mobile.evaluate(() => window.__entry.inspect().zoom) < 1)
    await mobile.getByRole('button',{ name:'Chase' }).tap()
    await mobile.getByRole('button',{ name:'Cockpit' }).tap()
    await mobile.getByRole('button',{ name:'Free' }).tap()
    await mobile.waitForTimeout(1800)
    await mobile.screenshot({ path: resolve(shots,'entry-phone.png') })
    const phoneStats = await mobile.evaluate(() => window.__entry.inspect())
    assert.equal(phoneStats.quality,'Low')
    assert.equal(phoneStats.canvas.width,390)
    console.log(`Phone ${phoneStats.canvas.width} × ${phoneStats.canvas.height} Low, animation ${timing(phoneStats.frameTimes)}, CPU render submit ${timing(phoneStats.submissions)}`)
    assert.deepEqual(errors,[])
    console.log('Playwright: 6 screenshots, 3 camera modes, 3 presets, desktop drag/wheel/reset, deorbit, board order and cover, phone pinch and gear. PASS')
} finally {
    try {
        await browser?.close()
    } finally {
        if (server && server.exitCode === null && server.signalCode === null) {
            const exited = once(server,'exit')
            server.kill('SIGTERM')
            await exited
            console.log(`Stopped Vite PID ${server.pid}`)
        }
    }
}
