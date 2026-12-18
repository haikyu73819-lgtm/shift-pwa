import {test} from 'node:test'
import assert from 'node:assert/strict'
import {defaults} from './core.js'
import {config} from './cloud.js'
import {outgoing} from './send.js'
import {track} from './payroll.js'
const m='2026-12',day='2026-12-18'
const state=()=>{const s=defaults();s.surname='秘密';s.slips[m]={gross:12000,net:11000,date:'2027-01-08'};track(defaults(),s);return s}
test('read only public Firebase options, reject secrets or custom auth endpoints',()=>{
 const options={projectId:'example-41',apiKey:'AIza'+'z'.repeat(35),appId:'1:123456:web:a56',authDomain:'evil.test'}
 assert.equal(config(JSON.stringify(options)).authDomain,'example-41.firebaseapp.com')
 assert.throws(()=>config(JSON.stringify({...options,private_key:'abc'})))
 assert.throws(()=>config('{}'))
})
test('cloud exports minimal rows, never overwrites newer or conflicting versions',()=>{
 const s=state(),rows=outgoing(s,[],day).write
 assert.equal(rows[0].netPay,11000)
 assert.doesNotMatch(JSON.stringify(rows),/秘密|surname|rates|shifts|templates/)
 assert.equal(outgoing(s,rows,day).write,null)
 for(const revision of [1,99]){
   const plan=outgoing(s,[{...rows[0],revision,netPay:555}],day)
   assert.equal(plan.write,null);assert.match(plan.summary,/競合 1/)
 }
 assert.throws(()=>outgoing(s,rows.concat(rows),day))
})
test('absence never deletes. Only a tracked removal issues cancellation',()=>{
 const s=state(),rows=outgoing(s,[],day).write
 assert.equal(outgoing(defaults(),rows,day).write,null)
 const next=structuredClone(s);next.slips={};track(s,next)
 assert.equal(outgoing(next,rows,day).write[0].status,'cancelled')
 assert.equal(outgoing(next,[],day).write,null)
 assert.equal(outgoing(s,[],'2027-02-01').write,null)
})
import {ownerRules} from './cloud.js'
test('owner rules require verified provider and owner path without list or delete',()=>{
 const rules=ownerRules('sample123')
 assert.match(rules,/request.auth.uid == 'sample123'/)
 assert.match(rules,/userId == request.auth.uid/)
 assert.match(rules,/sign_in_provider == 'google.com'/)
 assert.doesNotMatch(rules,/allow (list|read|write|delete)/)
 assert.throws(()=>ownerRules("evil'"))
})
