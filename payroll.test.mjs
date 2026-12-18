import {test} from 'node:test'
import assert from 'node:assert/strict'
import {defaults,validate} from './core.js'
import {exchange,track} from './payroll.js'
const m='2026-12'
const row=s=>exchange(s,[m]).payrolls[0]
function edit(s,fn,restore=false){
 const d=structuredClone(s);fn(d);track(s,d,restore);return validate(d)
}
test('export only the salary, never personal fields, keep revisions stable until a change',()=>{
 let s=edit(defaults(),d=>{
  d.surname='架空'
  d.shifts=[{date:m+'-04',plan:{start:'11:00',end:'14:30',rest:0},confirmed:false,id:crypto.randomUUID()}]
 })
 assert.equal(row(s).estimatedGross,3885);assert.equal(row(s).payDate,'2027-01-08')
 assert.doesNotMatch(JSON.stringify(row(s)),/架空|11:00|shifts|surname|actual/)
 const v=row(s).revision
 s=edit(s,d=>d.theme='dark');assert.equal(row(s).revision,v)
 s=edit(s,d=>d.shifts[0].actual={start:'11:00',end:'14:45',rest:0})
 assert.equal(row(s).estimatedGross,4163);assert.equal(row(s).revision,v+1)
 s=edit(s,d=>d.slips[m]={gross:4163,net:4000,date:'2027-01-08'})
 assert.equal(row(s).netPay,4000);assert.equal(row(s).status,'net_confirmed')
 s=edit(s,d=>{d.shifts=[];d.slips={}})
 assert.equal(row(s).status,'cancelled')
 const restored=edit(s,()=>{},true)
 assert.ok(row(restored).restored);assert.ok(row(restored).revision>row(s).revision)
})
