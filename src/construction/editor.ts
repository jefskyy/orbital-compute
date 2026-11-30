import {catalog} from './catalog.ts'
import {inspectDesign} from './assembly.ts'
import type {Cell,ComponentInstance,CraftDesign,ThermalRoute} from './contracts.ts'
import {quoteLink} from './routes.ts'

export interface AssemblyStock {
  readonly design: CraftDesign
  readonly credits: number
  readonly storedParts: readonly ComponentInstance[]
  readonly spareSegments: Readonly<Record<string,number>>
}
export type Edit =
  | {kind:'place'; part:ComponentInstance}
  | {kind:'store'; id:string}
  | {kind:'route'; route:ThermalRoute}
  | {kind:'unroute'; id:string}

export function reserveLink(stock: AssemblyStock, linkId: string, count: number) {
  const quote = quoteLink(linkId,count)
  const fromStock = Math.min(stock.spareSegments[linkId] ?? 0,count)
  const reservedCredits = quote.credits*(count-fromStock)/count
  if (reservedCredits > stock.credits) throw new Error('Insufficient credits for this route')
  return {...quote,fromStock,reservedCredits,availableCredits:stock.credits-reservedCredits}
}

export function applyEdit(stock: AssemblyStock, edit: Edit): AssemblyStock {
  let {credits} = stock
  let components = [...stock.design.components], routes = [...stock.design.routes]
  let storedParts = [...stock.storedParts]
  const spareSegments = {...stock.spareSegments}
  switch (edit.kind) {
    case 'place': {
      const part = edit.part
      const installed = components.find(p => p.instanceId===part.instanceId)
      const owned = installed ?? storedParts.find(p => p.instanceId===part.instanceId)
      if (owned && owned.catalogId!==part.catalogId) throw new Error('Instance catalog ID is immutable')
      // Relocation preserves installed hardware and treatments.
      const placed = owned ? {...owned,origin:part.origin,rotationDeg:part.rotationDeg} : part
      if (!owned) {
        if (part.catalogId==='core') throw new Error('The permanent core is already supplied')
        const quote = inspectDesign({components:[part],routes:[]})
        credits -= quote.hardwareCredits
        if (credits<0) throw new Error('Insufficient credits for this part')
      }
      components = installed ? components.map(p => p===installed ? placed : p) : [...components,placed]
      storedParts = storedParts.filter(p => p.instanceId!==part.instanceId)
      break
    }
    case 'store': {
      const part = components.find(p => p.instanceId===edit.id)
      if (!part || catalog.get(part.catalogId)?.kind==='core') throw new Error('Choose an installed removable part')
      if (routes.some(r => r.from.instanceId===edit.id || r.to.instanceId===edit.id)) throw new Error('Remove attached routes first')
      components = components.filter(p => p!==part)
      storedParts.push(part)
      break
    }
    case 'route': {
      const r = edit.route
      const quote = reserveLink(stock,r.linkCatalogId,r.path.length-1)
      credits = quote.availableCredits
      spareSegments[r.linkCatalogId] = (spareSegments[r.linkCatalogId] ?? 0)-quote.fromStock
      routes.push(r)
      break
    }
    case 'unroute': {
      const route = routes.find(r => r.id===edit.id)
      if (!route) throw new Error('Unknown route')
      routes = routes.filter(r => r!==route)
      spareSegments[route.linkCatalogId] = (spareSegments[route.linkCatalogId] ?? 0)+route.path.length-1
      break
    }
  }
  const design = {components,routes}
  inspectDesign(design)
  return {design,credits,storedParts,spareSegments}
}

export class AssemblyEditor {
  private past: AssemblyStock[] = []
  private future: AssemblyStock[] = []
  current: AssemblyStock
  constructor(initial: AssemblyStock) { this.current = initial }
  commit(edit: Edit) {
    const next = applyEdit(this.current,edit)
    this.past.push(this.current)
    this.current = next
    this.future = []
  }
  undo() {
    const prior = this.past.pop()
    if (prior) { this.future.push(this.current); this.current = prior }
  }
  redo() {
    const next = this.future.pop()
    if (next) { this.past.push(this.current); this.current = next }
  }
}

export function placedPart(instanceId: string,catalogId: string,origin: Cell,
  rotationDeg: ComponentInstance['rotationDeg'] = 0): ComponentInstance {
  return {instanceId,catalogId,origin,rotationDeg,coatingByFace:{}}
}
