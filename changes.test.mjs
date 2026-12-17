import test from 'node:test'
import assert from 'node:assert/strict'
import {defaults,validate} from './core.js'
import {applyBatch,compare} from './changes.js'

const date='2030-04-02',plan={start:'09:00',end:'12:00',rest:0}
const row={date,plan},off={date,plan:null}
function setup(){
 const s=defaults()
 applyBatch(s,[structuredClone(row)])
 return validate(s)
}
test('読み直しで同一予定は追加されない',()=>{
 const s=setup()
 assert.equal(compare(s.shifts,row).kind,'登録済み')
 assert.throws(()=>applyBatch(s,[row]))
 assert.equal(s.shifts.length,1)
})
test('変更しても実績・確認状態・IDが残る',()=>{
 const s=setup(),x=s.shifts[0],id=x.id
 x.actual={...plan,end:'12:45',rest:15};x.confirmed=true
 applyBatch(s,[{date,plan:{...plan,end:'12:30'}}])
 validate(s)
 assert.equal(x.id,id);assert.equal(x.plan.end,'12:30')
 assert.deepEqual(x.actual,{...plan,end:'12:45',rest:15});assert.equal(x.confirmed,true)
 assert.equal(compare(s.shifts,off).kind,'実績を保護')
 assert.throws(()=>applyBatch(s,[{...off,allowDelete:true}]))
})
test('休みを明示的に選んだときだけ削除可能',()=>{
 const s=setup()
 assert.equal(compare(s.shifts,{...off,unread:true}).kind,'要確認')
 assert.throws(()=>applyBatch(s,[off]))
 applyBatch(s,[{...off,allowDelete:true}])
 assert.equal(s.shifts.length,0)
})
test('手動勤務と競合する変更を防止',()=>{
 const s=setup();delete s.shifts[0].source
 assert.equal(compare(s.shifts,off).kind,'休み')
 assert.equal(compare(s.shifts,row).kind,'登録済み')
 assert.equal(compare(s.shifts,{date,plan:{...plan,end:'13:00'}}).kind,'競合')
 applyBatch(s,[{date,plan:{...plan,start:'13:00',end:'17:00'}}])
 validate(s);assert.equal(s.shifts.length,2)
})
test('誤った時刻と二重取り込みを拒否',()=>{
 assert.equal(compare([],{date,plan:{...plan,start:'15:00'}}).kind,'入力エラー')
 const s=setup();s.shifts.push({...s.shifts[0],id:crypto.randomUUID(),plan:{...plan,start:'13:00',end:'16:00'}})
 assert.throws(()=>validate(s))
})
