import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium, devices } from 'playwright'
import { byId, halls, stops, tour } from '../src/components/Games/linuxCastle/guide.mjs'
import { blocked, bounds, clearSegment, floorHeight, nav, roomAt, routeBetween } from '../src/components/Games/linuxCastle/level.mjs'
import { walkRoute } from '../src/components/Games/linuxCastle/navigation.mjs'
import { trials } from '../src/components/Games/linuxCastle/trials.mjs'

const expected = [
    'town', 'gate', 'scheduler', 'process', 'memory', 'vfs', 'block', 'drivers',
    'irq', 'time', 'network', 'ipc', 'security', 'crypto', 'power', 'modules', 'boot', 'arch',
]
assert.deepEqual(new Set(stops.map(stop => stop.id)), new Set(expected))
assert.equal(stops.length, expected.length)
assert.deepEqual(new Set(tour), new Set(expected))
assert.equal(tour.length, expected.length)
assert.equal(tour[0], 'town')
assert.equal(tour[1], 'gate')

for (const stop of stops) {
    assert.ok(stop.subsystem && stop.text && /[\w*]+\//.test(stop.source), `${stop.id} needs its plaque and source path`)
    assert.ok(Number.isFinite(stop.plaque.x) && Number.isFinite(stop.plaque.z), `${stop.id} needs a plaque in the scene`)
    assert.equal(roomAt(stop.station.x, stop.station.z), stop.id)
    assert.ok(routeBetween('town', stop.id).includes('gate') || stop.id === 'town', `${stop.id} is unreachable from the entrance`)
}
for (const [id, point] of Object.entries(nav)) {
    assert.equal(blocked(point.x, point.z), false, id)
    for (const next of point.links) assert.ok(clearSegment(point, nav[next]), `Collision on ${id} → ${next}`)
}
const visibilitySamples = tour.map(id => ({ ...nav[id], label: id }))
for (let index = 1; index < tour.length; index++) {
    let point = nav[tour[index - 1]]
    const route = walkRoute(point, tour[index])
    assert.ok(route.length, `Unreachable tour stop ${tour[index]}`)
    for (const waypoint of route) {
        assert.ok(clearSegment(point, waypoint), `Blocked tour leg toward ${tour[index]}`)
        const dx = waypoint.x - point.x
        const dz = waypoint.z - point.z
        const length = Math.hypot(dx, dz)
        if (length > 0) {
            const intervals = Math.ceil(length / 3)
            for (let step = 1; step <= intervals; step++) {
                visibilitySamples.push({
                    x: point.x + dx * step / intervals,
                    z: point.z + dz * step / intervals,
                    label: `${tour[index - 1]} → ${tour[index]}`,
                })
            }
        }
        point = waypoint
    }
    assert.equal(point, nav[tour[index]])
}
for (const hall of halls) {
    assert.ok(blocked(hall.side * 9, hall.z + 4), `${hall.id} wall allows crossing`)
    assert.ok(blocked(hall.side * 9, hall.z, () => 0), `${hall.id} door does not collide when closed`)
    for (const exhibit of hall.exhibitPoints) {
        const aisle = { x: exhibit.x, z: hall.z }
        const reading = { x: exhibit.x, z: hall.z + Math.sign(exhibit.z - hall.z) * 2.2 }
        assert.ok(clearSegment(hall.station, aisle) && clearSegment(aisle, reading), `Blocked exhibit in ${hall.id}`)
    }
}
for (const stop of stops) {
    const trial = trials[stop.id]
    assert.ok(trial, `${stop.id} needs a seal trial`)
    assert.equal(trial.options.length, 3)
    assert.equal(new Set(trial.options).size, 3, `${stop.id} trial repeats an option`)
    assert.ok(trial.answer >= 0 && trial.answer < 3 && trial.question && trial.why)
}
assert.equal(Object.keys(trials).length, stops.length)
assert.ok(new Set(stops.map(stop => trials[stop.id].answer)).size > 1, 'Right answers should not always sit in the same place')
assert.ok(floorHeight(31, byId.network.z) > 4)
assert.ok(floorHeight(-24, byId.memory.z) < -1)
assert.ok(floorHeight(-24, byId.arch.z) < -2)
console.log('Verified all 18 stops, plaque source paths, door and wall collision, exhibits, ramps and guided routes.')

if (process.argv.includes('--graph-only')) process.exit(0)

const origin = process.argv[2] ?? 'http://127.0.0.1:5173'
const shots = resolve(process.argv[3] ?? '/tmp/claude-1000/s/120586885155/scratchpad/shots')
const makeCover = process.argv.includes('--cover')
await mkdir(shots, { recursive: true })
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
const warnings = []

function watch(page) {
    page.on('pageerror', error => warnings.push(error.message))
    page.on('console', message => {
        if (message.type() === 'error' && /THREE|WebGL/.test(message.text())) warnings.push(message.text())
    })
}

async function ready(page, board = false) {
    if (board) {
        await page.goto(origin)
        const card = page.locator('a[href="/g/LinuxCastle"]')
        await card.waitFor()
        assert.equal(await card.count(), 1)
        assert.equal(await page.locator('a[href^="/g/"]').count(), 8)
        await card.click()
    } else {
        await page.goto(`${origin}/g/LinuxCastle`)
    }
    await page.waitForFunction(() => !!window.__linuxCastle)
    await page.getByRole('button', { name: 'Explore the castle' }).waitFor()
}

async function state(page) {
    return page.evaluate(() => window.__linuxCastle.state())
}

async function pose(page, position) {
    await page.evaluate(next => window.__linuxCastle.pose(next), position)
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
}

async function capture(page, label) {
    await page.screenshot({ path: resolve(shots, `castle-${label}.png`), animations: 'disabled' })
}

async function verifyVisibility(page) {
    const { hills, clouds, fog, far } = await page.evaluate(() => window.__linuxCastle.visibility())
    const highestRoof = 20
    for (const [name, scenery] of Object.entries({ hills, clouds })) {
        assert.ok(scenery.length > 0, `Missing ${name} geometry`)
        for (const [index, { min, max }] of scenery.entries()) {
            assert.ok(max[0] < bounds.left || min[0] > bounds.right || max[2] < bounds.top || min[2] > bounds.bottom,
                `${name} instance ${index} overlaps the castle footprint`)
            if (name === 'clouds') assert.ok(min[1] > highestRoof, `Cloud ${index} is below roof clearance`)
        }
    }
    assert.ok(fog.near >= 0 && fog.far > fog.near, 'Expected distance-based fog with valid near and far values')
    for (const { x, z, label } of visibilitySamples) {
        // Distance to the farthest site corner bounds fog depth and clipping for every view direction.
        const eye = floorHeight(x, z) + 1.65
        const depth = Math.hypot(
            Math.max(x - bounds.left, bounds.right - x),
            Math.max(eye + 3, highestRoof - eye),
            Math.max(z - bounds.top, bounds.bottom - z),
        )
        const position = `${label} at (${x.toFixed(1)}, ${z.toFixed(1)})`
        assert.ok(far > depth, `Camera far plane clips the site from ${position}`)
        // Match the smoothstep used by the Three.js linear fog shader.
        const t = Math.min(1, Math.max(0, (depth - fog.near) / (fog.far - fog.near)))
        assert.ok(t * t * (3 - 2 * t) < 1 / 3, `Fog obscures too much of the site from ${position}`)
    }
}

try {
    const desktop = await browser.newPage({ viewport: { width: 1200, height: 750 } })
    watch(desktop)
    await ready(desktop, true)
    await verifyVisibility(desktop)
    await capture(desktop, 'exterior')

    if (makeCover) {
        const session = await desktop.context().newCDPSession(desktop)
        await pose(desktop, { x: -2.1, z: 33.8, yaw: -.105, y: 2.75, pitch: .055 })
        const clean = await desktop.addStyleTag({ content: '.castle > :not(canvas) { visibility:hidden !important; }' })
        const capture = await session.send('Page.captureScreenshot', { format: 'webp', quality: 87, fromSurface: true })
        await writeFile(new URL('../public/games/linux-castle-cover.webp', import.meta.url), Buffer.from(capture.data, 'base64'))
        await clean.evaluate(node => node.remove())
        await pose(desktop, { x: 0, z: 34, yaw: 0, pitch: .04 })
    }

    await desktop.getByRole('button', { name: 'Explore the castle' }).click()
    await desktop.waitForFunction(() => window.__linuxCastle.state().locked)
    const before = await state(desktop)
    // CDP's absolute mouse moves report zero relative movement in headless pointer lock.
    await desktop.evaluate(() => document.dispatchEvent(new MouseEvent('mousemove', { movementX: 43, movementY: 12 })))
    await desktop.waitForFunction(yaw => Math.abs(window.__linuxCastle.state().yaw - yaw) > .01, before.yaw)
    await pose(desktop, { x: 0, z: 19, yaw: 0 })
    await desktop.keyboard.down('KeyW')
    await desktop.waitForFunction(() => window.__linuxCastle.state().z < 13, null, { timeout: 15000 })
    await desktop.keyboard.up('KeyW')
    await pose(desktop, { x: .18, z: 14.3, yaw: .72, y: 1.73, pitch: -.02 })
    await capture(desktop, 'gate')

    await pose(desktop, { x: -11, z: 0, yaw: Math.PI / 2, y: 1.92, pitch: .03 })
    await capture(desktop, 'scheduler')
    await pose(desktop, { x: -12, z: 0, yaw: Math.PI })
    await desktop.keyboard.press('KeyE')
    await desktop.getByRole('heading', { name: 'Process scheduler' }).waitFor()
    const schedulerTrial = trials.scheduler
    const trialBox = desktop.getByRole('region', { name: 'Seal trial' })
    await trialBox.getByRole('button', { name: schedulerTrial.options[(schedulerTrial.answer + 1) % 3], exact: true }).click()
    await trialBox.getByText('Not quite').waitFor()
    assert.equal((await state(desktop)).seals.scheduler, undefined)
    await trialBox.getByRole('button', { name: schedulerTrial.options[schedulerTrial.answer], exact: true }).click()
    await trialBox.getByText('Silver seal earned').waitFor()
    assert.equal((await state(desktop)).seals.scheduler, 'silver')
    await capture(desktop, 'trial')
    await desktop.keyboard.press('Escape')
    await pose(desktop, { x: -4.5, z: 0, yaw: Math.PI / 2, y: 3.2, pitch: .16 })
    await desktop.waitForTimeout(700)
    await capture(desktop, 'medallion')

    await pose(desktop, { x: -12, z: -20.42, yaw: 1.63, y: 2.14, pitch: -.12 })
    await capture(desktop, 'memory')
    await pose(desktop, { x: 30.15, z: -83.84, yaw: 1.59, y: 6.4, pitch: -.23 })
    await capture(desktop, 'network')
    await desktop.keyboard.press('KeyM')
    await desktop.getByRole('heading', { name: 'Castle map' }).waitFor()
    assert.equal(await desktop.getByLabel('You are here').count(), 1)
    await capture(desktop, 'map')

    await desktop.reload()
    await desktop.waitForFunction(() => !!window.__linuxCastle)
    assert.equal((await state(desktop)).seals.scheduler, 'silver', 'Seals should survive a reload')
    await desktop.getByRole('button', { name: 'Take the guided tour' }).click()
    for (const [index, id] of tour.entries()) {
        // Advance the same walk and door simulation without drawing each intermediate frame.
        await desktop.evaluate(() => window.__linuxCastle.finishTourLeg())
        const dialog = desktop.getByRole('dialog')
        await dialog.getByRole('heading', { name: byId[id].subsystem, exact: true }).waitFor()
        assert.ok((await state(desktop)).visited.includes(id))
        if (id !== 'scheduler') {
            await dialog.getByRole('button', { name: trials[id].options[trials[id].answer], exact: true }).click()
            await dialog.getByText('Gold seal earned').waitFor()
        }
        if (index < tour.length - 1) await dialog.getByRole('button', { name: /^Walk to / }).click()
    }
    assert.equal(Object.keys((await state(desktop)).seals).length, tour.length)
    await desktop.getByRole('button', { name: 'Finish tour' }).click()
    await desktop.getByRole('button', { name: '18/18 Visited' }).click()
    await desktop.getByRole('heading', { name: 'Keeper of the Kernel' }).waitFor()
    await desktop.getByText('17 gold on the first try').waitFor()
    await capture(desktop, 'ledger')
    await desktop.close()

    const phone = await browser.newPage({ ...devices['Pixel 7'], viewport: { width: 393, height: 852 }, deviceScaleFactor: 1 })
    watch(phone)
    await ready(phone)
    await verifyVisibility(phone)
    await phone.getByRole('button', { name: 'Explore the castle' }).tap()
    const touch = await phone.context().newCDPSession(phone)
    const stick = await phone.getByLabel('Movement joystick').boundingBox()
    const x = Math.round(stick.x + stick.width / 2)
    const y = Math.round(stick.y + 10)
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await phone.waitForFunction(() => window.__linuxCastle.state().z < 32.9)
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 229, y: 360 }] })
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 294, y: 385 }] })
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    assert.ok((await state(phone)).yaw < -.1, 'Touch drag should rotate the viewer')
    await pose(phone, { x: 1.9, z: 30.65, yaw: -.85 })
    await phone.touchscreen.tap(196, 409)
    await phone.getByRole('heading', { name: 'User space' }).waitFor()
    await phone.getByRole('button', { name: 'Keep exploring' }).tap()
    await pose(phone, { x: .04, z: 27.5, yaw: 0, y: 1.76, pitch: .13 })
    await capture(phone, 'phone')
    await phone.getByRole('button', { name: 'Map', exact: true }).tap()
    await phone.getByRole('heading', { name: 'Castle map' }).waitFor()
    assert.equal(await phone.locator('.castle-map-room').count(), 16)
    await capture(phone, 'phone-map')

    assert.deepEqual(warnings, [], 'Browser errors')
    console.log(`Verified scenery clearance, fog and camera range at ${visibilitySamples.length} tour samples on desktop and mobile.`)
    console.log('Chromium desktop and Pixel 7 emulation passed. Screenshots saved to', shots)
} finally {
    await browser.close()
}
