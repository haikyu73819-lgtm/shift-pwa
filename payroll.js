import {period,report} from './core.js'

// Whitelist exported fields. Never forward the state or a shift object.
export function amounts(s,m){
 const r=report(m,s),netPay=r.net??null,confirmedGross=r.gross??null
 const status=netPay!==null?'net_confirmed':confirmedGross!==null?'gross_confirmed':r.rows.length?'estimated':'cancelled'
 return {id:'koyomi-job01-'+m,workMonth:m,payDate:r.date,estimatedGross:Math.round(r.total),confirmedGross,netPay,status}
}
export function track(previous,next,restore=false,now=new Date().toISOString()){
 const months=new Set([...Object.keys(previous.payLog||{}),...Object.keys(next.payLog||{})])
 for(const state of [previous,next]){
  for(const x of state.shifts)months.add(period(x.date,state))
  for(const m of Object.keys(state.slips))months.add(m)
 }
 const log={}
 for(const m of months){
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(m))continue
  const old=previous.payLog?.[m],incoming=next.payLog?.[m]
  const signature=JSON.stringify(amounts(next,m))
  const prior=old?.signature??JSON.stringify(amounts(previous,m))
  const revision=Math.max(old?.revision||0,incoming?.revision||0)
  const changed=prior!==signature||restore
  log[m]={signature,revision:changed?revision+1:Math.max(1,revision),updatedAt:changed?now:old?.updatedAt||now,
    sent:incoming?.sent||old?.sent||null,restored:restore||(!changed&&!!old?.restored)}
 }
 next.payLog=log
}
export function exchange(s,months,now=new Date().toISOString()){
 return {schemaVersion:1,source:'koyomi',exportedAt:now,payrolls:months.map(m=>{
  const item=amounts(s,m),meta=s.payLog?.[m]
  return {...item,revision:meta?.revision||1,updatedAt:meta?.updatedAt||now,restored:!!meta?.restored}
 })}
}
export function download(text,filename){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([text],{type:'application/json'}));a.download=filename
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
export function payrollPanel(s,m,popup,save){
 const copy=structuredClone(s)
 track(s,copy)
 const months=[...new Set([m,...Object.keys(copy.payLog)])].sort().reverse()
 const items=months.filter(month=>amounts(s,month).status!=='cancelled'||copy.payLog[month]?.sent)
 const labels={net_confirmed:'確定手取り',gross_confirmed:'確定額面（見込み）',estimated:'額面見込み',cancelled:'取消候補'}
 popup('資金予定ノートへ連携','<p class=sub>勤務月を選択し、ファイルに保存します。資金予定ノートの「設定 → こよみ連携」で取り込んでください。</p>'+
 (items.map(month=>{
  const p=amounts(s,month),meta=copy.payLog[month],v=p.netPay??p.confirmedGross??p.estimatedGross
  return '<section class=payExport><label><input type=checkbox name="'+month+'" '+(month===m?'checked':'')+'>'+month+' 勤務分</label><b>'+labels[p.status]+'　¥'+v.toLocaleString('ja-JP')+'</b><p class=sub>支給日 '+p.payDate+'　'+(meta.sent?(meta.sent.revision===meta.revision?'書き出し済み':'変更あり')+'<br>前回 '+new Date(meta.sent.at).toLocaleString('ja-JP'):'未出力')+'</p></section>'
 }).join('')||'<p>書き出せる給与がありません。</p>')+
 '<small>金額・支給日・勤務月・識別情報を含む未暗号化のJSONです。写真や名字、個々の勤務は含みません。取り込みまでは予測に反映されません。</small>',async fields=>{
  const selected=items.filter(k=>fields[k])
  if(!selected.length)throw Error('勤務月を選択してください')
  const file=exchange(copy,selected)
  download(JSON.stringify(file),'koyomi-pay-'+selected[0]+'.json')
  await save(d=>{
   d.payLog=copy.payLog
   for(const p of file.payrolls)d.payLog[p.workMonth].sent={revision:p.revision,at:file.exportedAt}
  },'保存先を確認し、資金予定ノートで取り込んでください')
 },'給与JSONを書き出す')
}
