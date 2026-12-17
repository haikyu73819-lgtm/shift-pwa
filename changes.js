import {raw} from './core.js'
const same=(a,b)=>a.start===b.start&&a.end===b.end
export function compare(shifts,row){
 const {date,plan,unread}=row
 const all=shifts.filter(x=>x.date===date)
 const existing=all.find(x=>x.source==='sheet')
 const other=all.find(x=>x!==existing&&plan&&same(x.plan,plan))
 const result=(kind,old=existing)=>({kind,old,date,plan})
 if(unread)return result('要確認')
 if(!plan)return result(!existing?'休み':existing.actual?'実績を保護':'削除候補')
 if(!plan.start||!plan.end||!Number.isInteger(plan.rest)||plan.rest<0||raw(plan)<=0)return result('入力エラー')
 if(other)return result(existing?'競合':'登録済み',other)
 if(existing&&same(existing.plan,plan)&&existing.plan.rest===plan.rest)return result('登録済み')
 if(all.some(x=>x!==existing&&x.plan.start<plan.end&&x.plan.end>plan.start))return result('競合')
 return result(existing?'変更':'追加')
}
export function applyBatch(draft,rows){
 const seen=new Set()
 for(const row of rows){
  if(seen.has(row.date))throw Error('同じ日が重複しています')
  seen.add(row.date)
  const {kind,old,date,plan}=compare(draft.shifts,row)
  if(kind==='追加')draft.shifts.push({id:crypto.randomUUID(),date,plan,source:'sheet',actual:null,confirmed:false})
  else if(kind==='変更')old.plan=plan
  else if(kind==='削除候補'&&row.allowDelete)draft.shifts=draft.shifts.filter(x=>x.id!==old.id)
  else throw Error(date+' の変更内容を再確認してください')
 }
}
