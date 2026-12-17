import {test} from 'node:test'
import assert from 'node:assert/strict'
import {defaults,validate,paid,report,annual,payday,period} from './core.js'
const t=(start,end,rest=0)=>({start,end,rest})
function sample(){
 const s=defaults()
 s.shifts=[{date:'2026-12-15',id:'a'.repeat(36),plan:t('11:00','14:30'),actual:t('11:00','14:45'),confirmed:true},
 {date:'2026-12-15',id:'b'.repeat(36),plan:t('18:00','21:00'),confirmed:false}]
 return validate(s)
}
test('実績優先・同日2件・円未満',()=>{
 const r=report('2026-12',sample(),'2026-12-15T16:00')
 assert.deepEqual([r.total,r.done,r.left,r.days,r.time,r.total-r.plan],[7492.5,4162.5,3330,1,405,277.5])
})
test('支給日・祝日・年末年始',()=>{
 const s=defaults()
 assert.equal(payday('2026-12',s),'2027-01-08')
 s.pay=11;assert.equal(payday('2027-01',s),'2027-02-10')
 s.pay=1;assert.equal(payday('2026-12',s),'2026-12-30')
 s.cut=20;assert.equal(period('2026-12-21',s),'2027-01')
})
test('年越しと確定額',()=>{
 const s=sample();s.slips['2026-12']={date:'2027-01-08',gross:8000,net:7300}
 assert.equal(annual(2026,false,s)[11].value,8000)
 assert.equal(annual(2026,true,s)[11].value,0)
 assert.equal(annual(2027,true,s)[0].net,7300)
})
test('時給変更・割増',()=>{
 const s=sample();s.rates.push({date:'2026-12-16',value:1200})
 assert.equal(report('2026-12',s).total,7492.5)
 s.shifts[1].date='2026-12-16';s.extra=25;s.limit=120
 assert.equal(report('2026-12',s).total,4162.5+1110*1.75*.25+3900)
})
test('休憩と丸め',()=>{
 const s=defaults(),v=t('11:06','14:35',15)
 assert.equal(paid(v,s),194);s.unit=15;s.round='floor';assert.equal(paid(v,s),180)
 s.round='ceil';assert.equal(paid(v,s),195);s.target='clock';s.round='floor';assert.equal(paid(v,s),195)
})
test('予定または実績が重複したら拒否',()=>{
 const s=sample();s.shifts[1].plan.start='14:35';assert.throws(()=>validate(s))
 s.shifts[1].plan.start='14:45';validate(s)
 s.shifts[1].plan.rest=600;assert.throws(()=>validate(s))
})
test('復元時の不正入力',()=>{
 assert.throws(()=>validate({}));const s=sample();s.shifts[0].date='2026-02-30';assert.throws(()=>validate(s))
})
