import test from 'node:test'
import assert from 'node:assert/strict'
import { compileGraph, graphRates, prescribe } from '../../src/physics/rates.ts'
import { materialLaw } from '../../src/physics/material.ts'
import { node, edge, face, forcing, close } from '../fixtures/thermal.mjs'

test('enthalpy inversion retains the full solid, latent and liquid energy ranges', () => {
  const sensible = materialLaw(node('s', 900).material)
  close(sensible.energyAtK(263.15), -9000, 1e-9)
  const law = materialLaw({ kind: 'pcm', massKg: 3, solidCpJPerKgK: 2000, liquidCpJPerKgK: 2200,
    meltK: 333.15, latentJPerKg: 180000 })
  for (const [e, k, f] of [[0,273.15,0],[360000,333.15,0],[495000,333.15,0.25],
    [900000,333.15,1],[906600,334.15,1]]) {
    close(law.temperatureK(e), k, 1e-10)
    close(law.meltFraction(e), f, 1e-12)
    close(law.energyAtK(k, k === 333.15 ? f : 0), e, 1e-8)
  }
})

test('each edge carries signed heat once; parallel paths add and isolated nodes exchange none', () => {
  const graph = compileGraph({ nodes: ['a','b','c'].map(id => node(id)), surfaces: [],
    connections: [edge('ab','a','b',2), edge('ba','b','a',3)] })
  const r = graphRates(graph, [1000,0,10000], prescribe(graph, forcing({a:0,b:0,c:0})))
  assert.deepEqual(r.conductiveWByRoute, {ab:20,ba:-30})
  assert.deepEqual(r.watts, [-50,50,0])
})

test('two opposite faces project once; shade, angle, eclipse and optical limits determine signed rates', () => {
  for (const [cos,sin] of [[1,0],[0.5,Math.sqrt(0.75)],[0,1],[-1,0]]) {
    for (const alpha of [0,0.2,1]) for (const illumination of [0,1]) {
      const graph = compileGraph({nodes:[node('n',1)],connections:[], surfaces:[
        face('front','n',{solarAbsorptivity:alpha}), face('back','n',{solarAbsorptivity:alpha,outwardUnitNormal:[-1,0]})]})
      const r = graphRates(graph, [300-273.15], prescribe(graph, forcing({n:0},{front:0.25,back:1},illumination,[cos,sin])))
      for (const [id, projected] of [['front',Math.max(0,cos)*0.25],['back',Math.max(0,-cos)]]) {
        const f = r.surfaceRatesById[id]
        close(f.incidentW, 1361*illumination*0.5*projected, 1e-10)
        close(f.absorbedW, alpha*f.incidentW, 1e-10)
        close(f.reflectedW+f.absorbedW, f.incidentW, 1e-10)
        close(f.emittedW, 0.9*5.670374419e-8*0.5*300**4, 1e-9)
      }
    }
  }
  for (const epsilon of [0,1]) for (const k of [2,3,4]) {
    const graph = compileGraph({nodes:[node('n',1)],connections:[],surfaces:[face('f','n',{irEmissivity:epsilon})]})
    const r = graphRates(graph,[k-273.15],prescribe(graph,forcing({n:0},{f:0},1)))
    close(r.surfaceRatesById.f.netIRW, epsilon*5.670374419e-8*0.5*(k**4-3**4), 1e-18)
    close(r.watts[0], -r.surfaceRatesById.f.netIRW, 1e-18)
  }
})

test('invalid graph references, optical inputs and temperatures fail explicitly', () => {
  assert.throws(() => compileGraph({nodes:[node('n')],surfaces:[],connections:[edge('e','n','missing',1)]}), /Unknown/)
  const graph = compileGraph({nodes:[node('n')],surfaces:[face('f','n')],connections:[]})
  assert.throws(() => prescribe(graph,forcing({n:0})), /Missing|keys/)
  assert.throws(() => prescribe(graph,forcing({n:0},{f:2})), /visible/)
  assert.throws(() => graphRates(graph,[NaN],prescribe(graph,forcing({n:0},{f:1}))), /finite/)
})
