import type {Cell, ComponentDefinition, ComponentInstance} from './contracts.ts'
import {offsets, pitchM, sides} from './catalog.ts'

export const columns = 18
export const rows = 14
export const key = ([x,y]: Cell) => x+','+y
export const inside = ([x,y]: Cell) => Number.isInteger(x) && Number.isInteger(y) && x>=0 && y>=0 && x<columns && y<rows
export const adjacent = (a: Cell, b: Cell) => Math.abs(a[0]-b[0])+Math.abs(a[1]-b[1]) === 1
export const add = (a: Cell, b: Cell): Cell => [a[0]+b[0],a[1]+b[1]]
export const opposite = (side: typeof sides[number]) => sides[(sides.indexOf(side)+2)%4]!

export function pose(instance: ComponentInstance, def: ComponentDefinition) {
  const turns = instance.rotationDeg/90
  if (![0,1,2,3].includes(turns)) throw new Error('Rotation must be a quarter turn')
  const width = 1+Math.max(...def.footprint.map(c => c[0]))
  const height = 1+Math.max(...def.footprint.map(c => c[1]))
  function transform([x,y]: Cell, scale: number, inset: number): Cell {
    const w = width*scale-inset, h = height*scale-inset
    const rotated: Cell = turns===1 ? [h-y,x] : turns===2 ? [w-x,h-y] : turns===3 ? [y,w-x] : [x,y]
    return [instance.origin[0]*scale+rotated[0],instance.origin[1]*scale+rotated[1]]
  }
  const cell = (point: Cell) => transform(point,1,1)
  function port<T extends ComponentDefinition['structuralPorts'][number]>(p: T) {
    return {...p,cell:cell(p.cell),side:sides[(sides.indexOf(p.side)+turns)%4]!}
  }
  return {instance,def,cells:def.footprint.map(cell),structural:def.structuralPorts.map(port),
    thermal:def.thermalPorts.map(port), pointM:(p: Cell) => transform(p,pitchM,0),
    normal:([x,y]:Cell):Cell => turns===1 ? [-y,x] : turns===2 ? [-x,-y] : turns===3 ? [y,-x] : [x,y]}
}
export type Placed = ReturnType<typeof pose>

export function disconnected(parts: Placed[], occupied: Map<string,Placed>) {
  const cores = parts.filter(p => p.def.kind==='core')
  if (cores.length!==1) return ['Exactly one permanent core is required']
  const seen = new Set([cores[0]!])
  for (const p of seen) for (const port of p.structural) {
    const neighborCell = add(port.cell,offsets[port.side])
    const other = occupied.get(key(neighborCell))
    if (other && !seen.has(other) && other.structural.some(candidate =>
      key(candidate.cell)===key(neighborCell) && candidate.side===opposite(port.side))) seen.add(other)
  }
  return parts.filter(p => !seen.has(p)).map(p => p.instance.instanceId+' is structurally disconnected from the core')
}
