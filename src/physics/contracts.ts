// Solver inputs are immutable. IDs are opaque within each compiled graph.
export type Vec2 = readonly [number, number]
export type ThermalMaterial =
  | { readonly kind: 'sensible'; readonly capacityJPerK: number }
  | { readonly kind: 'pcm'; readonly massKg: number; readonly solidCpJPerKgK: number;
      readonly liquidCpJPerKgK: number; readonly meltK: number; readonly latentJPerKg: number }

export interface ThermalNode {
  readonly id: string
  readonly componentId: string
  readonly material: ThermalMaterial
}

// One physical route compiles to one undirected edge, including parallel paths.
export interface ConductiveConnection {
  readonly routeId: string
  readonly fromNodeId: string
  readonly toNodeId: string
  readonly conductanceWPerK: number
}

export interface RadiationSurface {
  readonly id: string
  readonly nodeId: string
  readonly segmentM: readonly [Vec2, Vec2] // plan view: catalog-local before assembly, spacecraft frame in compiled graph
  readonly outwardUnitNormal: Vec2
  readonly depthM: number
  readonly areaM2: number // this face only
  readonly solarAbsorptivity: number
  readonly irEmissivity: number
}

export interface ThermalGraph {
  readonly nodes: readonly ThermalNode[]
  readonly connections: readonly ConductiveConnection[]
  readonly surfaces: readonly RadiationSurface[]
}

export interface ThermalState {
  readonly elapsedS: number
  readonly energyJByNode: Readonly<Record<string, number>> // relative to 273.15 K
}

export interface SurfaceRates {
  readonly incidentW: number
  readonly reflectedW: number
  readonly absorbedW: number
  readonly emittedW: number
  readonly backgroundW: number
  readonly netIRW: number // outward
}

export interface EnergyLedger {
  readonly generatedJ: number
  readonly absorbedJ: number
  readonly emittedJ: number
  readonly backgroundJ: number
  readonly deltaStoredJ: number
  readonly residualJ: number
}
