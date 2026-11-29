import type { SavedGameV1, Preflight } from '../../src/game/contracts.ts'
import type { ThermalGraph } from '../../src/physics/contracts.ts'

// Synthetic serialization example only. Never use as a campaign starting design.
export const graph = {
  nodes: [{ id: 'cpu1.body', componentId: 'cpu1', material: { kind: 'sensible', capacityJPerK: 900 } }],
  connections: [],
  surfaces: [],
} as const satisfies ThermalGraph

const resources = {
  craft: {
    components: [{ instanceId: 'cpu1', catalogId: 'cpu-micro', origin: [0, 0], rotationDeg: 0, coatingByFace: {} }],
    routes: [],
  },
  inventory: [], purchaseCreditsByInstance: { cpu1: 0 }, credits: 700, rules: [],
} as const
const preflight: Preflight = {
  resources, scoreAtLaunch: 0, initial: { elapsedS: 0, energyJByNode: { 'cpu1.body': 18000 } },
  attitudeDeg: 0, articulationDegById: {}, initialModes: { cpu1: 'standby' }, priority: ['cpu1'],
}
export const saved = {
  schemaVersion: 1,
  campaign: {
    missionId: 1, resources, missionEntry: resources, grantedMissionIds: [1],
    acceptedReports: [], score: 0, fractionalCredit: 0,
  },
  snapshot: { phase: 'active', restartFrom: preflight },
} as const satisfies SavedGameV1
