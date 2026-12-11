import { Vector3 } from 'three'
import { RADIUS, MU, GRAVITY, SCALE_HEIGHT, RUNWAY, terrainHeight, runwayCoordinates, clamp, mix, smooth } from './planet.mjs'

export const STEP = 0.1
export const HEAT_LIMIT = 1.12e6
export const BLIND_THRESHOLD = 0.9
const RAD = Math.PI / 180
const ORBIT_HEIGHT = 185_000
const MASS = 15_500
const AREA = 63
const pUp = new Vector3(), tangent = new Vector3(), axis = new Vector3()
const lift = new Vector3(), acceleration = new Vector3(), thrust = new Vector3()

function guidance(s) {
    const { altitude, ground, speed, vertical, along, across, headingError } = s
    const agl = altitude - ground
    const distance = -along
    s.flaps = speed < 145 && altitude < 2800
    s.gear = speed < 140 && distance < 14_000 && agl < 1200
    const entry = speed > 1180
    if (entry) {
        s.phase = 'Entry'
        const targetVertical = -mix(31, 125, smooth(1900, 7200, speed))
        return {
            aoa: mix(12, 41, smooth(1250, 3900, speed)) + clamp((targetVertical - vertical) * 0.03, -3, 7),
            bank: clamp(-headingError * 2 - across * 0.00012, -35, 35),
            throttle: 0,
        }
    }
    s.phase = speed > 200 ? 'Descent' : distance > 12_000 ? 'Approach' : 'Final'
    const runwayHeight = RUNWAY.elevation + 2.2
    const targetSpeed = mix(91, 175, smooth(8700, 55_000, distance))
    const flare = 1 - smooth(10, 47, agl)
    const targetAltitude = runwayHeight + clamp((distance - 160) * 0.076, 0, 34_000)
    const slope = mix(-0.076, -0.016, flare)
    const desiredVertical = clamp(speed * slope + (targetAltitude - altitude) / 15, -170, 15)
    const q = 0.5 * s.density * speed * speed * AREA / MASS
    const requiredLift = GRAVITY + (desiredVertical - vertical) / mix(4, 0.8, flare)
    const flapLift = s.flaps ? 0.27 : 0
    const aoa = (requiredLift / Math.max(q, 1) * Math.sqrt(1 + (speed / 343) ** 2 * 0.025) - 0.14 - flapLift) / 0.073
    const throttle = clamp((targetSpeed - speed) / 31 + (s.flaps ? 0.07 : 0), 0, 0.85)
    return {
        aoa: clamp(aoa, -8, 17),
        bank: clamp(-headingError * 1.5 - across * 0.0014, -38, 38),
        throttle,
        brake: clamp((speed - targetSpeed - 8) / 75, 0, 1),
    }
}

export class Flight {
    constructor() {
        const r = RADIUS + ORBIT_HEIGHT
        this.position = new Vector3(r, 0, 0)
        this.velocity = new Vector3(0, Math.sqrt(MU / r), 0)
        this.forward = new Vector3(0, 1, 0)
        this.up = new Vector3(1, 0, 0)
        this.fuel = 1
        this.heat = 0
        this.heatFlux = 0
        this.blind = 0
        this.time = 0
        this.aoa = 0
        this.bank = 0
        this.flaps = false
        this.gear = false
        this.local = false
        this.phase = 'Orbit'
        this.assist = false
        this.burn = false
        this.done = ''
        this.rollout = false
        this.brake = 0
        this.throttle = 0
        this.measure()
    }

    deorbit() {
        if (!this.done && this.phase === 'Orbit') {
            this.burn = true
            this.phase = 'Deorbit burn'
        }
    }

    measure() {
        const r = this.position.length()
        pUp.copy(this.position).divideScalar(r)
        this.altitude = r - RADIUS
        this.ground = Math.max(0, terrainHeight(pUp.x, pUp.y, pUp.z))
        this.speed = this.velocity.length()
        this.vertical = this.velocity.dot(pUp)
        const [along, across] = runwayCoordinates(pUp.x, pUp.y, pUp.z)
        this.along = along
        this.across = across
        tangent.set(-pUp.y, pUp.x, 0).normalize()
        axis.crossVectors(pUp, tangent)
        const track = Math.atan2(this.velocity.dot(axis), this.velocity.dot(tangent)) / RAD
        this.headingError = track
        this.runwayBearing = Math.atan2(-across,-along) / RAD
        this.runwayError = ((this.runwayBearing-track + 540) % 360)-180
        this.glideError = (Math.atan2(this.altitude-RUNWAY.elevation,Math.max(1,-along)) / RAD) - 4.35
        this.density = this.altitude > 145_000 ? 0 : 1.225 * Math.exp(-Math.max(this.altitude, 0) / SCALE_HEIGHT)
        this.mach = this.speed / Math.sqrt(1.4 * 287.05 * (288.15 - 71.5 * smooth(0, 22_000, this.altitude)))
    }

    apsides() {
        const r = this.position.length()
        const h2 = axis.crossVectors(this.position, this.velocity).lengthSq()
        const a = 1 / (2 / r - this.speed ** 2 / MU)
        const e = Math.sqrt(Math.max(0, 1 - h2 / (MU * a)))
        return a > 0 ? [a * (1 + e) - RADIUS, a * (1 - e) - RADIUS] : [Infinity, h2 / (MU * (1 + e)) - RADIUS]
    }

    step(dt = STEP, input = {}) {
        if (this.done) {
            if (!this.rollout) return
            pUp.copy(this.position).normalize()
            this.velocity.addScaledVector(pUp,-this.velocity.dot(pUp))
            const speed = Math.max(0,this.velocity.length()-2.55*dt)
            this.velocity.setLength(speed)
            this.position.addScaledVector(this.velocity,dt)
            pUp.copy(this.position).normalize()
            this.position.setLength(RADIUS+Math.max(0,terrainHeight(pUp.x,pUp.y,pUp.z))+2.2)
            this.measure()
            this.rollout = speed > 0
            return
        }
        this.time += dt
        const { position, velocity, forward, up } = this
        pUp.copy(position).normalize()
        tangent.copy(velocity).normalize()
        lift.copy(pUp).addScaledVector(tangent, -pUp.dot(tangent)).normalize()
        let throttle = this.assist ? 0 : (input.throttle ?? this.throttle)
        let brake = input.brake ?? 0
        const aerodynamic = this.altitude < 118_000
        if (this.burn) {
            forward.lerp(thrust.copy(tangent).negate(), Math.min(1, dt * 0.7))
            if (forward.lengthSq() < 0.05) forward.addScaledVector(pUp, 0.5)
            forward.normalize()
            throttle = forward.dot(tangent) < -0.985 ? 1 : 0
            if (this.apsides()[1] < -320_000 || this.fuel <= 0) {
                this.burn = false
                this.phase = 'Coast'
                throttle = 0
            }
        } else if (aerodynamic) {
            if (this.assist) {
                const command = guidance(this)
                this.aoa = mix(this.aoa, command.aoa, Math.min(1, dt * 1.8))
                this.bank = mix(this.bank, command.bank, Math.min(1, dt * 1.25))
                throttle = command.throttle
                brake = command.brake ?? 0
            } else {
                this.phase = this.speed > 1180 ? 'Entry' : this.altitude - this.ground > 3500 ? 'Descent' : 'Approach'
                this.aoa = clamp(this.aoa + (input.pitch ?? 0) * dt * 21, -35, 75)
                this.bank = clamp(this.bank + (input.roll ?? 0) * dt * 65, -165, 165)
            }
            lift.applyAxisAngle(tangent, -this.bank * RAD)
            forward.copy(tangent).multiplyScalar(Math.cos(this.aoa * RAD)).addScaledVector(lift, Math.sin(this.aoa * RAD)).normalize()
            up.copy(lift).addScaledVector(forward, -lift.dot(forward)).normalize()
        } else {
            if (this.phase === 'Coast' && this.assist) {
                forward.lerp(thrust.copy(tangent).multiplyScalar(0.78).addScaledVector(lift, 0.63).normalize(), dt * 0.7).normalize()
                up.copy(lift)
            } else {
                axis.crossVectors(forward, up).normalize()
                forward.applyAxisAngle(axis, (input.pitch ?? 0) * dt * 0.86)
                up.applyAxisAngle(axis, (input.pitch ?? 0) * dt * 0.86)
                up.applyAxisAngle(forward, -(input.roll ?? 0) * dt * 1.1)
            }
        }

        // Central gravity, aerodynamic forces and thrust all act in planet-centred coordinates.
        const orbital = !aerodynamic && throttle === 0
        acceleration.copy(pUp).multiplyScalar(-MU / position.lengthSq())
        const q = aerodynamic ? 0.5 * this.density * this.speed ** 2 * AREA / MASS : 0
        const mach = this.mach
        const stall = smooth(17, 34, Math.abs(this.aoa)) * (1 - smooth(0.82, 2, mach))
        const cl = mix((0.14 + this.aoa * 0.073 + (this.flaps ? 0.27 : 0)) / Math.sqrt(1 + mach * mach * 0.025) * mix(1, 0.35, smooth(1.5, 8, mach)),
            Math.sin(2 * this.aoa * RAD) * 0.48, stall)
        const cd = 0.034 + 0.085 * cl * cl + 1.44 * Math.sin(this.aoa * RAD) ** 2
            + 0.075 * Math.exp(-((mach - 1.08) ** 2) / 0.12) + (this.gear ? 0.083 : 0)
            + (this.flaps ? 0.093 : 0) + 0.46 * brake
        acceleration.addScaledVector(lift, q * cl).addScaledVector(tangent, -q * cd)
        if (this.fuel <= 0) throttle = 0
        this.throttle = throttle
        this.brake = brake
        acceleration.addScaledVector(forward, throttle * (aerodynamic && mach < 2 ? 12 : 20))
        this.fuel = Math.max(0, this.fuel - throttle * dt / (aerodynamic ? 660 : 94))
        if (orbital) {
            // Velocity Verlet avoids secular energy drift during time-accelerated coast.
            velocity.addScaledVector(acceleration, dt * 0.5)
            position.addScaledVector(velocity, dt)
            velocity.addScaledVector(position, -MU * dt * 0.5 / position.length() ** 3)
        } else {
            velocity.addScaledVector(acceleration, dt)
            position.addScaledVector(velocity, dt)
        }
        this.measure()
        this.heatFlux = 1.83e-4 * Math.sqrt(this.density / 1.05) * this.speed ** 3
        const exposed = 1 - smooth(19, 38, this.aoa)
        const stress = this.heatFlux * (0.63 + 3.15 * exposed)
        this.heat = mix(this.heat, stress, Math.min(1, dt / 9))
        this.blind = smooth(95_000, 255_000, this.heatFlux)
        if (this.heat > HEAT_LIMIT) this.done = 'Heat shield failure'
        if (!this.done && this.altitude <= this.ground + 2.2) {
            const pitch = Math.asin(clamp(forward.dot(pUp), -1, 1)) / RAD
            this.touchdown = { vertical: this.vertical, speed: this.speed, pitch, bank: this.bank, along: this.along, across: this.across }
            const onLand = this.ground > 0
            const contact = pUp.clone().addScaledVector(forward,12/RADIUS).normalize()
            const cross = axis.crossVectors(pUp,forward).normalize()
            const side = pUp.clone().addScaledVector(cross,12/RADIUS).normalize()
            const flat = Math.abs(terrainHeight(contact.x,contact.y,contact.z)-this.ground) < 1.4
                && Math.abs(terrainHeight(side.x,side.y,side.z)-this.ground) < 1.4
            const soft = this.gear && onLand && flat && this.vertical > -4.5 && this.speed < 121
                && pitch > -3 && pitch < 18 && Math.abs(this.bank) < 13
            this.done = soft ? 'Soft landing' : this.gear && onLand && this.vertical > -9 && this.speed < 150
                && pitch > -8 && pitch < 24 && Math.abs(this.bank) < 24 ? 'Hard landing' : 'Crash'
            this.rollout = this.done !== 'Crash'
            this.throttle = 0
            position.setLength(RADIUS + this.ground + 2.2)
            this.measure()
        }
    }
}

export function updateRepresentation(flight, staged) {
    if (!flight.local && staged && flight.blind >= BLIND_THRESHOLD && flight.altitude < 91_000) {
        flight.local = true
        return true
    }
    return false
}
