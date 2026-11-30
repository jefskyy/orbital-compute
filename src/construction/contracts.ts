import type { RadiationSurface, ThermalNode } from '../physics/contracts'

export type Cell = readonly [number, number]
type PortSide = 'north' | 'east' | 'south' | 'west'
interface Port {
  readonly id: string
  readonly cell: Cell // local to unrotated part
  readonly side: PortSide
}
export interface ComponentDefinition {
  readonly catalogId: string
  readonly kind: 'core' | 'frame' | 'cpu' | 'radiator' | 'storage' | 'shield'
  readonly footprint: readonly Cell[]
  readonly massKg: number
  readonly priceCredits: number
  readonly structuralPorts: readonly Port[]
  readonly thermalPorts: readonly (Port & { readonly nodeId: string; readonly connectorType: string })[]
  readonly nodes: readonly Omit<ThermalNode, 'componentId'>[] // IDs local to definition
  readonly surfaces: readonly RadiationSurface[]
  readonly cpu?: { readonly ratedW: number; readonly joulesPerToken: number }
}
export interface ComponentInstance {
  readonly instanceId: string
  readonly catalogId: string
  readonly origin: Cell
  readonly rotationDeg: 0 | 90 | 180 | 270
  readonly coatingByFace: Readonly<Record<string, string>>
  readonly mountCatalogId?: string
}
export interface PortRef {
  readonly instanceId: string
  readonly portId: string
}
export interface ThermalRoute {
  readonly id: string
  readonly linkCatalogId: string
  readonly from: PortRef
  readonly to: PortRef
  readonly path: readonly Cell[] // inclusive endpoints, one orthogonal grid step per segment
}
export interface CraftDesign {
  readonly components: readonly ComponentInstance[]
  readonly routes: readonly ThermalRoute[]
}
