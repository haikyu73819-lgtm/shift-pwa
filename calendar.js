// Google Calendar is a projection of planned shifts. No payroll/actuals in requests.
export const scope='https://www.googleapis.com/auth/calendar.app.created'
const root='https://www.googleapis.com/calendar/v3/calendars'
const prefix='こよみ専用 / koyomi-v1 / '
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const eventId=id=>'ko1'+id.replaceAll('-','').toLowerCase()
export const validCalendar=id=>/^[a-zA-Z0-9_.-]+@group\.calendar\.google\.com$/.test(id)
export function calendarBody(key){
 if(!uuid.test(key))throw Error('連携キーが不正です')
 return {summary:'バイト',timeZone:'Asia/Tokyo',description:prefix+key}
}
export function verifyCalendar(data,key){
 const marker=(data.description||'').slice(prefix.length)
 if(!validCalendar(data.id)||!data.description?.startsWith(prefix)||!uuid.test(marker)||key&&marker!==key)
  throw Error('こよみ専用のカレンダーを確認できません。同期を中止しました。')
 return marker
}
function time(x,k){return {dateTime:x.date+'T'+x.plan[k]+':00+09:00',timeZone:'Asia/Tokyo'}}
function payload(x,title,key){
 return {summary:title,start:time(x,'start'),end:time(x,'end'),
  extendedProperties:{private:{koyomi:key,shiftId:x.id}}}
}
const jst=t=>new Date(Date.parse(t)+32400000).toISOString().slice(0,16)
function mine(e,key){
 const meta=e.extendedProperties?.private
 return meta?.koyomi===key&&uuid.test(meta.shiftId)&&new RegExp('^'+eventId(meta.shiftId)+'(?:g[0-9]+)?$').test(e.id)
}
export function snapshot(shifts,month,title){
 return JSON.stringify([title,...shifts.filter(x=>x.date.startsWith(month+'-')).map(x=>[x.id,x.date,x.plan.start,x.plan.end]).sort()])
}
export function planSync(shifts,month,title,key,events){
 if(!uuid.test(key)||!/^\d{4}-(0[1-9]|1[012])$/.test(month)||!title.trim())throw Error('同期設定を確認してください')
 const wanted=new Map(shifts.map(x=>[x.id,x])),found=new Map(),ops=[]
 for(const e of events){
  if(e.status==='cancelled'||!mine(e,key))continue
  const id=e.extendedProperties.private.shiftId
  if(found.has(id)||e.recurrence||e.recurringEventId||e.attendees?.length||!e.etag||!e.start?.dateTime||!e.end?.dateTime)
   throw Error('Google側で重複・繰り返し・招待などの変更があります。専用カレンダーを確認してください。')
  found.set(id,e)
  const old=jst(e.start.dateTime),x=wanted.get(id)
  if(!old.startsWith(month)&&!x?.date.startsWith(month))continue
  if(!x){ops.push({kind:'削除',before:e});continue}
  const body=payload(x,title,key)
  if(e.summary!==title||['start','end'].some(k=>Date.parse(e[k].dateTime)!==Date.parse(body[k].dateTime)))
   ops.push({kind:'変更',before:e,body})
 }
 for(const x of shifts)if(x.date.startsWith(month)&&!found.has(x.id)){
  if(!uuid.test(x.id))throw Error('勤務IDを確認してください')
  ops.push({kind:'追加',body:{id:eventId(x.id),...payload(x,title,key)}})
 }
 return ops.sort((a,b)=>(a.body||a.before).start.dateTime.localeCompare((b.body||b.before).start.dateTime))
}
export function describe(e){
 return jst(e.start.dateTime).replace('T',' ')+'〜'+jst(e.end.dateTime).slice(11)
}
export function api(token,fetcher=fetch){
 async function call(path,method='GET',body,etag){
  const headers={Authorization:'Bearer '+token}
  if(body)headers['Content-Type']='application/json'
  if(etag)headers['If-Match']=etag
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000)
  try{
   const res=await fetcher(root+path,{method,headers,body:body?JSON.stringify(body):undefined,cache:'no-store',credentials:'omit',redirect:'error',signal:controller.signal})
   if(res.ok)return res.status===204?{}:await res.json()
   const messages={401:'認証期限が切れました。再接続してください。',403:'権限またはAPI設定を確認し、時間をおいて再試行してください。',404:'対象が見つかりません。接続アカウントとカレンダーIDを確認してください。',409:'予定のIDが競合しました。差分を再確認してください。',410:'予定が既に削除されています。再確認してください。',412:'Google側の変更を検出しました。差分を再確認してください。',429:'利用制限に達しました。時間をおいて再試行してください。'}
   throw Object.assign(Error(messages[res.status]||'Google API エラー '+res.status),{status:res.status})
  }catch(e){if(e.status)throw e;throw Error('通信できませんでした。オンラインに戻ってから再確認してください。')}
  finally{clearTimeout(timer)}
 }
 return {
  create:key=>call('','POST',calendarBody(key)),
  async open(id,key){
   if(!validCalendar(id))throw Error('専用カレンダーIDを確認してください')
   const base='/'+encodeURIComponent(id),cal=await call(base)
   if(cal.id!==id)throw Error('同期先が一致しません')
   const owner=verifyCalendar(cal,key),path=base+'/events'
   return {key:owner,
    async list(){
     const params=new URLSearchParams({privateExtendedProperty:'koyomi='+owner,maxResults:'2500',showDeleted:'false',fields:'nextPageToken,items(id,etag,summary,status,start,end,extendedProperties,recurrence,recurringEventId,attendees(id))'})
     const events=[]
     do{
      const data=await call(path+'?'+params)
      events.push(...(data.items||[]))
      if(!data.nextPageToken)break
      params.set('pageToken',data.nextPageToken)
     }while(true)
     return events
    },
    async apply(op){
     if(op.kind==='追加'){
      const original=op.body
      if(!mine(original,owner))throw Error('追加対象が不正です')
      // A deleted Google event can retain its ID. Reuse a suffix only for tombstones.
      for(let gen=0;gen<20;gen++){
       const id=original.id+(gen?'g'+gen:'')
       try{return await call(path,'POST',{...original,id})}
       catch(err){
        if(err.status!==409)throw err
        let current
        try{current=await call(path+'/'+id)}catch(e){if(e.status===410)continue;throw e}
        if(current.status==='cancelled')continue
        if(mine(current,owner)&&current.id===id&&current.summary===original.summary&&['start','end'].every(k=>Date.parse(current[k].dateTime)===Date.parse(original[k].dateTime)))return current
        throw err
       }
      }
      throw Error('予定IDを再利用できませんでした')
     }
     const e=op.before
     if(!e?.etag||!mine(e,owner))throw Error('この予定は変更できません')
     if(op.kind==='削除')return call(path+'/'+e.id,'DELETE',undefined,e.etag)
     if(op.kind!=='変更'||!mine({...op.body,id:e.id},owner))throw Error('変更内容が不正です')
     return call(path+'/'+e.id,'PATCH',op.body,e.etag)
    }
   }
  }
 }
}
export function ics(shifts,m,title){
 const stamp=new Date().toISOString().replace(/[-:]/g,'').split('.')[0]+'Z'
 const escape=s=>s.replace(/([\\;,])/g,'\\$1').replace(/[\r\n]+/g,'\\n')
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Koyomi//Shifts//JA','CALSCALE:GREGORIAN']
 for(const x of shifts.filter(x=>x.date.startsWith(m))){
  const utc=k=>new Date(time(x,k).dateTime).toISOString().replace(/[-:]/g,'').split('.')[0]+'Z'
  lines.push('BEGIN:VEVENT','UID:'+x.id+'@koyomi.local','DTSTAMP:'+stamp,'DTSTART:'+utc('start'),'DTEND:'+utc('end'),'SUMMARY:'+escape(title),'END:VEVENT')
 }
 lines.push('END:VCALENDAR')
 return lines.map(line=>{
  let out='',n=0
  for(const c of line){const len=new TextEncoder().encode(c).length;if(n+len>75){out+='\r\n ';n=1}out+=c;n+=len}
  return out
 }).join('\r\n')+'\r\n'
}
