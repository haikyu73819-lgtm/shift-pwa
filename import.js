import {pixels,detect,crop,canvasOf,readCell,point,findName} from './vision.js'
import {compare,applyBatch} from './changes.js'
import {pad,offset,raw} from './core.js'
const $=s=>document.querySelector(s)
const button=(id,label,cls='pill')=>'<button type=button id="'+id+'" class="'+cls+'">'+label+'</button>'
const show=t=>t?t.start+'〜'+t.end+'（休'+t.rest+'分）':'休み'

async function loadImage(file){
 const url=URL.createObjectURL(file),image=new Image()
 try{
  image.src=url;await image.decode()
  const c=document.createElement('canvas'),scale=Math.min(1,2300/Math.max(image.width,image.height))
  c.width=Math.round(image.width*scale);c.height=Math.round(image.height*scale)
  const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(image,0,0,c.width,c.height)
  return c
 }finally{URL.revokeObjectURL(url)}
}
export function importer({s,ym,popup,save,finish}){
 const dialog=$('dialog')
 let photo,img,pts,cols,days,m,col=-1,corner=-1,session=0,name,active=true
 let left=0,right=0,guess
 function selected(){
  return [0,1].flatMap(v=>[point(pts,(col+left)/cols,v),point(pts,(col+1+right)/cols,v)])
 }
 dialog.classList.add('importer')
 dialog.addEventListener('close',()=>{
  active=false;session++;dialog.classList.remove('importer')
  if(!dialog.open)dialog.replaceChildren()
  photo=img=null
 },{once:true})
 popup('シフト表を読み取る','<p class=sub>写真は端末内だけで処理します。氏名欄のない写真でも列を選べます。</p>'+
 '<label>勤務月<input id=month type=month required value="'+ym+'"></label><label>人数（従業員の列数）<input type=number min=1 max=40 id=cols required value="'+(s.columns||14)+'"></label>'+
 '<label>名字（任意・この端末に保存）<input id=surname maxlength=32 autocomplete=off></label>'+
 '<label class=pick>写真を選択<input id=photo required type=file accept="image/*"></label><p id=status role=status></p>',async()=>{
  m=$('#month').value;cols=+$('#cols').value;name=$('#surname').value.trim()
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)||m<'1901'||m>='9998')throw Error('年月を確認してください')
  days=+offset(m,1,0).slice(-2)
  const file=$('#photo').files[0]
  if(!file)return
  $('#status').textContent='罫線を探しています…'
  try{photo=await loadImage(file)}catch{throw Error('写真を開けません。JPEGまたはPNGをお試しください。')}
  if(!active)return
  img=pixels(photo);pts=detect(img,days)
  const auto=!!pts
  pts??=[[img.w*.06,img.h*.1],[img.w*.99,img.h*.1],[img.w*.06,img.h*.97],[img.w*.99,img.h*.97]]
  guess=auto?estimateColumns(img,pts,days):null
  if(guess&&cols===(s.columns||14))cols=guess
  grid(auto)
 },'写真を解析')
 $('#surname').value=s.surname||''
 function grid(auto=true){
  const token=++session
  corner=-1
  popup('自分の列を選択','<div class=split><b>'+m+' ・ '+days+'日分</b>'+button('reset','写真を変更')+'</div>'+
   '<p class=sub>日付・名字を除く勤務欄に枠を合わせ、写真の列をタップしてください。</p>'+
   '<div class=zoom><canvas id=grid></canvas></div><p id=hint role=status></p>'+
   '<label>人数（従業員の列数）'+(guess?' ・ 写真からの推定 '+guess+'人':' ・ 推定できません。人数を確認してください')+'<select id=staffCount>'+Array.from({length:40},(_,i)=>'<option>'+(i+1)+'</option>').join('')+'</select></label>'+
   '<label>左から<select id=column><option value="-1">列を選択</option>'+Array.from({length:cols},(_,i)=>'<option value="'+i+'">'+(i+1)+' 列目</option>').join('')+'</select></label>'+
   '<details id=edges><summary>オレンジ枠の微調整</summary>'+['枠全体','左端','右端'].map((label,i)=>'<div class=split>'+label+button('less'+i,'←')+button('more'+i,'→')+'</div>').join('')+button('restore','調整を戻す')+'</details>'+
   '<div class=split>'+button('zoom','拡大')+(name?button('search','名字で再検索'):'')+'</div>'+
   '<details '+(!auto?'open':'')+'><summary>表の四隅を調整</summary><p class=sub>角を選び、写真の正しい位置をタップします。矢印で微調整できます。</p><div class=adjust>'+['左上','右上','左下','右下','列選択'].map((v,i)=>button('corner'+i,v,'')).join('')+'</div><div class=adjust>'+['←','↑','↓','→'].map((v,i)=>button('step'+i,v,'pill')).join('')+'</div></details>'+
   '<p class=sub>1日から月末までの行と、選んだ列を確認してください。</p>',()=>{
    if(col<0||col>=cols)throw Error('対象の列を指定してください')
    if(pts[1][0]<=pts[0][0]||pts[3][0]<=pts[2][0]||pts[2][1]<=pts[0][1]||pts[3][1]<=pts[1][1])throw Error('四隅の位置を確認してください')
    session++;review()
   },'この列を読み取る')
  const c=$('#grid'),ctx=c.getContext('2d'),hint=$('#hint'),sel=$('#column')
  $('#staffCount').value=cols
  $('#staffCount').onchange=e=>{
   cols=+e.target.value;col=-1;left=right=0
   grid(auto)
  }
  function adjust(i,d){
   const l=left+(i===2?0:d),r=right+(i===1?0:d)
   if(col+l<0||col+1+r>cols||1+r-l<.3||1+r-l>2)return
   left=l;right=r;corner=-1;manual()
  }
  for(let i=0;i<3;i++){
   $('#less'+i).onclick=()=>adjust(i,-.025)
   $('#more'+i).onclick=()=>adjust(i,.025)
  }
  $('#restore').onclick=()=>{left=right=0;manual()}
  c.width=img.w;c.height=img.h
  $('#reset').onclick=()=>{dialog.close();setTimeout(()=>importer({s,ym:m,popup,save,finish}),0)}
  function draw(){
   ctx.drawImage(photo,0,0);sel.value=col;$("#edges").hidden=col<0
   const line=(a,b)=>{ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke()}
   ctx.lineWidth=Math.max(1,img.w/1100);ctx.strokeStyle='#3f78ffad'
   for(let i=0;i<=cols;i++)line(point(pts,i/cols,0),point(pts,i/cols,1))
   for(let i=0;i<=days;i++)line(point(pts,0,i/days),point(pts,1,i/days))
   if(col>=0){
    ctx.beginPath()
    const bounds=selected()
    for(const i of [0,1,3,2])ctx.lineTo(...bounds[i])
    ctx.closePath();ctx.fillStyle='#ffbb0044';ctx.fill();ctx.strokeStyle='#ff9200';ctx.lineWidth=img.w/250;ctx.stroke()
   }
   pts.forEach(([x,y],i)=>{ctx.fillStyle=corner===i?'#ff6200':'#3456ff';ctx.beginPath();ctx.arc(x,y,img.w/85,0,7);ctx.fill()})
   for(let i=0;i<5;i++)$('#corner'+i).className=(i===corner||i===4&&corner<0)?'solid':''
  }
  function manual(){session++;hint.textContent=corner<0?'選んだ列をオレンジで表示します。':'調整中 ・ 終わったら「列選択」をタップ';draw()}
  c.onclick=e=>{
   const box=c.getBoundingClientRect(),x=(e.clientX-box.left)*c.width/box.width,y=(e.clientY-box.top)*c.height/box.height
   if(corner>=0)pts[corner]=[x,y]
   else{
    const v=Math.max(0,Math.min(1,(y-pts[0][1])/(pts[2][1]-pts[0][1]))),l=point(pts,0,v)[0],r=point(pts,1,v)[0]
    left=right=0;col=Math.floor((x-l)*cols/(r-l));if(col<0||col>=cols)col=-1
   }
   manual()
  }
  sel.onchange=()=>{left=right=0;col=+sel.value;corner=-1;manual()}
  $('#zoom').onclick=e=>{e.target.textContent=c.classList.toggle('large')?'縮小':'拡大'}
  for(let i=0;i<5;i++)$('#corner'+i).onclick=()=>{corner=i===4?-1:i;manual()}
  for(let i=0;i<4;i++)$('#step'+i).onclick=()=>{
   if(corner<0)return
   const p=pts[corner],axis=i===0||i===3?0:1
   p[axis]=Math.min(axis?img.h:img.w,Math.max(0,p[axis]+(i<2?-2:2)));manual()
  }
  async function search(){
   const job=++session
   hint.textContent='名字を照合中… 手動選択もできます。'
   try{
    const found=await findName(img,pts,cols,days,name,i=>{
     if(session!==job)return false
     hint.textContent='名字を照合中　'+(i+1)+' / '+cols
    })
    if(session!==job)return
    left=right=0;col=found;draw()
    hint.textContent=col<0?'名字を特定できません。手動で選んでください。':'名字に一致しました。列を確認してください。'
   }catch{if(session===job)hint.textContent='名字を読めません。手動で選んでください。'}
  }
  draw()
  hint.textContent=auto?'枠と列を確認してください。':'罫線を検出できません。四隅を調整してください。'
  if(name){$('#search').onclick=search;if(auto&&col<0&&token===session)search()}
 }
 function review(){
  const rows=Array.from({length:days},(_,i)=>{
   const cell=crop(img,selected(),1,days,0,i),r=readCell(cell),date=m+'-'+pad(i+1)
   const old=s.shifts.find(x=>x.date===date&&x.source==='sheet')
   const plan=r.state==='blank'?null:{start:r.start,end:r.end,rest:old?.plan.rest??s.rest}
   const unread=r.state==='uncertain'||!!plan&&(raw(plan)>660||raw(plan)<60)
   return {date,plan,unread,cell,selected:false}
  })
  // A single occurrence of an unfamiliar start or end is easy to misread.
  for(const r of rows)if(r.plan&&!r.unread){
   const known=s.templates.some(t=>t.start===r.plan.start&&t.end===r.plan.end)
   if(!known&&['start','end'].some(k=>rows.filter(v=>v.plan?.[k]===r.plan[k]).length===1))r.unread=true
  }
  function list(first){
   popup('読み取り結果','<div class=split><b>'+m+' ・ '+(col+1)+'列目</b>'+button('backGrid','列を変更')+'</div>'+
    '<p class=sub>写真と照合してください。時刻の候補は15分刻みです。要確認・時間変更・削除は自動選択しません。手入力と実績は保護します。</p>'+
    '<div id=count role=status></div><div class="split filter">' +button('filter','差分・要確認のみ')+button('clearAll','選択を解除','')+ '</div><div id=results></div>',()=>{
     const chosen=rows.filter(r=>r.selected)
     if(!chosen.length)throw Error('反映する行を選択してください')
     confirmList(chosen)
    },'選択した変更を確認')
   $('#backGrid').onclick=()=>grid()
   const update=()=>{
    const chosen=rows.filter(r=>r.selected)
    $('#count').textContent='選択 '+chosen.length+'件　／　要確認 '+rows.filter(r=>r.unread).length+'件'
   }
   let filtered=false
   $('#filter').onclick=e=>{
    filtered=!filtered
    e.target.textContent=filtered?'全日を表示':'差分・要確認のみ'
    document.querySelectorAll('.scanrow').forEach((el,i)=>el.hidden=filtered&&['登録済み','休み'].includes(compare(s.shifts,rows[i]).kind))
   }
   $('#clearAll').onclick=()=>{
    rows.forEach(r=>r.selected=false)
    document.querySelectorAll('.include').forEach(el=>el.checked=false)
    update()
   }
   rows.forEach((r,i)=>{
    const box=document.createElement('section')
    box.className='scanrow'
    box.innerHTML='<div class=split><b>'+(i+1)+'日</b><span class=tag></span><label><input type=checkbox class=include>反映</label></div><div class=split><div class=sample></div><label><input class=off type=checkbox>休み</label></div><div class=times><label>開始<input type=time></label><label>終了<input type=time></label><label>休憩（分）<input type=number min=0 step=1></label></div><small></small><button class="accept pill full" type=button>写真と一致・この時刻を使う</button>'
    $('#results').append(box)
    box.querySelector('.sample').append(canvasOf(r.cell))
    const [include,off,start,end,rest]=box.querySelectorAll('input'),tag=box.querySelector('.tag')
    off.checked=!r.plan;start.value=r.plan?.start||'';end.value=r.plan?.end||'';rest.value=r.plan?.rest??s.rest
    function refresh(init=false){
     box.querySelector('.times').hidden=off.checked
     for(const el of [start,end,rest])el.disabled=off.checked
     const {kind,old}=compare(s.shifts,r)
     box.querySelector('.accept').hidden=!r.unread||!r.plan?.start||!r.plan?.end||raw(r.plan)<=0
     tag.textContent=kind;box.classList.toggle('warn',r.unread||['入力エラー','競合','削除候補'].includes(kind))
     include.disabled=!['追加','変更','削除候補'].includes(kind)
     if(init&&first)r.selected=kind==='追加'
     if(include.disabled)r.selected=false
     include.checked=r.selected
     box.querySelector('small').textContent=(old?'登録済み '+show(old.plan)+(old.actual?' ・ 実績あり':''):'')+(r.unread?' 写真を確認し時刻を修正、または「休み」を選択':'')+(kind==='競合'?' 手動で調整してください':'')
     update()
    }
    for(const input of [off,start,end,rest])input.oninput=()=>{
     if(input!==rest)r.unread=false;r.selected=false
     r.plan=off.checked?null:{start:start.value,end:end.value,rest:rest.value===''?-1:+rest.value}
     r.selected=compare(s.shifts,r).kind==='追加'
     refresh()
    }
    box.querySelector('.accept').onclick=()=>{r.unread=false;r.selected=compare(s.shifts,r).kind==='追加';refresh()}
    include.onchange=()=>{r.selected=include.checked;update()}
    refresh(true)
   })
   update()
  }
  function confirmList(chosen){
   const details=chosen.map(r=>{
    const {kind,old}=compare(s.shifts,r)
    r.allowDelete=kind==='削除候補'
    return '<section class=confirm><b>'+ +r.date.slice(-2)+'日　'+kind+'</b><br>'+(old?show(old.plan)+' → ':'')+show(r.plan)+(old?.actual?'<br>実績は保持します':'')+'</section>'
   }).join('')
   popup('一括登録の確認','<b>'+m+' ・ '+(col+1)+'列目　'+chosen.length+'件</b><p class=sub>ここにない勤務は変わりません。削除 '+chosen.filter(r=>r.allowDelete).length+'件。写真は保存しません。</p>'+button('backList','確認画面に戻る')+details,async()=>{
    await save(d=>{applyBatch(d,chosen);d.surname=name;d.columns=cols},chosen.length+'件を反映しました')
    finish(m,chosen)
   },chosen.length+'件を反映')
   $('#backList').onclick=()=>list(false)
  }
  list(true)
 }
}
// Compare changes between dark and light cells at candidate staff boundaries.
export function estimateColumns({a,w,h},pts,days){
 const width=Math.min(pts[1][0]-pts[0][0],pts[3][0]-pts[2][0])
 if(width<100)return null
 const scores=[]
 for(let n=2;n<=Math.min(40,Math.floor(width/22));n++){
  let sum=0
  for(let day=0;day<days;day++){
   const v=(day+.5)/days,[x,y]=point(pts,0,v),[r,b]=point(pts,1,v)
   function tone(u){
    let total=0
    for(let j=-2;j<=2;j++){
     const t=(u+j*.023)/n
     total+=a[Math.round(y+(b-y)*t)*w+Math.round(x+(r-x)*t)]||0
    }
    return total/5
   }
   for(let i=1;i<n;i++)sum+=Math.max(0,Math.abs(tone(i-.105)-tone(i+.105))-45)
  }
  scores.push({n,score:sum/(days*Math.sqrt(n-1))})
 }
 scores.sort((a,b)=>b.score-a.score)
 return scores[0].score>20&&scores[0].score>scores[1].score*1.15?scores[0].n:null
}
