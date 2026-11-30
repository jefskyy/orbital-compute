import assert from 'node:assert/strict'

export const sensible = capacityJPerK => ({ kind: 'sensible', capacityJPerK })
export const node = (id, capacity = 100) => ({ id, componentId: id, material: sensible(capacity) })
export const edge = (routeId, fromNodeId, toNodeId, conductanceWPerK) =>
  ({ routeId, fromNodeId, toNodeId, conductanceWPerK })
export const face = (id, nodeId, overrides = {}) => ({
  id, nodeId, areaM2: 0.5, segmentM: [[0, 0], [0, 1]], depthM: 0.5,
  outwardUnitNormal: [1, 0], solarAbsorptivity: 0.2, irEmissivity: 0.9, ...overrides,
})
export const forcing = (generatedWByNode, visibleByFace = {}, illumination = 0, sunDirection = [1, 0]) =>
  ({ generatedWByNode, visibleByFace, illumination, sunDirection })
export const state = energyJByNode => ({ elapsedS: 0, energyJByNode })
export function close(actual, expected, tolerance) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `expected ${expected} ± ${tolerance}, got ${actual}`)
}
