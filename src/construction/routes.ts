import {links, offsets, pitchM} from './catalog.ts'
import type {PortRef,ThermalRoute} from './contracts.ts'
import {add,adjacent,inside,key} from './geometry.ts'
import type {Placed} from './geometry.ts'

export function quoteLink(linkId: string, segments: number) {
  const link = links.get(linkId)
  if (!link) throw new Error('Unknown link material '+linkId)
  if (!Number.isInteger(segments) || segments<1 || segments>12) throw new Error('A route needs 1–12 segments')
  const lengthM = segments*pitchM
  return {lengthM, massKg:segments*link.kgPerSegment, credits:segments*link.creditsPerSegment,
    conductanceWPerK:link.referenceWPerK*link.referenceLengthM/lengthM}
}
export const globalId = (instance: string, local: string) => JSON.stringify([instance,local])
export function validateRoutes(routes: readonly ThermalRoute[], parts: Map<string,Placed>, occupied: Map<string,Placed>) {
  const usedPorts = new Set<string>(), lanes = new Set<string>(), ids = new Set<string>()
  function endpoint(ref: PortRef) {
    const port = parts.get(ref.instanceId)?.thermal.find(p => p.id===ref.portId)
    if (!port) throw new Error('Unknown thermal port '+ref.instanceId+' / '+ref.portId)
    const id = globalId(ref.instanceId,ref.portId)
    if (usedPorts.has(id)) throw new Error('Thermal port already used: '+id)
    usedPorts.add(id)
    return port
  }
  return routes.map(route => {
    if (ids.has(route.id)) throw new Error('Duplicate route ID '+route.id)
    ids.add(route.id)
    const path = route.path
    const quote = quoteLink(route.linkCatalogId,path.length-1)
    const a = endpoint(route.from), b = endpoint(route.to)
    if (a.connectorType!==b.connectorType) throw new Error('Incompatible thermal port types')
    const fromNodeId = globalId(route.from.instanceId,a.nodeId), toNodeId = globalId(route.to.instanceId,b.nodeId)
    if (fromNodeId===toNodeId) throw new Error('Route must connect distinct thermal nodes')
    if (key(path[0]!)!==key(a.cell) || key(path.at(-1)!)!==key(b.cell) ||
        key(path[1]!)!==key(add(a.cell,offsets[a.side])) || key(path.at(-2)!)!==key(add(b.cell,offsets[b.side]))) {
      throw new Error('Route must enter and leave its selected port faces')
    }
    const visited = new Set<string>()
    for (const [i,cell] of path.entries()) {
      if (!inside(cell) || (i>0 && !adjacent(path[i-1]!,cell))) throw new Error('Routes must follow orthogonal in-bounds cells')
      const at = key(cell)
      if (visited.has(at)) throw new Error('Route loops or branches at '+at)
      visited.add(at)
      if (i===0 || i===path.length-1) continue
      if (occupied.has(at)) throw new Error('Route crosses hardware at '+at)
      if (lanes.has(at)) throw new Error('Route crosses another route at '+at)
      lanes.add(at)
    }
    return {quote,edge:{routeId:route.id,fromNodeId,toNodeId,conductanceWPerK:quote.conductanceWPerK}}
  })
}
