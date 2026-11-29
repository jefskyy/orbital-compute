import test from 'node:test'
import assert from 'node:assert/strict'
import { compileGraph } from '../../src/physics/rates.ts'
import { advanceThermal } from '../../src/physics/integrate.ts'
import { node, edge, face, forcing, state, close } from '../fixtures/thermal.mjs'

const sigma = 5.670374419e-8
const tref = 273.15
const temperature = (result,id,c) => tref + result.state.energyJByNode[id]/c
function checkLedgers(result, tolerance = 1e-7) {
  for (const l of [result.ledger,...Object.values(result.nodeLedger)]) {
    close(l.residualJ,0,tolerance)
    assert.ok(Math.abs(l.residualJ) <= Math.max(1,0.005*(l.generatedJ+l.absorbedJ+l.emittedJ+l.backgroundJ)))
  }
}

test('isolated heat pulse splits exactly at scheduled boundaries; immutable deterministic replay', () => {
  const graph = compileGraph({nodes:[node('n',900)],connections:[],surfaces:[]})
  const initial = state(Object.freeze({n:0}))
  const schedule = [{untilS:0.375,forcing:forcing({n:0})},{untilS:10.625,forcing:forcing({n:150})}]
  const run = () => advanceThermal(graph,initial,schedule,{maxStepS:100})
  const result = run()
  assert.deepEqual(result,run())
  close(result.ledger.generatedJ,1537.5,0)
  close(temperature(result,'n',900),tref+1537.5/900,1e-12)
  assert.equal(result.diagnostics.acceptedSteps,2)
  checkLedgers(result,0)
  assert.throws(() => advanceThermal(graph,state({n:-300000}),schedule),/temperature/)
  assert.throws(() => advanceThermal(graph,initial,[schedule[1],schedule[0]]),/increase/)
})

test('isolated unequal capacities follow exponential conduction and conserve energy', t => {
  const graph = compileGraph({nodes:[node('a',100),node('b',300)],connections:[edge('ab','a','b',5)],surfaces:[]})
  const result = advanceThermal(graph,state({a:100*(350-tref),b:300*(290-tref)}),
    [{untilS:15,forcing:forcing({a:0,b:0})}],{maxStepS:20,toleranceK:0.01})
  const difference = 60/Math.E
  const err = Math.max(Math.abs(temperature(result,'a',100)-(305+0.75*difference)),
    Math.abs(temperature(result,'b',300)-(305-0.25*difference)))
  assert.ok(err < 0.01)
  assert.ok(result.diagnostics.rejectedSteps > 0)
  checkLedgers(result,1e-9)
  t.diagnostic(`maximum error ${err} K; isolated residual ${result.ledger.residualJ} J`)
})

test('powered dark and illuminated surfaces approach independently computed equilibrium', t => {
  for (const lit of [0,1]) {
    const graph = compileGraph({nodes:[node('n',100)],connections:[],surfaces:[face('f','n')]})
    const result = advanceThermal(graph,state({n:100*(275-tref)}),
      [{untilS:1800,forcing:forcing({n:80},{f:0.5},lit,[0.5,Math.sqrt(0.75)])}])
    const expected = (3**4+(80+lit*1361*0.5*0.5*0.5*0.2)/(0.9*sigma*0.5))**0.25
    const err = Math.abs(expected-temperature(result,'n',100))
    assert.ok(err < 0.001)
    checkLedgers(result,1e-6)
    t.diagnostic(`illumination ${lit}: equilibrium error ${err} K; residual ${result.ledger.residualJ} J`)
  }
})

test('PCM heats and freezes across both endpoints at independently calculated times', t => {
  const pcm = {kind:'pcm',massKg:1,solidCpJPerKgK:10,liquidCpJPerKgK:20,meltK:300,latentJPerKg:100}
  const graph = compileGraph({nodes:[{...node('n'),material:pcm}],connections:[],
    surfaces:[face('f','n',{areaM2:0.1,irEmissivity:1})]})
  // Independent midpoint quadrature of dt = C dT / |P - QnetIR(T)| on each sensible branch.
  const net = (k,p) => Math.abs(p-0.1*sigma*(k**4-3**4))
  function duration(p) {
    let seconds = 100/net(300,p)
    for (let i=0;i<1000;i++) {
      const offset = (i+0.5)*0.002
      seconds += 0.002*(10/net(298+offset,p)+20/net(300+offset,p))
    }
    return seconds
  }
  const start = state({n:10*(298-tref)})
  const advance = (s,p) => advanceThermal(graph,s,
    [{untilS:s.elapsedS+duration(p),forcing:forcing({n:p},{f:0})}],{maxStepS:3,toleranceK:0.0001})
  const hot = advance(start,100)
  const cold = advance(hot.state,0)
  const hotError = hot.state.energyJByNode.n-(10*(300-tref)+100+40)
  const cycleError = cold.state.energyJByNode.n-start.energyJByNode.n
  close(hotError,0,0.01)
  close(cycleError,0,0.01)
  assert.ok(hot.diagnostics.phaseSplits >= 2 && cold.diagnostics.phaseSplits >= 2)
  checkLedgers(hot)
  checkLedgers(cold)
  t.diagnostic(`liquid endpoint error ${hotError} J; cycle error ${cycleError} J`)
})

test('mixed conductive/radiating transient converges over a sampled history', t => {
  const graph = compileGraph({nodes:[node('cpu',90),node('rad',160)],connections:[edge('strap','cpu','rad',3)],
    surfaces:[face('f','rad')]})
  let coarse = state({cpu:1800,rad:3200})
  let fine = coarse
  let peak = 0
  let residual = 0
  for (let sample=1;sample<=60;sample++) {
    const schedule = [{untilS:sample*5,forcing:forcing({cpu:sample<20?80:30,rad:0},{f:0.7},sample%12<7?1:0)}]
    const step = (s,maxStepS,toleranceK) => advanceThermal(graph,s,schedule,{maxStepS,toleranceK})
    const a = step(coarse,1,0.01)
    const b = step(fine,0.5,0.005)
    for (const [id,c] of [['cpu',90],['rad',160]]) peak = Math.max(peak,Math.abs(temperature(a,id,c)-temperature(b,id,c)))
    for (const result of [a,b]) {
      checkLedgers(result)
      residual = Math.max(residual,Math.abs(result.ledger.residualJ))
    }
    coarse=a.state
    fine=b.state
  }
  assert.ok(peak <= 0.5)
  t.diagnostic(`peak history difference ${peak} K; max interval residual ${residual} J`)
})

test('a phase boundary closer than one absolute-clock ULP preserves the full heat pulse', () => {
  const material = {kind:'pcm',massKg:1,solidCpJPerKgK:100,liquidCpJPerKgK:120,meltK:330,latentJPerKg:2000}
  const graph = compileGraph({nodes:[{...node('pcm'),material}],connections:[],surfaces:[]})
  const initial = {elapsedS:16000,energyJByNode:{pcm:(330-tref)*100-1e-10}}
  const schedule = [{untilS:16001,forcing:forcing({pcm:400})}]
  const result = advanceThermal(graph,initial,schedule)
  close(result.state.energyJByNode.pcm-initial.energyJByNode.pcm,400,1e-9)
  assert.equal(result.state.elapsedS,16001)
  checkLedgers(result,1e-9)
  assert.throws(() => advanceThermal(graph,{...initial,energyJByNode:{...initial.energyJByNode,obsolete:15}},schedule), /mismatch/)
})

test('a disconnected radiator emits and absorbs while the enclosed CPU retains its heat', () => {
  const graph = compileGraph({nodes:[node('cpu'),node('rad')],connections:[],surfaces:[face('f','rad')]})
  const initial = state({cpu:5000,rad:2000})
  const result = advanceThermal(graph,initial,[{untilS:12.5,forcing:forcing({cpu:40,rad:0},{f:1},1)}])
  close(result.state.energyJByNode.cpu,5500,1e-10)
  close(result.nodeLedger.cpu.conductionInJ,0,0)
  assert.ok(result.nodeLedger.rad.absorbedJ > 0 && result.nodeLedger.rad.emittedJ > 0)
  checkLedgers(result)
})
