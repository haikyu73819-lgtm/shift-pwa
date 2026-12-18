import {holidays} from './holidays.js'
export const pad=n=>String(n).padStart(2,'0')
export const iso=d=>d.toISOString().slice(0,10)
export const offset=(ym,n=0,d=1)=>iso(new Date(Date.UTC(+ym.slice(0,4),+ym.slice(5,7)-1+n,d)))
export const month=(ym,n)=>offset(ym,n).slice(0,7)
export const weekday=d=>new Date(d+'T00:00Z').getUTCDay()
export const jst=()=>new Date(Date.now()+32400000).toISOString().slice(0,16)
export const defaults=()=>({version:1,revision:0,shifts:[],templates:[],rates:[{date:'1900-01-01',value:1110}],slips:{},theme:'auto',unit:1,round:'nearest',target:'duration',cut:31,pay:10,rest:0,extra:0,limit:480})
export function payday(m,s){
 let d=offset(m,1,Math.min(s.pay,+offset(m,2,0).slice(-2)))
 while([0,6].includes(weekday(d))||holidays.has(d)||/-(12-31|01-0[123])$/.test(d))d=iso(new Date(Date.parse(d)-86400000))
 return d
}
export const period=(date,s)=>month(date.slice(0,7),+date.slice(-2)>s.cut?1:0)
const minutes=t=>+t.slice(0,2)*60+ +t.slice(3)
export const raw=t=>minutes(t.end)-minutes(t.start)-t.rest
export const end=x=>x.date+'T'+(x.actual||x.plan).end
const check=(ok,msg='バックアップの形式が正しくありません')=>{if(!ok)throw Error(msg)}
const num=(n,min=0,max=1e8)=>Number.isSafeInteger(n)&&n>=min&&n<=max
const valid=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&d>='1900-01-01'&&d<'9999'&&isFinite(Date.parse(d))&&iso(new Date(d))===d
function interval(t){
 check([t.start,t.end].every(v=>typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v))&&num(t.rest,0,1439)&&raw(t)>0,'終了は開始より後にし、休憩を勤務時間より短くしてください')
}
export function validate(s){
 check(s.version===1&&num(s.revision)&&Array.isArray(s.shifts)&&Array.isArray(s.templates)&&Array.isArray(s.rates)&&s.slips&&typeof s.slips==='object'&&!Array.isArray(s.slips))
 check(['auto','light','dark'].includes(s.theme)&&[1,5,10,15,30].includes(s.unit)&&['floor','ceil','nearest'].includes(s.round)&&['duration','clock'].includes(s.target)&&num(s.cut,1,31)&&num(s.pay,1,31)&&num(s.rest,0,1439)&&num(s.limit,1,1440)&&num(s.extra,0,500))
 check(s.rates.some(r=>r.date==='1900-01-01')&&new Set(s.rates.map(r=>r.date)).size===s.rates.length)
 for(const r of s.rates)check(valid(r.date)&&num(r.value,1,100000),'時給を確認してください')
 s.templates.forEach(interval)
 for(const [m,p] of Object.entries(s.slips)){
  check(valid(m+'-01')&&valid(p.date)&&[p.gross,p.net].every(v=>v===null||num(v)),'支給日と金額を確認してください')
 }
 check(s.surname===undefined||typeof s.surname==='string'&&s.surname.length<=32)
 check(s.columns===undefined||num(s.columns,1,40))
 if(s.payLog!==undefined){
  check(s.payLog&&typeof s.payLog==='object'&&!Array.isArray(s.payLog))
  for(const [m,v] of Object.entries(s.payLog)){
   check(valid(m+'-01')&&num(v.revision,1)&&typeof v.signature==='string'&&typeof v.updatedAt==='string'&&Number.isFinite(Date.parse(v.updatedAt)))
   if(v.sent)check(num(v.sent.revision,1)&&typeof v.sent.at==='string'&&Number.isFinite(Date.parse(v.sent.at)))
  }
 }
 const imported=new Set()
 const ids=new Set()
 for(const x of s.shifts){
  check(valid(x.date)&&typeof x.id==='string'&&/^[a-f0-9-]{36}$/.test(x.id)&&!ids.has(x.id)&&typeof x.confirmed==='boolean'&&(!x.confirmed||x.actual))
  if(x.source==='sheet'){check(!imported.has(x.date));imported.add(x.date)}
  ids.add(x.id);interval(x.plan);if(x.actual)interval(x.actual)
 }
 for(const actual of [false,true]){
  const t=x=>actual&&x.actual||x.plan
  const all=[...s.shifts].sort((a,b)=>(a.date+t(a).start).localeCompare(b.date+t(b).start))
  all.forEach((x,i)=>{const prev=all[i-1];check(!prev||prev.date!==x.date||t(prev).end<=t(x).start,'同じ日の勤務時間が重なっています')})
 }
 return s
}
export function paid(t,s){
 const round=v=>Math[s.round==='nearest'?'round':s.round](v/s.unit)*s.unit
 return s.target==='clock'?Math.max(0,round(minutes(t.end))-round(minutes(t.start))-t.rest):round(raw(t))
}
// Monetary numerators use 1/6000 yen. Sum before display rounding.
export function report(m,s,now=jst()){
 const rows=s.shifts.filter(x=>period(x.date,s)===m)
 const days=new Set(rows.map(x=>x.date))
 let done=0,total=0,plan=0,time=0,worked=0,paidTime=0,plannedTime=0
 for(const actual of [false,true]){
  const t=x=>actual&&x.actual||x.plan
  const used={}
  for(const x of [...rows].sort((a,b)=>t(a).start.localeCompare(t(b).start))){
   const rate=s.rates.filter(r=>r.date<=x.date).sort((a,b)=>b.date.localeCompare(a.date))[0].value
   const n=paid(t(x),s),before=used[x.date]||0
   used[x.date]=before+n
   const amount=rate*(100*n+s.extra*Math.max(0,n-Math.max(0,s.limit-before)))
   if(!actual){plan+=amount;plannedTime+=raw(t(x));continue}
   total+=amount;time+=raw(t(x));paidTime+=n
   if(end(x)<=now){done+=amount;worked+=raw(t(x))}
  }
 }
 const slip=s.slips[m]||{},date=slip.date||payday(m,s)
 return {m,rows,date,days:days.size,time,worked,paidTime,plannedTime,total:total/6000,done:done/6000,left:(total-done)/6000,plan:plan/6000,gross:slip.gross,net:slip.net,amount:slip.gross??total/6000}
}
export function annual(y,basis,s){
 const months=Array.from({length:12},(_,i)=>y+'-'+pad(i+1))
 const keys=basis?[...new Set([month(months[0],-1),...months,...Object.keys(s.slips)])]:months
 const list=keys.map(m=>report(m,s))
 return months.map(m=>{
  const items=list.filter(r=>(basis?r.date.slice(0,7):r.m)===m)
  const sum=f=>items.reduce((a,r)=>a+f(r),0)
  return {m,items,value:sum(r=>r.amount),fixed:sum(r=>r.gross??0),net:sum(r=>r.net??0),count:sum(r=>+(r.net!=null)),time:sum(r=>r.time),days:sum(r=>r.days)}
 })
}
