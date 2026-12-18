import {track,exchange} from './payroll.js'
import {jst} from './core.js'

const same=(a,b)=>['status','estimatedGross','confirmedGross','netPay','payDate'].every(k=>a[k]===b[k])
export function outgoing(s,rows,today=jst().slice(0,10)){
  const copy=structuredClone(s)
  track(s,copy)
  const items=exchange(copy,Object.keys(copy.payLog)).payrolls
  const byId=new Map()
  for(const p of rows){
    if(!p||p.id!=='koyomi-job01-'+p.workMonth||byId.has(p.id)||!Number.isSafeInteger(p.revision)||
      !Number.isFinite(Date.parse(p.updatedAt))||!/^\d{4}-\d\d$/.test(p.workMonth))throw Error('format')
    byId.set(p.id,p)
  }
  const lines=[]
  let changes=0,held=0
  for(const p of items){
    const old=byId.get(p.id)
    if(!old&&(p.status==='cancelled'||p.payDate<today))continue
    if(old&&same(p,old)&&old.revision===p.revision)continue
    if(old&&(old.revision>=p.revision||Date.parse(old.updatedAt)>Date.parse(p.updatedAt))){
      lines.push(p.workMonth+'　クラウドと競合・送信保留');held++;continue
    }
    // Send explicit cancellation markers. Never infer cancellation from absence.
    byId.set(p.id,p)
    lines.push(p.workMonth+'　'+p.payDate+'　'+(p.status==='cancelled'?'取消候補':(p.netPay??p.confirmedGross??p.estimatedGross)+'円')+(p.restored?'（復元後）':''))
    changes++
  }
  return {lines,write:changes?[...byId.values()]:null,stamp:JSON.stringify([s.revision,rows,lines]),
    summary:'送信 '+changes+'件 ・ 競合 '+held+'件'+(held?'\n'+lines.filter(x=>x.includes('保留')).join('\n'):'')}
}
