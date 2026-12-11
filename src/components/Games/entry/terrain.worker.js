import { makeTile } from './terrain.mjs'

self.onmessage = ({ data: { tile, segments } }) => {
    const geometry = makeTile(tile, segments)
    self.postMessage({ tile, geometry }, [
        geometry.vertices.buffer, geometry.normals.buffer, geometry.climate.buffer, geometry.indices.buffer,
    ])
}
