import * as THREE from 'three'

export function makeCraft() {
    const craft = new THREE.Group()
    const materials = {
        enamel: new THREE.MeshStandardMaterial({ color: 0xe5e1d6, roughness: 0.43, metalness: 0.16 }),
        shield: new THREE.MeshStandardMaterial({ color: 0x29252c, roughness: 0.82, metalness: 0.16 }),
        trim: new THREE.MeshStandardMaterial({ color: 0xbb583b, roughness: 0.51, metalness: 0.36 }),
        metal: new THREE.MeshStandardMaterial({ color: 0x687786, roughness: 0.48, metalness: 0.72 }),
        black: new THREE.MeshStandardMaterial({ color: 0x111b22, roughness: 0.89 }),
        glass: new THREE.MeshPhysicalMaterial({ color: 0x142b40, roughness: 0.16, metalness: 0.52, clearcoat: 0.8 }),
    }
    function mesh(geometry, material, parent = craft) {
        const object = new THREE.Mesh(geometry, material)
        parent.add(object)
        return object
    }
    function loft(sections, rings, material, shield = material, parent = craft) {
        const geo = new THREE.BufferGeometry()
        const positions = []
        for (const [z, width, height, y, x = 0] of sections) {
            for (let i = 0; i < rings; i++) {
                const angle = 2 * Math.PI * i / rings
                positions.push(x + width * Math.cos(angle), y + height * Math.sin(angle), z)
            }
        }
        const indices = []
        for (let j = 0; j < sections.length - 1; j++) {
            for (let i = 0; i < rings; i++) {
                const a = j * rings + i, b = j * rings + (i + 1) % rings
                geo.addGroup(indices.length, 6, i < rings / 2 ? 0 : 1)
                indices.push(a, b, a + rings, b, b + rings, a + rings)
            }
        }
        geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
        geo.setIndex(indices)
        geo.computeVertexNormals()
        // Consolidate material groups so each surface takes at most two draw calls.
        const start = [], end = []
        for (const group of geo.groups) {
            const destination = group.materialIndex === 0 ? start : end
            destination.push(...indices.slice(group.start, group.start + 6))
        }
        geo.clearGroups()
        geo.setIndex(start.concat(end))
        geo.addGroup(0, start.length, 0)
        geo.addGroup(start.length, end.length, 1)
        return mesh(geo, [material, shield], parent)
    }
    function prism(outline, thickness, material, dark = material, parent = craft) {
        const values = outline.concat(outline.map(([x,y,z]) => [x,y-thickness,z]))
        const geo = new THREE.BufferGeometry()
        geo.setAttribute('position', new THREE.Float32BufferAttribute(values.flat(), 3))
        const n = outline.length, indices = []
        for (let i = 1; i < n - 1; i++) indices.push(0,i,i+1)
        geo.addGroup(0, indices.length, 0)
        const start = indices.length
        for (let i = 1; i < n - 1; i++) indices.push(n,n+i+1,n+i)
        for (let i = 0; i < n; i++) {
            const j = (i+1)%n
            indices.push(i,n+i,j,j,n+i,n+j)
        }
        geo.addGroup(start, indices.length-start, 1)
        geo.setIndex(indices)
        geo.computeVertexNormals()
        return mesh(geo, [material,dark], parent)
    }
    function box(size, at, material, parent = craft) {
        const object = mesh(new THREE.BoxGeometry(...size), material, parent)
        object.position.set(...at)
        return object
    }
    function cylinder(radius, width, at, material, parent = craft) {
        const object = mesh(new THREE.CylinderGeometry(radius, radius, width, 20), material, parent)
        object.position.set(...at)
        return object
    }
    function strut(a, b, radius, material, parent = craft) {
        const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b)
        const object = cylinder(radius, start.distanceTo(end), start.clone().lerp(end, 0.5).toArray(), material, parent)
        object.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0), end.sub(start).normalize())
        return object
    }

    // The broad ceramic belly and narrow cockpit blend into a lifting-body chines.
    loft([[-9.9,1.40,0.75,0],[-9.3,2.3,1.25,0.07],[-6.4,2.75,1.42,0.15],
        [-2.5,2.95,1.27,0.12],[2.0,2.65,1.04,0.05],[5.4,1.93,0.78,-0.11],
        [7.8,1.23,0.56,-0.24],[9.6,0.55,0.32,-0.29],[10.25,0.05,0.06,-0.28]],32,materials.enamel,materials.shield)
    loft([[1.40,1.14,0.20,0.98],[2.6,1.22,0.66,0.96],[3.45,1.07,0.79,0.87],
        [4.6,0.86,0.55,0.72],[5.5,0.62,0.23,0.58],[6.0,0.33,0.04,0.51]],24,materials.glass,materials.enamel)
    strut([0,1.48,5.0],[0,1.68,3.3],0.045,materials.enamel)
    const marking = document.createElement('canvas')
    marking.width = 256
    marking.height = 96
    const paint = marking.getContext('2d')
    paint.strokeStyle = '#b54f38'
    paint.lineWidth = 5
    paint.strokeRect(10,14,235,65)
    paint.fillStyle = '#233645'
    paint.font = 'bold 47px monospace'
    paint.textAlign = 'center'
    paint.fillText('ASTER',128,62)
    const decal = new THREE.CanvasTexture(marking)
    decal.anisotropy = 4
    decal.encoding = THREE.sRGBEncoding
    const markingMaterial = new THREE.MeshBasicMaterial({ map: decal, transparent: true, depthWrite: false })
    const flaps = [], gear = [], engines = []
    for (const sign of [-1,1]) {
        const wing = [[1.7,-0.25,5.8],[5.7,-0.10,0.4],[10.95,0.11,-5.2],[11.2,0.10,-6.95],
            [7.0,-0.13,-7.0],[2.1,-0.38,-8.7]].map(([x,y,z]) => [sign*x,y,z])
        if (sign < 0) wing.reverse()
        prism(wing,0.30,materials.enamel,materials.shield)
        if (sign > 0) {
            const nameplate = mesh(new THREE.PlaneGeometry(2.75,1.02),markingMaterial)
            nameplate.rotation.x = -Math.PI/2 - 0.028
            nameplate.position.set(6.72,0.076,-4.38)
        }
        const stripe = [[3.65,-0.20,2.9],[5.28,-0.105,0.8],[10.82,0.13,-5.17],[10.12,0.125,-5.26]]
            .map(([x,y,z]) => [sign*x,y+0.056,z])
        if (sign < 0) stripe.reverse()
        prism(stripe,0.025,materials.trim)
        const hinge = new THREE.Group()
        hinge.position.set(sign*6.8,-0.04,-6.55)
        craft.add(hinge)
        const elevon = [[-2.85,-0.08,0.23],[3.53,0.15,0.27],[3.08,0.14,-0.85],[-2.52,-0.10,-1.03]]
            .map(([x,y,z]) => [sign*x,y,z])
        if (sign < 0) elevon.reverse()
        prism(elevon,0.18,materials.metal,materials.shield,hinge)
        flaps.push(hinge)
        const tail = [[3.0,0.17,-3.9],[4.7,3.0,-7.05],[4.95,3.15,-8.36],[3.2,0.20,-9.15]]
            .map(([x,y,z]) => [sign*x,y,z])
        if (sign < 0) tail.reverse()
        prism(tail,0.18,materials.enamel,materials.shield)
        strut([sign*4.7,3.0,-7.05],[sign*4.95,3.15,-8.36],0.105,materials.trim)
        loft([[-10.0,0.66,0.66,0.1,sign*1.55],[-9.6,0.69,0.69,0.1,sign*1.55],
            [-8.7,0.48,0.48,0.1,sign*1.55],[-7.6,0.57,0.57,0.10,sign*1.55]],20,materials.metal)
        const nozzle = cylinder(0.51,0.1,[sign*1.55,0.10,-10.01],materials.black)
        nozzle.rotation.x = Math.PI / 2
        const heat = new THREE.MeshBasicMaterial({ color: 0xffa247 })
        const flame = mesh(new THREE.ConeGeometry(0.42,3.2,18),heat)
        flame.position.set(sign*1.55,0.1,-11.52)
        flame.rotation.x = -Math.PI/2
        engines.push(flame)
        box([0.15,0.11,0.31],[sign*10.83,0.17,-6.77],new THREE.MeshBasicMaterial({ color: sign < 0 ? 0xff503b : 0x70ffc8 }))

        const truck = new THREE.Group()
        truck.position.set(2.37 * sign,-0.78,-3.45)
        craft.add(truck)
        strut([0,0,0],[0.17*sign,-0.99,-0.21],0.12,materials.metal,truck)
        for (const offset of [-0.19,0.19]) {
            const tire = cylinder(0.42,0.19,[sign*0.17+offset,-1.05,-0.22],materials.black,truck)
            tire.rotation.z = Math.PI/2
            const hub = cylinder(0.20,0.21,[sign*0.17+offset,-1.05,-0.22],materials.metal,truck)
            hub.rotation.z = Math.PI/2
        }
        gear.push(truck)
    }
    const nose = new THREE.Group()
    nose.position.set(0,-0.61,6.1)
    craft.add(nose)
    strut([0,0,0],[0,-1.13,0.19],0.095,materials.metal,nose)
    const tire = cylinder(0.34,0.23,[0,-1.16,0.22],materials.black,nose)
    tire.rotation.z = Math.PI/2
    gear.push(nose)
    return {
        object: craft,
        update(flight) {
            for (const leg of gear) leg.visible = flight.gear
            for (const [i, flap] of flaps.entries()) flap.rotation.x = (flight.flaps ? -0.32 : 0) + flight.aoa * 0.003 + (i ? 1 : -1)*flight.bank*0.002
            for (const flame of engines) {
                flame.visible = flight.throttle > 0.03 && !flight.done
                flame.scale.y = 0.25 + flight.throttle * 0.93
            }
        },
    }
}
