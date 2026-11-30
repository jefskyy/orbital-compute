import seeds from '../../data/missions.json' with { type: 'json' }
import { catalog } from '../construction/catalog.ts'
import { compileDesign } from '../construction/assembly.ts'
import { placedPart } from '../construction/editor.ts'
import type { AssemblyStock } from '../construction/editor.ts'
import type { CraftDesign } from '../construction/contracts.ts'
import { globalId } from '../construction/routes.ts'
import { compileGraph, graphRates, prescribe } from '../physics/rates.ts'
import { advanceThermal } from '../physics/integrate.ts'
import type { ThermalState } from '../physics/contracts.ts'
import type { Mode, CommandEvent } from './contracts.ts'

const seed = seeds.missions.find(m => m.id === 1)!
export const firstLight = { ...seed, targetTokens: seed.targetTokens!, demandTokensPerS: 20 }
export const allowedParts = new Set(['core','frame','cpu-micro','radiator-compact','radiator-standard'])
export const allowedLinks = new Set(['copper','aluminum'])
export const modes = { standby: 0, eco: 0.25, standard: 0.5, performance: 0.75, boost: 1 } as const

export function starterStock(): AssemblyStock {
  const radiator = { ...placedPart('starter-radiator','radiator-compact',[8,3]), coatingByFace: {west:'black', east:'black'} }
  return {credits: firstLight.grantCredits, storedParts: [], spareSegments: {}, design: {
    components: [placedPart('core','core',[8,6]), placedPart('starter-cpu','cpu-micro',[8,5]), radiator],
    routes: [{id:'starter-strap',linkCatalogId:'copper',from:{instanceId:'starter-cpu',portId:'north'},
      to:{instanceId:'starter-radiator',portId:'south'},path:[[8,5],[8,4]]}],
  }}
}

interface Cpu {
  id: string
  nodeId: string
  ratedW: number
  joulesPerToken: number
}

export function allocate(cpus: readonly Cpu[], mode: Mode, temperatures: readonly number[],
  latched: readonly boolean[], capW: number, demandPerS: number) {
  let available = capW - cpus.reduce((w,c) => w + 0.05*c.ratedW,0)
  if (available < 0) throw new Error('Combined CPU standby power exceeds the mission cap')
  let demand = demandPerS
  return cpus.map((cpu,i) => {
    const k = temperatures[i]!
    if (!Number.isFinite(k) || k <= 0) throw new Error('Invalid CPU temperature')
    const shutdown = k >= 363.15 || (latched[i] === true && k >= 338.15)
    const protection = shutdown ? 0 : Math.min(1, (363.15-k)/15)
    const idle = 0.05*cpu.ratedW
    const requestedDynamic = modes[mode]*(cpu.ratedW-idle)
    const protectedW = protection*requestedDynamic
    const dynamic = Math.min(protectedW, available, demand*cpu.joulesPerToken)
    const reasons = []
    if (shutdown) reasons.push('shutdown')
    else if (protection < 1 && requestedDynamic > 0) reasons.push('thermal throttle')
    if (available < protectedW) reasons.push('power cap')
    if (demand*cpu.joulesPerToken < Math.min(protectedW,available)) reasons.push('demand')
    const tokensPerS = dynamic/cpu.joulesPerToken
    available = Math.max(0, available-dynamic)
    demand = Math.max(0, demand-tokensPerS)
    return { id:cpu.id, nodeId:cpu.nodeId, requestedW:idle+requestedDynamic, actualW:idle+dynamic,
      tokensPerS, shutdown, reasons }
  })
}

export function prepareFlight(design: CraftDesign) {
  for (const part of design.components) {
    if (!allowedParts.has(part.catalogId) || part.mountCatalogId ||
        Object.values(part.coatingByFace).some(id => id !== 'black' && id !== 'bare')) {
      throw new Error('Hardware unavailable in First Light: '+part.catalogId)
    }
  }
  if (design.routes.some(r => !allowedLinks.has(r.linkCatalogId))) throw new Error('Link unavailable in First Light')
  const model = compileDesign(design, firstLight.massCapKg)
  const graph = compileGraph(model)
  const cpus: Cpu[] = []
  for (const part of design.components) {
    const def = catalog.get(part.catalogId)!
    if (def.cpu) cpus.push({id:part.instanceId,nodeId:globalId(part.instanceId,def.nodes[0]!.id),...def.cpu})
  }
  if (!cpus.length) throw new Error('Install at least one CPU before deployment')
  const indices = cpus.map(c => graph.ids.indexOf(c.nodeId))
  const initial: ThermalState = { elapsedS:0, energyJByNode:Object.fromEntries(graph.ids.map((id,i) =>
    [id,graph.laws[i]!.energyAtK(firstLight.initialK)])) }
  const visibleByFace = Object.fromEntries(model.surfaces.map(f => [f.id,1]))
  return { graph, cpus, indices, initial, visibleByFace, nodeOwners:model.nodes.map(n=>n.componentId) }
}

export class FirstLightAttempt {
  readonly setup: ReturnType<typeof prepareFlight>
  state: ThermalState
  mode: Mode = 'standby'
  planned: Mode | undefined
  tokens = 0
  paused = false
  finished = false
  failure = ''
  readonly commands: CommandEvent[] = []
  readonly limits = new Set<string>()
  readonly ledger = {generatedJ:0,absorbedJ:0,emittedJ:0,backgroundJ:0,deltaStoredJ:0,residualJ:0}
  private latched: boolean[]
  constructor(design: CraftDesign) {
    this.setup = prepareFlight(design)
    this.state = this.setup.initial
    this.latched = this.setup.cpus.map(() => false)
    this.readings() // preflight also checks aggregate idle power
  }
  temperatures(state = this.state) {
    return this.setup.graph.ids.map((id,i) => this.setup.graph.laws[i]!.temperatureK(state.energyJByNode[id]!))
  }
  readings(state = this.state) {
    const all = this.temperatures(state)
    return allocate(this.setup.cpus,this.mode,this.setup.indices.map(i => all[i]!),this.latched,
      firstLight.capW,firstLight.demandTokensPerS)
  }
  netIRW() {
    const g = this.setup.graph
    const load = prescribe(g,{generatedWByNode:Object.fromEntries(g.ids.map(id=>[id,0])),
      illumination:0,sunDirection:[1,0],visibleByFace:this.setup.visibleByFace})
    const rates = graphRates(g,g.ids.map(id=>this.state.energyJByNode[id]!),load)
    return Object.values(rates.surfaceRatesById).reduce((sum,face)=>sum+face.netIRW,0)
  }
  command(mode: Mode) {
    if (this.finished) return
    if (this.paused) { this.planned = mode; return }
    this.mode = mode
    for (const cpu of this.setup.cpus) this.commands.push({simulatedS:this.state.elapsedS,
      sequence:this.commands.length,source:'manual',command:{kind:'workload',cpuId:cpu.id,mode}})
  }
  pause() { if (!this.finished) this.paused = true }
  resume() {
    this.paused = false
    if (this.planned !== undefined) { this.command(this.planned); this.planned = undefined }
  }
  // Fixed one-second control ticks. Split a tick at protection transitions; debit
  // both heat and tokens from the same held power over each accepted interval.
  tick() {
    if (this.paused || this.finished) return
    const end = Math.min(this.state.elapsedS+1,firstLight.activeS)
    try {
      while (this.state.elapsedS < end) {
        const before = this.temperatures()
        const loads = this.readings()
        this.latched = loads.map(r => r.shutdown)
        const power = Object.fromEntries(this.setup.graph.ids.map(id => [id,0]))
        for (const r of loads) power[r.nodeId] = r.actualW
        const forcing = {generatedWByNode:power,illumination:0,sunDirection:[1,0] as const,visibleByFace:this.setup.visibleByFace}
        const advance = (untilS: number) => advanceThermal(this.setup.graph,this.state,[{untilS,forcing}])
        const crossed = (s: ThermalState) => {
          const next = this.temperatures(s)
          return this.setup.indices.some((i,c) => {
            const [a,b] = [before[i]!,next[i]!]
            return (a < 348.15 && b >= 348.15) || (a >= 348.15 && b < 348.15) || (a < 363.15 && b >= 363.15) ||
              (this.latched[c] && a >= 338.15 && b < 338.15) || (a <= 373.15 && b > 373.15)
          })
        }
        let result = advance(end)
        if (crossed(result.state)) {
          let lo = this.state.elapsedS, hi = end
          while (hi-lo > 1e-6) {
            const mid = (lo+hi)/2
            const trial = advance(mid)
            if (crossed(trial.state)) { hi = mid; result = trial } else lo = mid
          }
        }
        const dt = result.state.elapsedS-this.state.elapsedS
        this.tokens += dt*loads.reduce((sum,r) => sum+r.tokensPerS,0)
        for (const r of loads) for (const reason of r.reasons) this.limits.add(r.id+' · '+reason)
        for (const key of Object.keys(this.ledger) as (keyof typeof this.ledger)[]) this.ledger[key] += result.ledger[key]
        this.state = result.state
        if (this.setup.indices.some(i => this.temperatures()[i]! > 373.15)) {
          throw new Error('CPU exceeded the 100 °C safety limit')
        }
      }
    } catch (error) {
      this.failure = error instanceof Error ? error.message : 'Numerical safety stop'
    }
    this.finished = !!this.failure || this.state.elapsedS >= firstLight.activeS
  }
}

// Reapply an attempt's fleet-wide commands at committed tick boundaries, even
// when a frame advances across several logged timestamps.
export function replayWorkloads(log: readonly CommandEvent[]) {
  let cursor = 0
  return (attempt: FirstLightAttempt) => {
    while (cursor < log.length && log[cursor]!.simulatedS <= attempt.state.elapsedS) {
      const event = log[cursor]!
      if (event.simulatedS !== attempt.state.elapsedS || event.command.kind !== 'workload') {
        throw new Error('Invalid First Light replay timestamp or command')
      }
      const mode = event.command.mode
      for (const cpu of attempt.setup.cpus) {
        const record = log[cursor++]
        if (record?.simulatedS !== event.simulatedS || record.command.kind !== 'workload' ||
            record.command.cpuId !== cpu.id || record.command.mode !== mode) {
          throw new Error('Replay does not match the installed CPU order')
        }
      }
      attempt.command(mode)
    }
  }
}

// Frames supply elapsed wall time, commands are recorded at committed simulated ticks.
export class FlightClock {
  private lastMs: number | undefined
  private creditS = 0
  resetAnchor() { this.lastMs = undefined }
  frame(nowMs: number, attempt: FirstLightAttempt, beforeTick?: (a: FirstLightAttempt) => void) {
    const last = this.lastMs
    this.lastMs = nowMs
    if (attempt.paused || attempt.finished || last === undefined) return
    this.creditS += Math.max(0,nowMs-last)*firstLight.activeS/(1000*firstLight.realActiveS)
    // Bound work per frame; retain outstanding ticks when playback falls behind.
    for (let n=0; n<12 && this.creditS >= 1-1e-10 && !attempt.finished; n++) {
      beforeTick?.(attempt)
      attempt.tick()
      this.creditS = Math.max(0,this.creditS-1)
    }
  }
  get delayed() { return this.creditS >= 1 }
}
