import test from 'node:test'
import assert from 'node:assert/strict'
import {compileDesign} from '../../src/construction/assembly.ts'
import {globalId} from '../../src/construction/routes.ts'
import {compileGraph,prescribe,graphRates} from '../../src/physics/rates.ts'
import {advanceThermal} from '../../src/physics/integrate.ts'
import {isolated,connected,series,parallel} from '../fixtures/construction.mjs'

test('four serialized layouts regenerate distinct heat paths and CPU cooling histories', t=>{
  const cpu=globalId('cpu','body')
  const final=[]
  for(const [design,expected] of [[isolated,[]],[series,[150,150]],[connected,[300]],[parallel,[300,100]]]) {
    const graph=compileDesign(design)
    assert.deepEqual(compileDesign(JSON.parse(JSON.stringify(design))),graph)
    const compiled=compileGraph(graph)
    const energies=graph.nodes.map(n=>n.material.capacityJPerK*((n.componentId==='cpu'?320:n.componentId==='rad'?300:310)-273.15))
    const forcing={sunDirection:[1,0],illumination:0,visibleByFace:Object.fromEntries(graph.surfaces.map(f=>[f.id,1])),
      generatedWByNode:Object.fromEntries(compiled.ids.map(id=>[id,0]))}
    const rates=graphRates(compiled,energies,prescribe(compiled,forcing))
    assert.deepEqual(Object.values(rates.conductiveWByRoute),expected)
    const state={elapsedS:0,energyJByNode:Object.fromEntries(compiled.ids.map((id,i)=>[id,energies[i]]))}
    const result=advanceThermal(compiled,state,[{untilS:5,forcing}])
    assert.ok(Math.abs(result.ledger.residualJ)<1e-7)
    final.push(273.15+result.state.energyJByNode[cpu]/900)
  }
  assert.equal(final[0],320)
  assert.ok(final.every((k,i)=>i===0 || k<final[i-1]))
  t.diagnostic('CPU temperature after 5 s, isolated / series / direct / parallel: '+final.map(k=>k.toFixed(5)).join(' / ')+' K')
})
