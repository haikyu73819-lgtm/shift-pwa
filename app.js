const $=s=>document.querySelector(s),names=['シフト','給与','年間集計','設定'],paths=['M4 5H20V21H4Z M8 3V7M16 3V7M4 10H20M8 15H11','M7 4L12 11L17 4M12 11V21M7 12H17M7 16H17','M4 20V13M12 20V4M20 20V9','M3 7H8M12 7H21M3 17H13M17 17H21M8 5H12V9H8ZM13 15H17V19H13Z']

import {defaults,validate,jst,pad,offset,month,weekday,period,report,annual,raw,end} from './core.js'
import {track,payrollPanel,download} from './payroll.js'
import {openSync,status as syncStatus} from './connect.js'
import {importer} from './import.js'
import {createCloud} from './cloud.js'
import {outgoing} from './send.js'
import {holidays} from './holidays.js'
const dialog=$('dialog'),media=matchMedia('(prefers-color-scheme:dark)'),reduce=matchMedia('(prefers-reduced-motion:reduce)')
let db,s,tab=0,today=jst().slice(0,10),ym=today.slice(0,7),year=+ym.slice(0,4),basis=false,net=false,timer,busy=false
const yen=v=>v==null?'未登録':'¥'+Math.round(v).toLocaleString('ja-JP')
const hours=n=>Math.floor(n/60)+'時間'+(n%60?n%60+'分':'')
const diff=n=>(n<0?'−':n>0?'＋':'')+yen(Math.abs(n))
const stamp=d=>+d.slice(5,7)+'月'+ +d.slice(8)+'日（'+'日月火水木金土'[weekday(d)]+'）'
const range=t=>t.start+' – '+t.end
const btn=(a,label,c='')=>'<button type="button" data-do="'+a+'" class="'+c+'">'+label+'</button>'
const row=(a,b)=>'<div class="row"><span>'+a+'</span><b>'+b+'</b></div>'
const big=n=>'<strong data-amount="'+n+'">'+yen(n).slice(1)+'</strong>'
const field=(a,label,v,type='number',attrs='required min="0"')=>'<label>'+label+'<input name="'+a+'" type="'+type+'" value="'+v+'" '+attrs+'></label>'
const select=(a,label,v,opts)=>'<label>'+label+'<select name="'+a+'">'+opts.map(([k,n])=>'<option value="'+k+'" '+(k==v?'selected':'')+'>'+n+'</option>').join('')+'</select></label>'
function notice(msg){clearTimeout(timer);$('aside').textContent=msg;timer=setTimeout(()=>$('aside').textContent='',3600)}
function popup(title,content,submit,label='保存'){
 dialog.innerHTML='<form><header><h2>'+title+'</h2>'+btn('close','閉じる')+'</header>'+content+'<div role=alert></div>'+(submit?'<button class="solid full">'+label+'</button>':'')+'</form>'
 if(!dialog.open)dialog.showModal()
 dialog.scrollTop=0
 $('form').onsubmit=async e=>{
  e.preventDefault()
  if(busy||!submit)return
  busy=true
  try{await submit(Object.fromEntries(new FormData(e.currentTarget)))}catch(err){$('dialog [role=alert]').textContent=err.message}finally{busy=false}
 }
}
function openDB(){
 return new Promise((resolve,reject)=>{
  const q=indexedDB.open('koyomi-shifts',1)
  q.onupgradeneeded=()=>q.result.createObjectStore('state')
  q.onerror=()=>reject(q.error)
  q.onsuccess=()=>{db=q.result;const r=db.transaction('state').objectStore('state').get('main')
   r.onsuccess=()=>resolve(validate(r.result??defaults()));r.onerror=()=>reject(r.error)}
 })
}
const cloud=createCloud({
 role:'sender',
 plan:rows=>outgoing(s,rows),
 backup:()=>new Promise((resolve,reject)=>{
  const tx=db.transaction('state','readwrite'),store=tx.objectStore('state'),r=store.get('beforeCloud')
  r.onsuccess=()=>{if(!r.result)store.put(s,'beforeCloud')}
  tx.oncomplete=resolve;tx.onabort=()=>reject(Error('backup'))
 })
})
async function save(change,msg='保存しました',restoring=false){
 if(restoring)cloud.pause()
 const draft=structuredClone(s)
 const next=validate(change(draft)??draft)
 track(s,next,restoring)
 next.revision=s.revision+1
 await new Promise((resolve,reject)=>{
  const tx=db.transaction('state','readwrite'),store=tx.objectStore('state'),r=store.get('main')
  r.onsuccess=()=>{if((r.result?.revision??0)!==s.revision)tx.abort();else {
   if(r.result&&!r.result.phase4Backup)store.put(r.result,'beforePhase4')
   if(r.result&&restoring)store.put(r.result,'beforeRestore')
   next.phase4Backup=true;store.put(next,'main')
  }}
  tx.oncomplete=resolve
  tx.onabort=()=>reject(Error('保存できません。別画面の変更や空き容量を確認し、再読み込みしてください。'))
 })
 s=next;cloud.schedule();dialog.close();render(false);notice(msg)
}
const sorted=()=>[...s.shifts].sort((a,b)=>(a.date+a.plan.start).localeCompare(b.date+b.plan.start))
const at=d=>sorted().filter(x=>x.date===d)
const theme=()=>document.body.classList.toggle('dark',s.theme==='dark'||s.theme==='auto'&&media.matches)
media.onchange=()=>theme()
function head(title){return '<header>'+btn('prev','‹','arrow')+'<h1>'+title+'</h1>'+btn('next','›','arrow')+'</header>'}
function calendar(r){
 const now=jst(),next=sorted().find(x=>x.date+'T'+x.plan.start>now&&!x.actual)
 const count=+offset(ym,1,0).slice(-2),first=(weekday(ym+'-01')+6)%7
 let cells='<i></i>'.repeat(first)
 for(let i=1;i<=count;i++){
  const d=ym+'-'+pad(i),xs=at(d),x=xs[0],t=x&&(x.actual||x.plan)
  const cls=(x?(xs.every(a=>end(a)<=now)?'done':'plan'):holidays.has(d)||!weekday(d)?'sun':'')+(d===today?' today':'')
  cells+=btn('day:'+d,i+(t?'<span>'+t.start+'<br>'+t.end+'</span>':'')+(xs.length>1?'<em>+'+(xs.length-1)+'</em>':''),cls)
 }
 return '<div class=split><b class=logo>こよみ</b>'+'<div>'+btn('today','今月')+btn('scan','表を読み取る','pill')+'</div>'+'</div>'+head(ym.slice(0,4)+'年 '+ +ym.slice(5)+'月')+
 '<section class=summary data-do="tab:1"><div class=split><div><small>'+(s.cut===31?'今月':+ym.slice(5)+'月締め')+'の給与見込み　›</small>'+big(r.total)+'</div><div class=right><b>'+r.days+'日</b><br>'+hours(r.time)+'</div></div><div class=track><div style="width:'+(r.total?r.done/r.total*100:0)+'%"></div></div><div class="split sub"><span>勤務済み '+yen(r.done)+'</span>'+stamp(r.date)+' 支給</div></section>'+
 '<div class="split sub"><span>日付をタップして編集</span><span><i class=key></i>勤務済み<i class="key light"></i>予定</span></div>'+
 '<div class=cal>'+[...'月火水木金土日'].map(w=>'<small>'+w+'</small>').join('')+cells+'</div>'+
 '<div class=split><div><small>次の勤務</small><br>'+(next?btn('day:'+next.date,stamp(next.date)+' '+range(next.plan),'plain'):'予定なし')+'</div>'+btn('add:'+(ym===today.slice(0,7)?today:ym+'-01'),'＋ シフト','solid')+'</div>'+btn('sync','Google カレンダー　・　'+syncStatus(s.shifts,ym)+'　›','full syncLink')
}
function salary(r){
 const ratio=r.total?r.done/r.total:0
 return head(ym.replace('-','年 ')+'月')+'<section><div class=ring><svg viewBox="0 0 224 224" width=224 fill=none stroke-width=12><circle cx=112 cy=112 r=102 stroke="var(--b)"/><circle class=arc cx=112 cy=112 r=102 stroke="var(--a)" stroke-linecap="'+(ratio?'round':'butt')+'" pathLength=100 stroke-dasharray="100 100" stroke-dashoffset="'+(100-ratio*100)+'"/></svg><div><small>勤務済み</small>'+big(r.done)+'<small>月末見込み '+yen(r.total)+'</small></div></div>'+
 row('今後の予定分',yen(r.left))+row('予定のみで計算',yen(r.plan))+row('実績による増減',diff(r.total-r.plan)+' ・ '+(r.time-r.plannedTime)+'分')+row('勤務済みの時間',hours(r.worked))+row('月間実働（予定含む）',r.days+'日 ・ '+hours(r.time))+row('給与計算対象',hours(r.paidTime))+
 '<p class=sub>終了時刻を過ぎると勤務済みになります。実績未入力は予定で試算。円未満は表示時に四捨五入します。</p></section><section>'+
 row('支給日',r.date.slice(0,4)+'年'+stamp(r.date))+(+r.date.slice(0,4)>2027||+r.date.slice(0,4)<2000?'<p>祝日データの範囲外です。支給日をご確認ください。</p>':'')+
 row('確定支給額',yen(r.gross))+row('手取り額',yen(r.net))+btn('slip:'+ym,'給与明細を登録・修正','full pill')+btn('payExport','資金予定ノートへ連携','full solid')+'</section>'+
 '<h2>勤務の内訳</h2>'+r.rows.sort((a,b)=>a.date.localeCompare(b.date)).map(x=>btn('edit:'+x.id,stamp(x.date)+'　'+range(x.actual||x.plan)+'　'+(x.confirmed?'確認済':x.actual?'実績':'予定'),'entry')).join('')+(!r.days?'<small>この期間のシフトはありません。</small>':'')
}
function yearly(){
 const a=annual(year,basis,s),sum=k=>a.reduce((v,r)=>v+r[k],0),key=net?'net':'value',max=Math.max(1,...a.map(r=>r[key]))
 return head(year+'年')+'<div class=switch>'+['勤務月基準','支給日基準'].map((n,i)=>btn('basis:'+i,n,i===+basis?'on':'')).join('')+'</div><section><div class=split><small>年間の'+(net?'手取り（登録分）':'額面（見込み含む）')+'</small>'+btn('net',net?'額面へ':'手取りへ','pill')+'</div>'+
 (net&&!sum('count')?'<h2>未登録</h2>':big(sum(key)))+
 '<div class=bars>'+a.map((r,i)=>btn('detail:'+i,'<div class=bar style="height:'+Math.max(1,82*r[key]/max)+'%;animation-delay:'+i*45+'ms"><div style="height:'+(net?100:r.value?r.fixed/r.value*100:0)+'%"></div></div>'+(i+1))).join('')+'</div><small><i class=key></i>確定 '+(net?'':'<i class="key light"></i>見込み')+'　月をタップで内訳</small></section><section>'+
 row('確定額面',yen(sum('fixed')))+row('見込み分',yen(sum('value')-sum('fixed')))+row('手取り（登録分）',sum('count')?yen(sum('net')):'未登録')+row('勤務時間',hours(sum('time')))+row('勤務日数',sum('days')+'日')+'</section><small>明細のみの月には勤務時間・日数を加算しません。</small>'
}
function settings(){
 return '<header><h1>設定</h1><b class=logo>こよみ</b></header><section><h2>勤務と給与</h2>'+
 btn('prefs','計算方法・休憩・支給日　›','entry')+
 row('計算単位',s.unit+'分')+row('締め日 ／ 翌月支給',(s.cut===31?'末':s.cut)+'日 ／ '+s.pay+'日')+
 btn('rate','時給の適用履歴　›','entry')+s.rates.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(r=>row(r.date==='1900-01-01'?'初期時給':r.date+'〜',yen(r.value))).join('')+
 '</section><section><h2>シフト表</h2>'+btn('surname','名字の登録・変更　›','entry')+'</section><section><h2>勤務テンプレート</h2><small>シフトの編集画面で追加できます。</small>'+s.templates.map((t,i)=>row(range(t)+' ・ 休憩'+t.rest+'分',btn('remove:'+i,'削除'))).join('')+'</section>'+
 '<section><h2>外観</h2><div class=switch>'+['auto','light','dark'].map((v,i)=>btn('theme:'+v,['端末に合わせる','ライト','ダーク'][i],v===s.theme?'on':'')).join('')+'</div></section>'+
 '<section><h2>カレンダー連携</h2>'+row('Google カレンダー',syncStatus(s.shifts,ym))+btn('sync','同期・連携設定　›','entry')+'</section>'+
 '<section><h2>資金予定ノート</h2><pay-cloud></pay-cloud>'+btn('payExport','給与データ・書き出し履歴　›','entry')+'</section>'+
 '<section><h2>バックアップ</h2><p class=sub>同期した予定はGoogleにも保存されます。連携設定はバックアップに含まれません。機種変更やアプリ削除の前に書き出してください。ファイルは暗号化されません。</p>'+btn('export','バックアップを書き出す','solid full')+btn('restore','ファイルから復元','full pill')+btn('snapshot:beforePhase4','更新前の控えを書き出す','full')+btn('snapshot:beforeCloud','自動連携前の控えを書き出す','full')+btn('snapshot:beforeRestore','復元直前の控えを書き出す','full')+'<input hidden type=file id=file accept=".json,application/json"></section><footer>こよみ 4.1 ・ '+('serviceWorker' in navigator&&navigator.serviceWorker.controller?'オフライン準備済み':'オンラインで初期設定してください')+'</footer>'
}
function render(top=true){
 theme()
 const prev=$('strong')?.dataset.amount
 const bars=[...document.querySelectorAll('.bar')].map(b=>b.style.height)
 const arc=$('.arc')?.getAttribute('stroke-dashoffset')
 const progress=$('.track div')?.style.width
 $('nav').innerHTML=names.map((n,i)=>btn('tab:'+i,'<svg width=23 height=23 viewBox="0 0 24 24" fill=none stroke=currentColor stroke-width=1.8 stroke-linejoin=round stroke-linecap=round><path d="'+paths[i]+'"/></svg>'+n,i===tab?'on':'')).join('')
 const r=report(ym,s)
 $('article').innerHTML=[calendar,salary,yearly,settings][tab](r)
 if(top)scrollTo(0,0)
 if(!reduce.matches){
  const move=(el,prop,start,finish)=>{
   if(!el||start==null)return
   el.style.animation='none'
   el.animate([{[prop]:start},{[prop]:finish}],{duration:520,easing:'cubic-bezier(.3,0,.2,1)'})
  }
  document.querySelectorAll('.bar').forEach((el,i)=>move(el,'height',bars[i],el.style.height))
  move($('.arc'),'strokeDashoffset',arc,$('.arc')?.getAttribute('stroke-dashoffset'))
  move($('.track div'),'width',progress,$('.track div')?.style.width)
 }
 const el=$('strong[data-amount]')
 if(el&&!reduce.matches){
  const start=performance.now(),from=top&&!bars.length&&arc==null&&progress==null?0:Number(prev||0),to=+el.dataset.amount
  function frame(t){const p=Math.min(1,Math.max(0,(t-start)/(top?1160:500)))
   el.textContent=yen(from+(to-from)*p*p*(3-2*p)).slice(1)
   if(p<1&&el.isConnected)requestAnimationFrame(frame)}
  frame(start)
 }
}
const times=(prefix,t)=>'<div class=times>'+field(prefix+'start','開始',t.start,'time','required')+field(prefix+'end','終了',t.end,'time','required')+field(prefix+'rest','休憩（分）',t.rest)+'</div>'
const read=(f,p)=>({start:f[p+'start'],end:f[p+'end'],rest:+f[p+'rest']})
function edit(date,x){
 const t=x?.plan||s.templates[0]||{start:'11:00',end:'14:30',rest:s.rest}
 popup(x?'シフトを編集':'シフトを追加',field('date','勤務日',date,'date','required min="1900-01-01" max="9998-12-31"')+
 '<h3>予定</h3><div class=chips>'+s.templates.map((t,i)=>btn('use:'+i,range(t)+' / '+t.rest+'分','pill')).join('')+'</div>'+times('p',t)+
 '<label><input type=checkbox name=template> この予定をテンプレートに保存</label><hr><label><input type=checkbox name=actual '+(x?.actual?'checked':'')+'> 勤務実績を入力</label><fieldset '+(x?.actual?'':'disabled hidden')+'>'+times('a',x?.actual||t)+'<label><input type=checkbox name=confirmed '+(x?.confirmed?'checked':'')+'> 実績を確認済みにする</label><p id=delta></p></fieldset>'+
 (x?btn('delete:'+x.id,'このシフトを削除','danger full'):''),async f=>{
  const item={source:x?.source==='sheet'&&x.date===f.date?'sheet':'manual',id:x?.id||crypto.randomUUID(),date:f.date,plan:read(f,'p'),actual:f.actual?read(f,'a'):null,confirmed:!!f.confirmed}
  if(x?.actual&&!f.actual&&!confirm('保存済みの実績を消して予定に戻しますか？'))return
  const previous=ym
  try{
   ym=tab===1?period(f.date,s):f.date.slice(0,7)
   await save(d=>{d.shifts=d.shifts.filter(v=>v.id!==item.id);d.shifts.push(item)
    if(f.template&&!d.templates.some(v=>range(v)===range(item.plan)&&v.rest===item.plan.rest))d.templates.push(item.plan)})
  }catch(e){ym=previous;throw e}
 })
 const form=$('form'),fields=form.elements
 function update(e){
  if(e?.target===fields.actual){
   $('fieldset').disabled=$('fieldset').hidden=!fields.actual.checked
   if(!x?.actual&&fields.actual.checked)for(const k of ['start','end','rest'])fields['a'+k].value=fields['p'+k].value
  }
  const f=Object.fromEntries(new FormData(form))
  if(f.actual){const n=raw(read(f,'a'))-raw(read(f,'p'));$('#delta').textContent=Number.isFinite(n)?'予定との差　'+(n>0?'＋':'')+n+'分':''}
 }
 form.oninput=update;update()
}
function slip(m){
 const r=report(m,s)
 popup(m+' 勤務分',field('date','支給日',r.date,'date','required')+field('gross','確定支給額（円）',r.gross??'','number','min=0')+field('net','手取り（円）',r.net??'','number','min=0')+
 '<p class=sub>空欄は未登録です。登録した支給日は固定されます。</p>'+(s.slips[m]?btn('clear:'+m,'明細を削除して自動計算に戻す','danger'):''),f=>save(d=>{d.slips[m]={date:f.date,gross:f.gross===''?null:+f.gross,net:f.net===''?null:+f.net}}))
}
function prefs(){
 popup('給与計算',field('rest','標準休憩（分）',s.rest)+select('unit','時間単位',s.unit,[1,5,10,15,30].map(n=>[n,n+'分']))+
 select('round','丸め方',s.round,[['nearest','四捨五入'],['floor','切り捨て'],['ceil','切り上げ']])+select('target','丸める対象',s.target,[['duration','勤務ごとの休憩控除後'],['clock','開始と終了をそれぞれ']])+
 field('limit','1日の割増開始（分を超えた分）',s.limit,'number','required min=1 max=1440')+field('extra','時間外の割増率（%）',s.extra,'number','required min=0 max=500')+
 field('cut','締め日（末日は31）',s.cut,'number','required min=1 max=31')+field('pay','翌月の支給日',s.pay,'number','required min=1 max=31')+
 '<p class=sub>支給日は土日祝・銀行休業日を前倒し。変更すると過去の試算にも反映されます。確定明細は維持されます。</p>',f=>save(d=>{for(const k of ['rest','unit','limit','extra','cut','pay'])d[k]=+f[k];d.round=f.round;d.target=f.target}))
}
function rate(){
 popup('時給の変更',field('date','適用開始日',today,'date','required')+field('value','時給（円）','','number','required min=1 max=100000')+
 '<p class=sub>同じ開始日で保存すると金額を修正します。</p>'+s.rates.map((r,i)=>row((i?r.date:'初期')+'　'+yen(r.value),btn('setrate:'+i,'修正')+(i?btn('delrate:'+i,'削除'):''))).join(''),f=>save(d=>{d.rates=d.rates.filter(r=>r.date!==f.date);d.rates.push({date:f.date,value:+f.value});d.rates.sort((a,b)=>a.date.localeCompare(b.date))}))
}
function restore(){
 const file=$('#file')
 file.onchange=async()=>{
  if(!file.files.length)return
  try{
   const data=validate(JSON.parse(await file.files[0].text()))
   popup('復元の確認',row('現在のシフト',s.shifts.length+'件')+row('復元するシフト',data.shifts.length+'件')+row('明細',Object.keys(data.slips).length+'件')+'<p>現在の全データを置き換えます。先にバックアップしてください。</p>',()=>save(()=>data,'復元しました',true),'置き換えて復元')
  }catch{notice('復元できません。こよみのバックアップを確認してください。')}
  file.value=''
 }
 file.click()
}
document.addEventListener('click',async e=>{
 const target=e.target.closest('[data-do]')
 if(!target||busy)return
 const [a,v]=target.dataset.do.split(':')
 try{
 switch(a){
 case 'close':dialog.close();break
 case 'tab':tab=+v;render();break
 case 'prev':case 'next':{
  const n=a==='prev'?-1:1
  if(tab===2)year=Math.max(1901,Math.min(9997,year+n))
  else{const m=month(ym,n);if(m>='1901'&&m<'9998')ym=m}
  render();break}
 case 'payExport':payrollPanel(s,ym,popup,save);break
 case 'snapshot':{
  const req=db.transaction('state').objectStore('state').get(v)
  req.onsuccess=()=>req.result?download(JSON.stringify(req.result),'koyomi-'+v+'.json'):notice('まだ控えがありません')
  break
 }
 case 'sync':openSync({shifts:s.shifts,month:ym,popup,render,isCurrent:()=>new Promise(resolve=>{
   const q=db.transaction('state').objectStore('state').get('main')
   q.onsuccess=()=>resolve((q.result?.revision??0)===s.revision)
   q.onerror=()=>resolve(false)
  })});break
 case 'scan':importer({s,ym,popup,save,finish:(m,rows)=>{
   ym=m;render(false)
   if(!reduce.matches)rows.forEach(({date},i)=>document.querySelector('[data-do="day:'+date+'"]')?.animate([{transform:'scale(.8)',opacity:.3},{transform:'scale(1)',opacity:1}],{duration:310,delay:i*46,fill:'backwards'}))
  }});break
 case 'surname':popup('読み取り設定','<label>名字<input name=surname maxlength=32 autocomplete=off></label><p class=sub>名字が一意に一致した列を選択します。空欄で手動選択に戻ります。</p>',f=>save(d=>{d.surname=f.surname.trim()}));$('form').elements.surname.value=s.surname||'';break
 case 'today':ym=today.slice(0,7);render();break
 case 'day':{
  const xs=at(v)
  if(!xs.length)edit(v)
  else popup(stamp(v),xs.map(x=>btn('edit:'+x.id,'予定　'+range(x.plan)+'<br>'+(x.actual?'実績　'+range(x.actual):'実績未入力')+'　›','entry')).join('')+btn('add:'+v,'＋ 同じ日に追加','pill full'))
  break}
 case 'add':edit(v);break
 case 'edit':{const x=s.shifts.find(i=>i.id===v);edit(x.date,x);break}
 case 'delete':if(confirm('予定と実績を削除しますか？'))await save(d=>{d.shifts=d.shifts.filter(x=>x.id!==v)},'削除しました');break
 case 'use':for(const k of ['start','end','rest'])$('form').elements['p'+k].value=s.templates[v][k];$('form').dispatchEvent(new Event('input'));break
 case 'remove':await save(d=>{d.templates.splice(+v,1)});break
 case 'slip':slip(v);break
 case 'clear':if(confirm('この明細を削除しますか？'))await save(d=>{delete d.slips[v]});break
 case 'basis':basis=!!+v;render();break
 case 'net':net=!net;render();break
 case 'detail':{
  const r=annual(year,basis,s)[+v]
  popup(r.m+(basis?' 支給':' 勤務'),r.items.map(i=>btn('slip:'+i.m,i.m+' 勤務分　'+(net?yen(i.net):yen(i.amount))+'　›','entry')).join('')||'対象なし');break}
 case 'theme':await save(d=>{d.theme=v});break
 case 'prefs':prefs();break
 case 'rate':rate();break
 case 'setrate':$('form').elements.date.value=s.rates[v].date;$('form').elements.value.value=s.rates[v].value;break
 case 'delrate':if(confirm('この時給履歴を削除し、再計算しますか？'))await save(d=>{d.rates.splice(+v,1)});break
 case 'export':{
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([JSON.stringify(s)],{type:'application/json'}));a.download='koyomi-'+today+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);break}
 case 'restore':restore()
 }
 }catch(err){notice(err.message)}
})
try{
 s=await openDB();render();cloud.start()
 let last=jst()
 function refresh(){if(!dialog.open&&last!==jst()){const now=jst(),changed=today!==now.slice(0,10)||s.shifts.some(x=>[end(x),x.date+'T'+x.plan.start].some(v=>v>=last&&v<=now));last=now;today=now.slice(0,10);if(changed)render(false)}}
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});setInterval(refresh,30000)
 if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>notice('オフライン準備に失敗しました'))
}catch(err){$('article').textContent='起動できません。データを消さず再読み込みしてください。 '+err.message}
