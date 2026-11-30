import test from 'node:test'
import assert from 'node:assert/strict'
import { allocate, FirstLightAttempt, FlightClock, firstLight, replayWorkloads, starterStock } from '../../src/game/first-light.ts'
import { placedPart } from '../../src/construction/editor.ts'

const design = () => starterStock().design
const cpus = [
  {id:'a',nodeId:'a',ratedW:100,joulesPerToken:5},
  {id:'b',nodeId:'b',ratedW:100,joulesPerToken:5},
]
test('allocation reserves every idle load and accounts for cap, demand and hysteresis', () => {
  const capped=allocate(cpus,'boost',[293.15,293.15],[false,false],100,100)
  assert.deepEqual(capped.map(x=>x.actualW),[95,5])
  assert.deepEqual(capped.map(x=>x.tokensPerS),[18,0])
  const limited=allocate(cpus,'boost',[355.65,363.15],[false,false],200,20)
  assert.deepEqual(limited.map(x=>x.actualW),[52.5,5])
  assert.deepEqual(limited.map(x=>x.tokensPerS),[9.5,0])
  const latched=allocate(cpus,'boost',[338.15,338.14],[true,true],200,7)
  assert.deepEqual(latched.map(x=>x.actualW),[5,40])
  assert.deepEqual(latched.map(x=>x.shutdown),[true,false])
  assert.throws(()=>allocate(cpus,'standby',[290,290],[],9,0),/standby power/)
})

test('full dark mission reconciles energy with fractional useful output; standby cannot earn tokens', t=>{
  for(const [mode,expected] of [['standby',0],['eco',17100],['boost',68400]]) {
    const attempt=new FirstLightAttempt(design())
    attempt.command(mode)
    while(!attempt.finished) attempt.tick()
    assert.equal(attempt.failure,'')
    assert.equal(attempt.state.elapsedS,firstLight.activeS)
    assert.equal(attempt.tokens,expected)
    assert.equal(attempt.ledger.generatedJ,5*3600+5*expected)
    assert.ok(Math.abs(attempt.ledger.residualJ)<1e-6)
    attempt.tick()
    assert.equal(attempt.tokens,expected)
    t.diagnostic(mode+': '+expected+' tokens, '+attempt.ledger.generatedJ+' J generated')
  }
})

test('nonaligned logged commands replay identically under different render cadences', ()=>{
  const reference=new FirstLightAttempt(design())
  reference.command('eco')
  for(let i=0;i<61;i++) reference.tick()
  reference.pause()
  reference.command('boost')
  reference.tick()
  assert.equal(reference.tokens,61*4.75)
  assert.equal(reference.commands.length,1)
  reference.resume()
  while(reference.state.elapsedS<120) reference.tick()
  for(const hz of [15,60]) {
    const attempt=new FirstLightAttempt(design()), clock=new FlightClock(), replay=replayWorkloads(reference.commands)
    for(let frame=0;frame<=4*hz;frame++) clock.frame(frame*1000/hz,attempt,replay)
    assert.deepEqual(attempt.state,reference.state)
    assert.deepEqual(attempt.commands,reference.commands)
    assert.deepEqual(attempt.ledger,reference.ledger)
    assert.equal(attempt.tokens,reference.tokens)
  }
})

test('disconnected CPU throttles, shuts down at idle, then ends the attempt at the critical limit', ()=>{
  const attempt=new FirstLightAttempt({...design(),routes:[]})
  attempt.command('boost')
  while(!attempt.finished) attempt.tick()
  assert.match(attempt.failure,/100 °C/)
  assert.ok(attempt.limits.has('starter-cpu · thermal throttle'))
  assert.ok(attempt.limits.has('starter-cpu · shutdown'))
  assert.ok(attempt.state.elapsedS<firstLight.activeS)
  assert.ok(Math.abs(attempt.ledger.generatedJ-(attempt.tokens*5+5*attempt.state.elapsedS))<1e-6)
})

test('preflight enforces structural validity, M1 unlocks and a working CPU', ()=>{
  const craft=design()
  assert.throws(()=>new FirstLightAttempt({components:[craft.components[0]],routes:[]}),/at least one CPU/)
  assert.throws(()=>new FirstLightAttempt({...craft,components:[...craft.components,placedPart('extra','frame',[0,0])]}),/disconnected/)
  assert.throws(()=>new FirstLightAttempt({...craft,components:[...craft.components,placedPart('late','cpu-standard',[9,6])]}),/unavailable/)
})
