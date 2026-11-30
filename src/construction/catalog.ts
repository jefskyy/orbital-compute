import seeds from '../../data/catalog.json' with { type: 'json' }
import type { Cell, ComponentDefinition } from './contracts.ts'
import type { RadiationSurface, ThermalMaterial } from '../physics/contracts.ts'

export const pitchM = 0.25
export const links = new Map(seeds.links.map(link => [link.id, link]))
export const coatings = new Map(seeds.coatings.map(coating => [coating.id, coating]))
const mount = seeds.otherParts.find(p => p.id === 'articulation')!
export const articulation = { id: mount.id, massKg: mount.massKg!, priceCredits: mount.priceCredits! }
export const sides = ['north', 'east', 'south', 'west'] as const
export type Side = typeof sides[number]
export const offsets: Record<Side, Cell> = {north:[0,-1],east:[1,0],south:[0,1],west:[-1,0]}

function part(catalogId: string, kind: ComponentDefinition['kind'], size: number[], massKg: number,
  priceCredits: number, material?: ThermalMaterial, areaM2 = 0, alpha = 0.1, epsilon = 0.05): ComponentDefinition {
  const [w,h] = [size[0]!,size[1]!]
  const footprint: Cell[] = []
  const structuralPorts: ComponentDefinition['structuralPorts'][number][] = []
  for (let y=0; y<h; y++) for (let x=0; x<w; x++) {
    footprint.push([x,y])
    for (const side of sides) {
      const [dx,dy] = offsets[side]
      if (x+dx<0 || x+dx>=w || y+dy<0 || y+dy>=h) {
        structuralPorts.push({id:`s-${x}-${y}-${side}`,cell:[x,y],side})
      }
    }
  }
  const thermalPorts = material ? sides.map(side => ({
    ...structuralPorts.find(p => p.side === side)!, id:side, nodeId:'body', connectorType:'thermal',
  })) : []
  const surfaces: RadiationSurface[] = []
  if (areaM2) for (const side of ['west','east'] as const) {
    const x = side === 'west' ? 0 : w*pitchM
    surfaces.push({id:side,nodeId:'body',segmentM:[[x,0],[x,h*pitchM]],outwardUnitNormal:offsets[side],
      depthM:areaM2/(2*h*pitchM), areaM2:areaM2/2,solarAbsorptivity:alpha,irEmissivity:epsilon})
  }
  return {catalogId,kind,footprint,structuralPorts,thermalPorts,nodes:material ? [{id:'body',material}] : [],
    surfaces,massKg,priceCredits}
}
const definitions: ComponentDefinition[] = []
for (const p of seeds.cpus) definitions.push({
  ...part(p.id,'cpu',p.footprintCells,p.massKg,p.priceCredits,{kind:'sensible',capacityJPerK:p.capacityJPerK}),
  cpu:{ratedW:p.ratedW,joulesPerToken:p.joulesPerToken},
})
for (const p of seeds.radiators) definitions.push(part(p.id,'radiator',p.footprintCells,p.massKg,p.priceCredits,
  {kind:'sensible',capacityJPerK:p.capacityJPerK},p.totalAreaM2))
for (const p of seeds.otherParts) {
  if (p.id === articulation.id) continue
  const mass = p.massKg ?? p.kgPerCell ?? p.activeMassKg!
  const price = p.priceCredits ?? p.creditsPerCell!
  const size = p.footprintCells ?? [1,1]
  if (p.id === 'frame' || p.id === 'core') definitions.push(part(p.id,p.id,size,mass,price))
  else if (p.id === 'pcm') definitions.push(part(p.id,'storage',size,mass,price,{
    kind:'pcm',massKg:mass,solidCpJPerKgK:p.solidCpJPerKgK!,liquidCpJPerKgK:p.liquidCpJPerKgK!,
    latentJPerKg:p.latentJPerKg!,meltK:p.meltK!,
  }))
  else definitions.push(part(p.id,p.id === 'shield' ? 'shield' : 'storage',size,mass,price,
    {kind:'sensible',capacityJPerK:p.capacityJPerK ?? mass*p.cpJPerKgK!},p.totalAreaM2,p.solarAbsorptivity,p.irEmissivity))
}
export const catalog: ReadonlyMap<string,ComponentDefinition> = new Map(definitions.map(p => [p.catalogId,p]))
