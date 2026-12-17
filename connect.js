import {api,scope,validCalendar,verifyCalendar,planSync,snapshot,describe,ics} from './calendar.js'

const key='koyomi.google.v1'
const get=()=>{try{return JSON.parse(localStorage.getItem(key))||{}}catch{return {}}}
const put=c=>localStorage.setItem(key,JSON.stringify(c))
const titleOf=c=>c.title||'バイト'
const $=s=>document.querySelector(s)
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
const button=(id,text,cls='pill full')=>'<button type="button" class="'+cls+'" id="'+id+'">'+text+'</button>'
const fmt=m=>m.replace('-','年 ')+'月'
const clientPattern=/^\d+-[a-z0-9_-]+\.apps\.googleusercontent\.com$/i
let access,loading
function sdk(){
 if(window.google?.accounts?.oauth2)return Promise.resolve()
 if(!loading)loading=new Promise((resolve,reject)=>{
  const script=document.createElement('script')
  script.src='https://accounts.google.com/gsi/client'
  script.onload=resolve
  script.onerror=()=>{loading=null;script.remove();reject(Error('Google認証を読み込めません。通信設定を確認してください。'))}
  document.head.append(script)
 })
 return loading
}
function login(id){
 return new Promise((resolve,reject)=>{
  const oauth=google.accounts.oauth2
  const client=oauth.initTokenClient({
   client_id:id,scope,include_granted_scopes:false,prompt:'select_account',
   callback:r=>{
    if(r.error||!r.access_token||!oauth.hasGrantedAllScopes(r,scope))return reject(Error('Googleの許可を取得できませんでした。テストユーザーとアクセス権をご確認ください。'))
    resolve({value:r.access_token,until:Date.now()+Number(r.expires_in)*1000-60000,id})
   },
   error_callback:e=>reject(Error(e.type==='popup_failed_to_open'?'認証画面が開きません。ポップアップを許可してください。':'認証を完了できませんでした。再度お試しください。'))
  })
  client.requestAccessToken()
 })
}
const ready=c=>access?.id===c.client&&access?.until>Date.now()
export function status(shifts,m){
 const c=get()
 if(!c.calendar)return c.pending?'作成結果を確認':'未連携'
 const saved=c.history?.[m]
 if(!saved)return '未同期'
 if(saved.error)return '要再確認'
 return snapshot(shifts,m,titleOf(c))===saved.snapshot?'同期済み':'変更あり'
}
export function openSync({shifts,month,popup,render,isCurrent}){
 let c=get(),m=month,serial=0
 const dialog=$('dialog')
 dialog.classList.add('sync')
 dialog.addEventListener('close',()=>{serial++;dialog.classList.remove('sync');render(false)},{once:true})
 function view(heading,body){
  serial++
  popup(heading,body+'<p id="syncMessage" role="status"></p>')
 }
 function message(msg){const el=$('#syncMessage');if(el)el.textContent=msg}
 function action(id,fn){
  const el=$('#'+id)
  if(!el)return
  el.onclick=async()=>{
   const page=serial
   const controls=[...dialog.querySelectorAll('button:not([data-do]),input')]
   controls.forEach(b=>b.disabled=true)
   try{await fn(page)}
   catch(err){
    if(page!==serial)return
    if(err.status===401)access=null
    home();message(err.message||'同期できませんでした。再試行してください。')
   }finally{if(page===serial)controls.forEach(b=>b.disabled=false)}
  }
 }
 function persist(){
  put(c)
 }
 function check(){
  if(!navigator.onLine)throw Error('オフラインです。通信が戻ってから再試行してください。')
  if(!ready(c))throw Error('認証期限が切れました。Googleに再接続してください。')
  return api(access.value)
 }
 function setup(){
  view('連携設定','<p>Google Cloudで作成したウェブ用クライアントIDを入力します。シークレットは不要です。</p>'+
   '<details class=setupGuide><summary>Google側の初期設定を見る</summary>'+
   '<p>① <a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noopener noreferrer">Google Cloud</a> で専用プロジェクトを作成し、<a href="https://console.cloud.google.com/apis/library/calendar-json.googleapis.com" target="_blank" rel="noopener noreferrer">Google Calendar API</a> を有効化します。</p>'+
   '<p>② Google Auth Platform でアプリ名・メールを設定。個人用は「外部」のテストユーザーにご自身のアカウントを追加します。データアクセスには次の権限を指定します。</p>'+
   '<code>'+scope+'</code>'+button('copyScope','権限名をコピー')+
   '<p>③ クライアント → クライアントを作成 → ウェブ アプリケーション。承認済みの JavaScript 生成元には以下を追加します。末尾のスラッシュやパスは不要です。</p>'+
   '<code>'+esc(location.origin)+'</code>'+button('copyOrigin','生成元をコピー')+
   '<p>④ 発行されたクライアントIDだけを下に入力してください。秘密鍵やパスワードは入力しません。</p></details>'+
   '<label>OAuth クライアントID<input id="cid" type="text" autocapitalize="none" autocomplete="off" spellcheck="false" placeholder="…apps.googleusercontent.com"></label>'+
   '<label>予定タイトル<input type=text maxlength=48 id=eventTitle></label>'+
   '<details '+(c.pending?'open':'')+'><summary>専用カレンダーの再接続</summary><p class=sub>機種変更時は、Googleカレンダーの設定 → バイト → カレンダーの統合 からIDをコピーします。こよみが作ったカレンダーだけを使用できます。</p><label>カレンダーID<input id=calendarId type=text autocapitalize=none autocomplete=off></label></details>'+
   '<p class=sub>この端末に設定を保存します。Googleに送るのは予定日時・タイトルと識別用IDです。認証は有効期限までメモリ上でのみ保持します。</p>'+
   button('saveGoogle','設定を保存','solid full')+button('homeSync','戻る'))
  $('#cid').value=c.client||'';$('#eventTitle').value=titleOf(c);$('#calendarId').value=c.calendar||''
  for(const [id,value] of [['copyOrigin',location.origin],['copyScope',scope]])action(id,async()=>{
   try{await navigator.clipboard.writeText(value);$('#'+id).textContent='コピーしました'}catch{$('#'+id).textContent='文字列を長押ししてコピーしてください'}
  })
  action('homeSync',home)
  action('saveGoogle',()=>{
   const client=$('#cid').value.trim(),title=$('#eventTitle').value.trim(),calendar=$('#calendarId').value.trim()
   if(client&&!clientPattern.test(client)){message('ウェブ用クライアントIDの形式を確認してください。');return}
   if(calendar&&!validCalendar(calendar)){message('「@group.calendar.google.com」で終わるIDを確認してください。');return}
   if(!title){message('予定タイトルを入力してください。');return}
   if(c.calendar&&calendar!==c.calendar&&!confirm('接続先を変更します。以前の予定はGoogleに残ります。よろしいですか？'))return
   if(client!==c.client)access=null
   if(calendar!==c.calendar){c.history={};c.marker=null}
   c={...c,client,title,calendar}
   persist();home()
  })
 }
 function home(){
  const known=c.history?.[m],auth=ready(c)
  const sheets=shifts.filter(x=>x.date.startsWith(m)).length
  view('カレンダー同期','<div class=split><b>Google カレンダー</b><small>'+(auth?'接続済み':c.client?'未接続':'初期設定前')+'</small></div>'+
   '<p class=sub>こよみ → バイト専用カレンダー　／　予定のみ<br>実績・給与・写真・名字は送信しません。</p>'+
   '<label>同期する勤務月<input id=syncMonth type=month value="'+m+'"></label>'+
   '<section class=syncInfo><div class=split><b>'+sheets+'件の予定</b><span>'+status(shifts,m)+'</span></div><p class=sub>タイトル　'+esc(titleOf(c))+(known?.time?'<br>最終照合　'+esc(new Date(known.time).toLocaleString('ja-JP')):'')+'</p></section>'+
   (c.pending&&!c.calendar?'<p>作成結果が未確認です。Googleで「バイト」があれば設定からIDを入力してください。</p>'+button('resetPending','未作成を確認してやり直す'):'')+
   (!c.client?button('setup','クライアントIDを設定','solid full'):
   (!auth?button('connect',window.google?.accounts?.oauth2?'Googleに接続':'Google認証を準備','solid full'):
   c.calendar?button('preview','同期内容を確認','solid full'):!c.pending?button('create','「バイト」を新規作成','solid full'):'')+button('setup','連携設定・予定タイトル'))+
   (auth?button('logout','この端末で認証を終了','full'):'')+
   '<details><summary>iPhoneとウィジェットへの表示</summary><p class=sub>設定 → アプリ → カレンダー → カレンダーアカウント で同じGoogleアカウントの「カレンダー」をオンにします。iPhone標準カレンダーで「バイト」を確認し、シンプルカレンダーの設定 → カレンダーの表示オンオフで「バイト」をオンにします。ウィジェットの更新には時間がかかる場合があります。</p></details>'+
   '<details><summary>同期方法・ICSファイル</summary><p class=sub>初回に専用カレンダーを作成します。更新・取消後は対象月を選び再同期してください。削除は個別に選択します。端末変更時は設定から既存の専用カレンダーに再接続できます。</p>'+
   button('ics','この月をICSで書き出す')+'<p class=sub>ICSは手動取り込み用です。同期との併用や繰り返しの取り込みで重複することがあります。</p></details>')
  $('#syncMonth').onchange=e=>{if(/^\d{4}-\d\d$/.test(e.target.value)){m=e.target.value;home()}}
  action('ics',()=>{
   if(!sheets){message('この月に予定はありません。');return}
   const link=document.createElement('a')
   link.href=URL.createObjectURL(new Blob([ics(shifts,m,titleOf(c))],{type:'text/calendar;charset=utf-8'}))
   link.download='koyomi-'+m+'.ics';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),60000)
  })
  action('setup',setup)
  action('logout',()=>{access=null;home()})
  action('connect',async page=>{
   if(!navigator.onLine)throw Error('オンラインで接続してください。')
   if(!window.google?.accounts?.oauth2){
    message('Google認証を読み込んでいます…');await sdk()
    if(page===serial){home();message('「Googleに接続」を押し、同期先のアカウントを選んでください。')}
    return
   }
   const auth=await login(c.client)
   if(page===serial){access=auth;home()}
  })
  action('resetPending',()=>{
   if(confirm('Googleに専用カレンダーが存在しないことを確認しましたか？')){delete c.pending;persist();home()}
  })
  action('create',async page=>{
   if(!confirm('Googleに勤務用カレンダー「バイト」を1つ作成します。既に作成済みの場合はキャンセルし、連携設定にIDを入力してください。'))return
   const service=check()
   const saved=get()
   if(saved.calendar||saved.pending)throw Error('設定が更新されました。閉じて再度開いてください。')
   const marker=crypto.randomUUID()
   c.pending=marker;persist();message('専用カレンダーを作成しています…')
   const result=await service.create(marker)
   verifyCalendar(result,marker)
   if(get().pending!==marker)throw Error('設定が変更されました。カレンダーIDで再接続してください。')
   c.calendar=result.id;c.marker=marker;delete c.pending;persist()
   if(page===serial){home();message('作成しました。次に同期内容を確認してください。')}
  })
  action('preview',preview)
 }
 function record(error){
  if(get().calendar!==c.calendar)return
  c.history={...c.history,[m]:{error,time:Date.now(),snapshot:error?'':snapshot(shifts,m,titleOf(c))}}
  persist()
 }
 async function preview(page){
  message('Googleの予定を照合しています…')
  if(!await isCurrent())throw Error('別の画面で勤務が更新されました。再読み込みしてください。')
  const service=await check().open(c.calendar,c.marker)
  if(page!==serial)return
  c.marker=service.key;delete c.pending;persist()
  const ops=planSync(shifts,m,titleOf(c),service.key,await service.list())
  if(page!==serial)return
  if(!ops.length){record(false);home();message('照合完了。変更はありません。');return}
  record(true)
  const rows=ops.map((op,i)=>{
   const before=op.before,after=op.body
   return '<section class=syncItem><label><input type=checkbox data-op="'+i+'" '+(op.kind==='削除'?'':'checked')+'> '+op.kind+'</label>'+
    (before?esc(describe(before))+'　'+esc(before.summary||'無題'):'')+(before&&after?'<br>↓<br>':'')+(after?esc(describe(after))+'　'+esc(after.summary):'')+'</section>'
  }).join('')
  view('同期内容の確認','<b>'+fmt(m)+' ・ '+ops.length+'件の差分</b><p class=sub>選んだ予定だけをGoogleに反映します。削除は初期選択されません。日付の移動は月をまたぐ場合があります。</p>'+rows+button('cancelSync','戻る')+button('applySync','選択した予定を反映','solid full'))
  action('cancelSync',home)
  action('applySync',async current=>{
   const selected=[...dialog.querySelectorAll('[data-op]:checked')].map(el=>ops[+el.dataset.op])
   if(!selected.length){message('反映する予定を選択してください。');return}
   const deletes=selected.filter(x=>x.kind==='削除').length
   if(deletes&&!confirm('「バイト」から選択した'+deletes+'件を削除します。よろしいですか？'))return
   if(!await isCurrent()||get().calendar!==c.calendar)throw Error('データが変わりました。再読み込みしてください。')
   let count=0
   try{
    for(const op of selected){
     if(current!==serial)return
     check()
     message('同期中　'+count+' / '+selected.length)
     await service.apply(op);count++
    }
    const left=planSync(shifts,m,titleOf(c),service.key,await service.list()).length
    if(current!==serial)return
    record(left>0);home();message(count+'件を反映しました。'+(left?'残りの差分 '+left+'件。':'同期完了。'))
   }catch(e){
    if(e.status===401)access=null
    if(current===serial){record(true);home();message(count+'件反映済み。'+e.message+'「同期内容を確認」から再試行できます。')}
   }
  })
 }
 home()
}
