import {placedPart} from '../../src/construction/editor.ts'

export function route(id,from,fromPort,to,toPort,path,linkCatalogId='copper') {
  return {id,from:{instanceId:from,portId:fromPort},to:{instanceId:to,portId:toPort},path,linkCatalogId}
}
export const direct = route('direct','cpu','east','rad','west',[[2,2],[3,2]])
export const around = route('around','cpu','north','rad','north',[[2,2],[2,1],[3,1],[3,2]])
const parts = [placedPart('core','core',[1,2]),placedPart('cpu','cpu-micro',[2,2]),placedPart('rad','radiator-compact',[3,2])]
export const isolated = {components:parts,routes:[]}
export const connected = {components:parts,routes:[direct]}
export const parallel = {components:parts,routes:[direct,around]}
export const series = {components:[...parts.slice(0,2),placedPart('buffer','sensible',[3,2]),placedPart('rad','radiator-compact',[5,2])],
  routes:[route('cpu-buffer','cpu','east','buffer','west',[[2,2],[3,2]]),route('buffer-rad','buffer','east','rad','west',[[4,2],[5,2]])]}
