import {articulation,catalog,coatings} from './catalog.ts'
import type {ComponentDefinition,CraftDesign} from './contracts.ts'
import type {RadiationSurface,ThermalGraph,ThermalNode} from '../physics/contracts.ts'
import {disconnected,inside,key,pose} from './geometry.ts'
import type {Placed} from './geometry.ts'
import {globalId,validateRoutes} from './routes.ts'

export function inspectDesign(design: CraftDesign, massCapKg = Infinity,
  definitions: ReadonlyMap<string,ComponentDefinition> = catalog) {
  if (!(massCapKg>=0)) throw new Error('Invalid mass cap')
  const parts = new Map<string,Placed>(), occupied = new Map<string,Placed>()
  const nodes: ThermalNode[] = [], surfaces: RadiationSurface[] = []
  const cpu = new Set<string>(), emitting = new Set<string>()
  let massKg = 0, hardwareCredits = 0
  for (const instance of design.components) {
    const def = definitions.get(instance.catalogId)
    if (!def) throw new Error('Unknown component '+instance.catalogId)
    if (parts.has(instance.instanceId)) throw new Error('Duplicate instance ID '+instance.instanceId)
    const p = pose(instance,def)
    parts.set(instance.instanceId,p)
    for (const c of p.cells) {
      if (!inside(c)) throw new Error('Footprint is outside the grid at '+key(c))
      if (occupied.has(key(c))) throw new Error('Footprint collision at '+key(c))
      occupied.set(key(c),p)
    }
    massKg += def.massKg
    hardwareCredits += def.priceCredits
    if (instance.mountCatalogId!==undefined) {
      if (def.kind!=='radiator' || instance.mountCatalogId!==articulation.id) throw new Error('Unsupported mount')
      massKg += articulation.massKg
      hardwareCredits += articulation.priceCredits
    }
    for (const face of Object.keys(instance.coatingByFace)) {
      if (def.kind!=='radiator' || !def.surfaces.some(s => s.id===face)) throw new Error('Invalid coating target '+face)
    }
    for (const n of def.nodes) {
      const id = globalId(instance.instanceId,n.id)
      nodes.push({...n,id,componentId:instance.instanceId})
      if (def.kind==='cpu') cpu.add(id)
    }
    for (const f of def.surfaces) {
      const id = globalId(instance.instanceId,f.id), nodeId = globalId(instance.instanceId,f.nodeId)
      const coatingId = instance.coatingByFace[f.id]
      const coating = coatingId===undefined ? undefined : coatings.get(coatingId)
      if (coatingId!==undefined && !coating) throw new Error('Unknown coating '+coatingId)
      hardwareCredits += Math.round((coating?.creditsPerM2 ?? 0)*f.areaM2)
      surfaces.push({...f,id,nodeId,segmentM:[p.pointM(f.segmentM[0]),p.pointM(f.segmentM[1])],
        outwardUnitNormal:p.normal(f.outwardUnitNormal),solarAbsorptivity:coating?.solarAbsorptivity ?? f.solarAbsorptivity,
        irEmissivity:coating?.irEmissivity ?? f.irEmissivity})
      emitting.add(nodeId)
    }
  }
  if (occupied.size>200) throw new Error('Limit of 200 occupied component cells exceeded')
  if (nodes.length>60) throw new Error('Limit of 60 thermal nodes exceeded')
  if (design.routes.length>120) throw new Error('Limit of 120 links exceeded')
  const connections = validateRoutes(design.routes,parts,occupied).map(({edge,quote}) => {
    massKg += quote.massKg
    hardwareCredits += quote.credits
    return edge
  })
  const adjacency = new Map(nodes.map(n => [n.id,new Set<string>()]))
  for (const e of connections) {
    adjacency.get(e.fromNodeId)!.add(e.toNodeId)
    adjacency.get(e.toNodeId)!.add(e.fromNodeId)
  }
  const warnings: string[] = []
  const seen = new Set<string>()
  for (const n of nodes) {
    if (seen.has(n.id)) continue
    const group = new Set([n.id])
    for (const id of group) {
      seen.add(id)
      for (const neighbor of adjacency.get(id)!) group.add(neighbor)
    }
    const members = [...group]
    if (!members.some(id => cpu.has(id))) warnings.push(n.componentId+': thermal network has no path to a CPU')
    else if (!members.some(id => emitting.has(id))) warnings.push(n.componentId+': CPU network has no path to an emitting face')
  }
  const errors = disconnected([...parts.values()],occupied)
  if (massKg > massCapKg + 1e-9) errors.push('Installed mass exceeds the mission cap')
  const graph: ThermalGraph = {nodes,surfaces,connections}
  return {graph,errors,warnings,massKg,hardwareCredits,parts,occupied}
}

// Launch callers must use this gate; inspection also serves incomplete editor designs.
export function compileDesign(design: CraftDesign, massCapKg = Infinity,
  definitions: ReadonlyMap<string,ComponentDefinition> = catalog) {
  const report = inspectDesign(design,massCapKg,definitions)
  if (report.errors.length) throw new Error(report.errors.join('; '))
  return report.graph
}
