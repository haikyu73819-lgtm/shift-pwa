import {test} from 'node:test'
import assert from 'node:assert/strict'
import {api,calendarBody,planSync,verifyCalendar,snapshot,ics} from './calendar.js'
const id='test@group.calendar.google.com',key=crypto.randomUUID(),cal={id,...calendarBody(key)}
const shift={id:crypto.randomUUID(),date:'2030-01-31',plan:{start:'10:00',end:'13:00',rest:15},actual:{start:'10:10',end:'12:59'},salary:123456}
const plan=(xs,es,m='2030-01')=>planSync(xs,m,'バイト',key,es)
const op=plan([shift],[])[0],event={...op.body,etag:'"1"'}
function fixture(handler){
 return api('fake',async (url,options)=>{
  const path=new URL(url)
  assert.equal(path.origin,'https://www.googleapis.com')
  assert.equal(options.headers.Authorization,'Bearer fake')
  const result=path.pathname.endsWith('google.com')?cal:handler(path,options)
  return typeof result==='number'?new Response(null,{status:result}):Response.json(result)
 }).open(id,key)
}
test('専用カレンダーだけに限定',async()=>{
 assert.equal(verifyCalendar(cal,key),key)
 assert.throws(()=>verifyCalendar({...cal,id:'primary'},key))
 assert.throws(()=>verifyCalendar({...cal,description:'バイト'},key))
 assert.throws(()=>verifyCalendar(cal,crypto.randomUUID()))
 await assert.rejects(api('test').open('primary'))
})
test('予定の時刻のみ、日本時間、決定的なイベントID',()=>{
 assert.equal(event.start.dateTime,'2030-01-31T10:00:00+09:00')
 assert.match(event.id,/^[a-v0-9]{5,1024}$/)
 assert.deepEqual(op,plan([shift],[])[0])
 assert.doesNotMatch(JSON.stringify(op),/10:10|12:59|123456|rest|salary|actual/)
 assert.equal(plan([shift],[event]).length,0)
 assert.equal(plan([shift],[{...event,start:{dateTime:'2030-01-31T01:00:00Z'}}]).length,0)
})
test('同じ月の手動予定・別月・別アプリの予定は削除しない',()=>{
 assert.equal(plan([],[{...event,id:'unrelated'}, {...event,extendedProperties:{}}, {id:'other'}]).length,0)
 assert.equal(plan([],[event],'2030-02').length,0)
 assert.equal(plan([],[event])[0].kind,'削除')
 assert.throws(()=>plan([],[{...event,attendees:[{}]}]))
})
test('日付の月越しは新旧どちらの月からも同じ1件の変更',()=>{
 const moved={...shift,date:'2030-02-01'}
 for(const m of ['2030-01','2030-02'])assert.deepEqual(plan([moved],[event],m).map(x=>x.kind),['変更'])
 assert.notEqual(snapshot([shift],'2030-01','a'),snapshot([shift],'2030-01','b'))
 assert.equal(snapshot([shift],'2030-01','a'),snapshot([{...shift,actual:null}],'2030-01','a'))
})
test('一覧のページ送りとアプリ固有の識別子',async()=>{
 const service=await fixture(url=>{
  assert.equal(url.searchParams.get('privateExtendedProperty'),'koyomi='+key)
  return url.searchParams.get('pageToken')?{items:[event]}:{nextPageToken:'token'}
 })
 assert.deepEqual(await service.list(),[event])
})
test('変更・削除時には確認時のETagを送る。外部での変更は上書きしない',async()=>{
 const verbs=[]
 const service=await fixture((url,o)=>{
  assert.ok(url.pathname.endsWith(event.id));assert.equal(o.headers['If-Match'],event.etag)
  verbs.push(o.method);return o.method==='PATCH'?412:204
 })
 await assert.rejects(service.apply(plan([shift],[{...event,summary:'別の名前'}])[0]),{status:412})
 await service.apply(plan([],[event])[0])
 assert.deepEqual(verbs,['PATCH','DELETE'])
})
test('登録直後に通信が途切れても409で既存予定を照合',async()=>{
 let calls=0
 const service=await fixture((url,o)=>{calls++;return o.method==='POST'?409:event})
 assert.deepEqual(await service.apply(op),event);assert.equal(calls,2)
 const different=await fixture((url,o)=>o.method==='POST'?409:{...event,extendedProperties:{}})
 await assert.rejects(different.apply(op),{status:409})
})
test('削除済みIDの再登録と認証期限切れ',async()=>{
 const service=await fixture((url,o)=>o.method==='POST'?(JSON.parse(o.body).id===event.id?409:JSON.parse(o.body)):410)
 const restored=await service.apply(op)
 assert.equal(restored.id,event.id+'g1')
 assert.equal(plan([shift],[{...restored,etag:'a'}]).length,0)
 const expired=await fixture(()=>401);await assert.rejects(expired.list(),{status:401})
})
test('ICSはUTCで出力し改行挿入を防ぐ',()=>{
 const text=ics([shift],'2030-01','勤務\n予定,店')
 assert.match(text,/DTSTART:20300131T010000Z/)
 assert.ok(text.includes('勤務\\n予定\\,店'))
 assert.doesNotMatch(text,/123456/)
})
