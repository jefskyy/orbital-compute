import type { RadiationSurface, SurfaceRates, ThermalGraph, Vec2 } from './contracts.ts'
import { finite, fraction, materialLaw, positive } from './material.ts'

export const sigma = 5.670374419e-8
const spaceK = 3
const solarWPerM2 = 1361

export interface ThermalForcing {
  readonly generatedWByNode: Readonly<Record<string, number>>
  readonly illumination: number
  readonly sunDirection: Vec2 // in the same frame as all supplied face normals
  readonly visibleByFace: Readonly<Record<string, number>>
}

function unitVector([x, y]: Vec2) {
  if (!(Math.abs(Math.hypot(x, y) - 1) <= 1e-10)) throw new RangeError('Expected unit direction')
}

function requireUnique(ids: readonly string[]) {
  if (new Set(ids).size !== ids.length) throw new RangeError('Duplicate graph ID')
}

export function compileGraph(graph: ThermalGraph) {
  const ids = graph.nodes.map(node => node.id)
  requireUnique(ids)
  requireUnique(graph.connections.map(edge => edge.routeId))
  requireUnique(graph.surfaces.map(face => face.id))
  const index = new Map(ids.map((id, i) => [id, i]))
  function nodeIndex(id: string) {
    const i = index.get(id)
    if (i === undefined) throw new RangeError('Unknown thermal node ' + id)
    return i
  }
  const laws = graph.nodes.map(node => materialLaw(node.material))
  const sumG = ids.map(() => 0)
  const edges = graph.connections.map(edge => {
    const from = nodeIndex(edge.fromNodeId)
    const to = nodeIndex(edge.toNodeId)
    const g = finite(edge.conductanceWPerK, 'conductance')
    if (from === to || g < 0) throw new RangeError('Invalid conductive connection')
    sumG[from] = sumG[from]! + g
    sumG[to] = sumG[to]! + g
    return { from, to, g, id: edge.routeId }
  })
  const emission = ids.map(() => 0)
  const faces = graph.surfaces.map(face => {
    const node = nodeIndex(face.nodeId)
    positive(face.areaM2, 'face area')
    unitVector(face.outwardUnitNormal)
    fraction(face.solarAbsorptivity, 'solar absorptivity')
    const coefficient = sigma * face.areaM2 * fraction(face.irEmissivity, 'IR emissivity')
    emission[node] = emission[node]! + coefficient
    return { node, face, coefficient }
  })
  return { ids, laws, edges, faces, sumG, emission }
}
export type CompiledGraph = ReturnType<typeof compileGraph>

function readField(field: Readonly<Record<string, number>>, id: string) {
  if (!Object.hasOwn(field, id)) throw new RangeError('Missing prescribed value for ' + id)
  return finite(field[id]!, id)
}

function incidentW(face: RadiationSurface, forcing: ThermalForcing) {
  const [nx, ny] = face.outwardUnitNormal
  const [sx, sy] = forcing.sunDirection
  const projection = Math.max(0, nx * sx + ny * sy)
  return solarWPerM2 * forcing.illumination * face.areaM2 * projection *
    fraction(readField(forcing.visibleByFace, face.id), 'visible fraction')
}

export function prescribe(graph: CompiledGraph, forcing: ThermalForcing) {
  fraction(forcing.illumination, 'illumination')
  unitVector(forcing.sunDirection)
  const generated = graph.ids.map(id => {
    const power = readField(forcing.generatedWByNode, id)
    if (power < 0) throw new RangeError('Generated heat must be nonnegative')
    return power
  })
  if (Object.keys(forcing.generatedWByNode).length !== graph.ids.length ||
      Object.keys(forcing.visibleByFace).length !== graph.faces.length) {
    throw new RangeError('Forcing keys must match the compiled nodes and faces')
  }
  return { generated, incident: graph.faces.map(({ face }) => incidentW(face, forcing)) }
}

export function graphRates(graph: CompiledGraph, energy: readonly number[], load: ReturnType<typeof prescribe>) {
  const temperatures = graph.laws.map((law, i) => positive(law.temperatureK(energy[i]!), 'temperature K'))
  const rates = graph.ids.map((_, i) => ({
    generatedW: load.generated[i]!, absorbedW: 0, emittedW: 0, backgroundW: 0, conductionInW: 0,
  }))
  const conductiveWByRoute = Object.fromEntries(graph.edges.map(({ from, to, g, id }) => {
    const watts = finite(g * (temperatures[from]! - temperatures[to]!), 'conductive watts')
    rates[from]!.conductionInW -= watts
    rates[to]!.conductionInW += watts
    return [id, watts] as const
  }))
  const surfaceRatesById = Object.fromEntries(graph.faces.map(({ node, face, coefficient }, i) => {
    const incident = load.incident[i]!
    const absorbed = incident * face.solarAbsorptivity
    const emitted = coefficient * temperatures[node]! ** 4
    const background = coefficient * spaceK ** 4
    rates[node]!.absorbedW += absorbed
    rates[node]!.emittedW += emitted
    rates[node]!.backgroundW += background
    const optical: SurfaceRates = { incidentW: incident, absorbedW: absorbed, reflectedW: incident - absorbed,
      emittedW: emitted, backgroundW: background, netIRW: emitted - background }
    return [face.id, optical] as const
  }))
  const watts = rates.map(r => finite(r.generatedW + r.absorbedW + r.conductionInW + r.backgroundW - r.emittedW, 'net W'))
  return { temperatures, rates, watts, conductiveWByRoute, surfaceRatesById }
}
