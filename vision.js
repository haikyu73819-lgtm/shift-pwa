// All coordinates are in source pixels. The grid starts at day 1, column 1.
export function pixels(canvas){
 const {width:w,height:h}=canvas,rgba=canvas.getContext('2d').getImageData(0,0,w,h).data
 const a=new Uint8Array(w*h)
 for(let i=0;i<a.length;i++)a[i]=(rgba[i*4]+2*rgba[i*4+1]+rgba[i*4+2])/4
 return {a,w,h}
}
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v))
function lines({a,w,h},days){
 // Score thin dark horizontal rules across the sheet at different slopes.
 const step=Math.max(2,Math.round(w/450)),dy=Math.max(2,Math.round(w/500))
 const strength=new Float32Array(w*h)
 for(let i=dy*w;i<a.length-dy*w;i++)strength[i]=Math.max(0,Math.min(a[i-w*dy],a[i+w*dy])-a[i])
 let best=0,slope=0,profile
 for(let k=-60;k<=60;k++){
  const b=k/600,p=new Float32Array(h)
  for(let x=Math.floor(.08*w);x<w*.97;x+=step){
   const off=x+w*Math.round((x-w/2)*b)
   for(let y=0;y<h;y++)p[y]+=strength[y*w+off]||0
  }
  const rank=Array.from(p).sort((a,b)=>b-a).slice(0,days).reduce((s,v)=>s+v*v,0)
  if(rank>best){slope=b;best=rank;profile=p}
 }
 if(!profile)return []
 const max=Math.max(...profile)
 const peaks=[]
 for(let i=1;i<h-1;i++)if(profile[i]>max*.19&&profile[i]>=profile[i-1]&&profile[i]>profile[i+1])peaks.push(i)
 const top=peaks.sort((a,b)=>profile[b]-profile[a]).slice(0,days*2)
 let score=0,result=[]
 for(const y of top)for(const z of top){
  const pitch=(z-y)/(days-1)
  if(pitch<Math.max(6,h*.32/days)||pitch>h/(days-1))continue
  const group=[];let quality=0
  for(let d=0;d<days;d++){
   const expected=y+pitch*d
   let pick=-1
   for(const v of top)if(Math.abs(v-expected)<pitch*.22){pick=v;break}
   if(pick>=0)quality+=1+profile[pick]/max
   group.push(pick<0?expected:pick)
  }
  if(quality>score){score=quality;result=group}
 }
 if(score<days*.88)return []
 // Fit each rule to allow gradual perspective change across rows.
 return result.map(y=>{
  let best=0,line
  for(let j=-16;j<=16;j++)for(let q=-3;q<=3;q++){
   const b=slope+j/w,c=y+q
   let sum=0
   for(let x=Math.floor(.08*w);x<w*.97;x+=step)sum+=strength[Math.round(c+b*(x-w/2))*w+x]||0
   if(sum>best){line={b,c};best=sum}
  }
  return line||{b:slope,c:y}
 })
}
export function detect(img,days){
 const {a,w,h}=img,ls=lines(img,days)
 if(!ls.length)return null
 const y=(l,x)=>l.c+l.b*(x-w/2)
 const pitch=(ls.at(-1).c-ls[0].c)/(days-1)
 function edges(rows){
  const scores=[]
  for(let x=0;x<w;x++){
   let count=0
   for(const l of rows){
    const i=Math.round(y(l,x))*w+x
    let v=255
    for(let k=-Math.round(pitch*.31);k<=pitch*.31;k++)v=Math.min(v,a[i+k*w]??255)
    if(v<113)count++
   }
   if(count>=rows.length*.52)scores.push(x)
  }
  const runs=scores.filter((x,i)=>scores[i+40]-x<45 || x-scores[i-40]<45)
  return [runs[0]??.065*w,runs.at(-1)??.99*w]
 }
 const first=edges(ls.slice(0,8)),last=edges(ls.slice(-8))
 function local(l,x,sign){
  let best=Infinity,out=y(l,x)
  for(let k=-Math.round(pitch*.36);k<=pitch*.36;k++){
   let score=0
   for(let i=4;i<w*.08;i+=2){
    const X=x+sign*i
    score+=a[Math.round(y(l,X)+k)*w+X]??255
   }
   if(score<best){best=score;out=y(l,x)+k}
  }
  return out
 }
 const pts=[...first.map((x,i)=>[x,local(ls[0],x,i?-1:1)-pitch]),...last.map((x,i)=>[x,local(ls.at(-1),x,i?-1:1)])]
 if(first[1]-first[0]<w*.4||last[1]-last[0]<w*.4)return null
 return pts.map(([x,y])=>[x,clamp(y,0,h-1)])
}
export function point(pts,u,v){
 const [a,b,c,d]=pts
 return a.map((n,i)=>(1-v)*(n+(b[i]-n)*u)+v*(c[i]+(d[i]-c[i])*u))
}
export function crop(img,pts,cols,days,col,row,W=160,H=36){
 const {a,w,h}=img,out=new Uint8Array(W*H)
 // Re-center locally on the two neighboring rules (curved paper).
 const pitch=(pts[2][1]-pts[0][1]+pts[3][1]-pts[1][1])/(2*days)
 function rule(n){
  let best=Infinity,delta=0
  const samples=Array.from({length:90},(_,i)=>point(pts,(col+.04+i*.01)/cols,n/days))
  for(let k=-Math.round(pitch*.35);k<=pitch*.35;k++){
   let cost=Math.abs(k)*1.4
   for(const [x,y] of samples)cost+=(a[(Math.round(y)+k)*w+Math.round(x)]??255)/90
   if(cost<best){delta=k;best=cost}
  }
  return best<115?delta:0
 }
 const shift=row>=0?(rule(row)+rule(row+1))/2:0

 for(let j=0;j<H;j++){
  const v=(row+(j+.5)/H)/days
  const [x0,y0]=point(pts,col/cols,v),[x1,y1]=point(pts,(col+1)/cols,v)
  const inset=Math.min(.49,1/Math.max(1,x1-x0))
  for(let i=0;i<W;i++){
   const u=row<0?(i+.5)/W:clamp(((i+.5)/W-.5)*1.25+.5,inset,1-inset),x=clamp(x0+(x1-x0)*u,0,w-1.01),y=clamp(shift+y0+(y1-y0)*u,0,h-1.01)
   const X=Math.floor(x),Y=Math.floor(y),p=Y*w+X,dx=x-X,dy=y-Y
   out[j*W+i]=(a[p]*(1-dx)+a[p+1]*dx)*(1-dy)+(a[p+w]*(1-dx)+a[p+w+1]*dx)*dy
  }
 }
 if(row>=0){
  // Select the text window with clear margins between neighboring times.
  let best=Infinity,center=16
  for(let k=6;k<=32;k++){
   let cost=Math.abs(k-16)*15
   for(let y=8;y<28;y++){
    for(const x of [k+1,k+2,k+62,k+63,k+64,k+65,k+125,k+126]){
     const v=out[y*W+x]
     cost+=Math.max(0,180-v)
    }
   }
   if(cost<best){best=cost;center=k}
  }
  const res=new Uint8Array(128*H)
  for(let y=0;y<H;y++)res.set(out.subarray(y*W+center,y*W+center+128),y*128)
  return {a:res,w:128,h:H,wide:out,center}
 }
 return {a:out,w:W,h:H}
}
export function canvasOf({a,w,h}){
 const c=document.createElement('canvas');c.width=w;c.height=h
 const ctx=c.getContext('2d'),d=ctx.createImageData(w,h)
 for(let i=0;i<a.length;i++){d.data.fill(a[i],4*i,4*i+3);d.data[4*i+3]=255}
 ctx.putImageData(d,0,0);return c
}
// Normalize the ink of each half-cell, independent of text size and exposure.
function ink({a,w,h},l,r,margin){
 let values=[]
 for(let y=margin;y<h-margin;y++)for(let x=l;x<r;x++)values.push(a[y*w+x])
 values.sort((a,b)=>a-b)
 const bg=values[Math.floor(values.length*.8)],contrast=bg-values[Math.floor(values.length*.04)]
 if(contrast<30)return {blank:values[Math.floor(values.length*.8)]-values[Math.floor(values.length*.01)]<35}
 let x0=r,x1=l,y0=h,y1=0
 for(let y=margin;y<h-margin;y++)for(let x=l;x<r;x++)if(bg-a[y*w+x]>contrast*.55){
  x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1)
 }
 if(x1-x0<(r-l)*.5||y1-y0<h*.25)return {}
 const vec=[]
 for(let y=0;y<14;y++)for(let x=0;x<44;x++){
  const X=Math.floor(x0+(x+.5)*(x1-x0+1)/44),Y=Math.floor(y0+(y+.5)*(y1-y0+1)/14)
  vec.push(clamp((bg-a[Y*w+X])/contrast-.13,0,1))
 }
 return {vec}
}
let patterns
function makePatterns(){
 const c=document.createElement('canvas');c.width=108;c.height=44
 const ctx=c.getContext('2d',{willReadFrequently:true}),list=[]
 for(const font of ['Arial','Times New Roman','sans-serif']){
  ctx.font='30px '+font
  for(let n=0;n<24;n++)for(const min of ['00','15','30','45']){
   const text=String(n).padStart(2,'0')+':'+min
   ctx.fillStyle='white';ctx.fillRect(0,0,108,44);ctx.fillStyle='black';ctx.fillText(text,5,32)
   const {vec}=ink(pixels(c),0,108,0)
   if(vec)list.push({text,vec})
  }
 }
 return list
}
function match(part){
 if(!part.vec)return part
 patterns??=makePatterns()
 const scores={}
 for(const p of patterns){
  let sum=0
  for(let i=0;i<p.vec.length;i++)sum+=(part.vec[i]-p.vec[i])**2
  scores[p.text]=Math.min(scores[p.text]??1,sum/p.vec.length)
 }
 const [[text,error],[,second]]=Object.entries(scores).sort((a,b)=>a[1]-b[1])
 return {text,error,gap:second-error}
}
function classify(cell){
 const left=match(ink(cell,4,64,6)),right=match(ink(cell,64,124,6))
 const blank=left.blank&&right.blank
 const ok=left.text&&right.text&&left.text<right.text&&[left,right].every(p=>p.error<.15&&p.gap>.004)
 return {start:left.text||'',end:right.text||'',state:blank?'blank':ok?'read':'uncertain',left,right}
}

export function readCell(cell){
 const base=classify(cell)
 if(!cell.wide||base.state==='blank')return base
 const score=r=>[r.left,r.right].reduce((n,p)=>n+(p.error??.4)-Math.min(.02,p.gap||0),0)
 let result=base,best=score(base)
 if(best<.16&&base.state==='read')return base
 for(let k=7;k<=29;k+=2){
  const a=new Uint8Array(cell.a.length)
  for(let y=0;y<cell.h;y++)a.set(cell.wide.subarray(y*160+k,y*160+k+128),y*128)
  const alt=classify({...cell,a}),cost=score(alt)+Math.abs(k-cell.center)*.0005
  if(cost<best){best=cost;result=alt}
 }
 return result
}
// Load the local Japanese model only when there is a name and a header.
export async function findName(img,pts,cols,days,name,progress){
 if(Math.min(pts[0][1],pts[1][1])<(pts[2][1]-pts[0][1])/days*.7)return -1
 const base=new URL('./vendor/',import.meta.url).href
 if(!window.Tesseract)await new Promise((resolve,reject)=>{
  const script=document.createElement('script')
  script.src=base+'tesseract.min.js';script.onload=resolve;script.onerror=reject;document.head.append(script)
 })
 const worker=await window.Tesseract.createWorker('jpn',1,{workerPath:base+'worker.min.js',workerBlobURL:false,corePath:base+'tesseract-core-lstm.wasm.js',langPath:base.slice(0,-1),cacheMethod:'none',gzip:true})
 const matches=[]
 try{
  await worker.setParameters({tessedit_pageseg_mode:'7'})
  for(let i=0;i<cols;i++){
   if(progress(i)===false)return -1
   const header=crop(img,pts,cols,days,i,-1,320,82)
   const c=canvasOf(header),ctx=c.getContext('2d')
   ctx.fillStyle='white';ctx.fillRect(0,0,320,5);ctx.fillRect(0,76,320,6)
   const {data}=await worker.recognize(c)
   if(data.text.normalize('NFKC').replace(/\s/g,'')===name.normalize('NFKC').replace(/\s/g,''))matches.push(i)
  }
 }finally{await worker.terminate()}
 return matches.length===1?matches[0]:-1
}
