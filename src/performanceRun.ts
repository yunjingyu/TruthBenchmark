import {Channel,invoke} from '@tauri-apps/api/core'
import {t} from './ui'
import type {ApiKey} from './profiles'
import type {Settings} from './domain'

export const tasks={
 conv:['Conversation','대화','Explain how a B-tree differs from an LSM tree, with a worked example of each. About 600 words.',1200,0.6],
 struct:['Structured','구조화 출력','Output a JSON array of 200 objects, no prose, no fence. Keys in order: "id" (1..200), "name" ("item_"+id), "category" (cycle alpha,beta,gamma,delta), "value" (id*7), "active" (true if id even), "tags" (["t1","t2"]). Start with [ end with ].',8192,0],
 prose:['Prose','산문','Write an essay on the Odyssey.',1200,0.6],
 chat:['Real Chat','실제 채팅','Explain the Navier–Stokes equations in detail using at least 5,000 characters.',8192,0.6]
} as const
export const defaults=['conv','struct','prose','p16','chat']
export const menu=['conv','struct','prose','p4','p8','p16','p32','p64','p128','chat','c1','c2','c4','c8','c16','sustain']
export const title=(k:string)=>{
 const f=tasks[k as keyof typeof tasks]
 return f?t(f[1],f[0]):k==='sustain'?t('지속 성능','Sustained'):k[0]==='p'?k.slice(1)+'K':k.slice(1)+t('개','×')
}
export type Endpoint={profileId?:string,model:string,label:string,publicName?:string,key:ApiKey,url:string}
export type Plan={keys:string[],seed:number,fixedSeed?:boolean,uniformTemperature?:boolean,custom?:Settings,minutes:number}
export type Point={ms:number,n?:number,speed?:number,chars:number}
export type Reply={
 text:string,reasoning:string,finish?:string,tokens?:number,prompt_tokens?:number,first_ms?:number,
 elapsed_ms?:number,prefill_tps?:number,decode_tps?:number,source?:string,more?:Record<string,number>,
 trace:Point[],error?:string,start:number,end?:number
}
export type Row={key:string,prompt:string,config:Settings,answers:Reply[],duration:number,done:boolean,error?:string}
export type Result={id:string,profileId?:string|null,project:string,created:number,model:string,label:string,publicName?:string,plan:Plan,rows:Row[],state:'running'|'done'|'partial',profile:Record<string,any>,local?:boolean,suite:string}
export function saveRecord(r:Result){
 return db('readwrite',s=>s.put(r))
}
export function renamePerformance(id:string,label:string){
 return db<Result|undefined>('readwrite',store=>{
  const request=store.get(id)
  request.onsuccess=()=>{
   if(!request.result){store.transaction.abort();return}
   store.put({...request.result,label})
  }
  return request
 })
}
export const removePerformance=(id:string)=>db('readwrite',s=>s.delete(id))
export const history=()=>db<Result[]>('readonly',s=>s.getAll()).then(a=>a.sort((x,y)=>y.created-x.created))
function db<T>(mode:IDBTransactionMode,fn:(s:IDBObjectStore)=>IDBRequest<T>){
 return new Promise<T>((resolve,reject)=>{
  const open=indexedDB.open('truth-performance',1)
  open.onupgradeneeded=()=>open.result.createObjectStore('scores',{keyPath:'id'})
  open.onerror=()=>reject(open.error)
  open.onsuccess=()=>{
   const d=open.result,tx=d.transaction('scores',mode),q=fn(tx.objectStore('scores'))
   tx.oncomplete=()=>{d.close();resolve(q.result)}
   tx.onabort=()=>{d.close();reject(tx.error)}
  }
 })
}
export function settings(k:string,p:Plan):Settings{
 const f=tasks[k as keyof typeof tasks]||tasks.conv,prefill=isPrefill(k)
 if(p.custom)return {...p.custom,max_tokens:prefill?32:p.custom.max_tokens}
 return {max_tokens:prefill?32:f[3],temperature:prefill?0:f[4],seed:p.seed,top_p:k==='chat'?.95:1,extra:{chat_template_kwargs:{enable_thinking:false},...(k==='chat'?{top_k:20}:{})}}
}
// Previous runs forced T=0 during prefill. Keep their recorded settings verifiable.
export function recordedSettings(k:string,r:Result){
 const cfg=settings(k,r.plan)
 if(r.plan.custom&&!r.plan.uniformTemperature&&isPrefill(k))cfg.temperature=0
 return cfg
}
function filler(size:number){
 let a=20260910,s=''
 const random=()=>{a=(Math.imul(a,1664525)+1013904223)>>>0;return a}
 const names='ba ko ne tri su mx dh ra qu li vo ze pro net sync dat mon gw ssl rpc ftp smt ldap ntp x11'.split(' ')
 const pick=()=>names[random()%names.length]
 while(s.length<size)s+=pick()+pick()+pick()+'\t\t'+(random()%65535+1)+'/'+(random()%2?'tcp':'udp')+'\t\t# service '+pick()+'\n'
 return s.slice(0,size)
}
export const isPrefill=(k:string)=>/^p\d+$/.test(k)
// Progress belongs to the current request only, never to saved scores or timing samples.
export const promptProgress=new WeakMap<Reply,number>()
async function input(k:string,e:Endpoint,r:Result,signal:AbortSignal){
 if(!isPrefill(k))return (tasks[k as keyof typeof tasks]||tasks.conv)[2]
 const target=+k.slice(1)*1024,ctx=Number(r.profile.context)||Infinity
 if(target>ctx)throw Error(t('문맥 한도 초과','Context unavailable'))
 const head='Document '+crypto.randomUUID()+':\n',tail='\n\nIn one sentence, what is this document?'
 const want=Math.min(target-128,ctx-160)
 let chars=Math.round(want*2),text=''
 for(let i=0;i<5;i++){
  signal.throwIfAborted()
  text=head+filler(chars)+tail
  const n=await invoke<number|null>('performance_tokens',{url:e.url,model:e.model,key:e.key,content:text})
  if(!n||Math.abs(n-want)<=32)break
  chars=Math.min(target*5,Math.max(32,Math.floor(chars*want/n)))
 }
 return text
}
export const complete=(a:Reply)=>!!a.finish&&!a.error&&!a.finish.startsWith('loop_')
export const mean=(a:number[])=>a.length?a.reduce((x,y)=>x+y,0)/a.length:undefined
export const good=(row?:Row)=>row?.done&&!row.error&&row.answers.length&&row.answers.every(complete)
export function rate(row?:Row){
 if(!row||row.error||!row.answers.length)return
 const a=row.answers
 if(isPrefill(row.key))return a[0].prefill_tps
 if(/^c\d+$/.test(row.key)||row.key==='sustain'){
  if(!row.done||!good(row)||!row.duration||a.some(x=>x.tokens==null))return
  return a.reduce((n,x)=>n+x.tokens!,0)*1000/row.duration
 }
 return a[0].decode_tps
}
export function peak(a:Reply){
 let best:number|undefined,j=0
 const points=a.trace.filter(x=>x.n!=null)
 for(const p of points){
  while(points[j+1]?.ms<=p.ms-3000)j++
  const dt=p.ms-points[j].ms
  if(dt>=3000&&dt<3500)best=Math.max(best||0,1000*(p.n!-points[j].n!)/dt)
 }
 return best
}
export function summary(r:Result){
 const base=r.rows.filter(x=>['conv','struct','prose'].includes(x.key)&&good(x))
 const summaryRows=base.length?base:r.rows.filter(x=>x.key==="chat"&&good(x))
 const a=summaryRows.map(x=>x.answers[0])
 const times=a.flatMap(x=>x.first_ms!=null?[x.first_ms]:[]).sort((x,y)=>x-y)
 const n=times.length
 const known=a.length&&a.every(x=>x.tokens!=null)
 const total=known?a.reduce((s,x)=>s+x.tokens!,0):undefined
 const seconds=a.reduce((s,x)=>s+(x.more?.predicted_ms?x.more.predicted_ms/1000:x.decode_tps?x.tokens!/x.decode_tps:NaN),0)
 const speeds=a.flatMap(x=>peak(x)??[])
 return {total,avg:total&&seconds?total/seconds:undefined,peak:speeds.length?Math.max(...speeds):undefined,first:n?(times[Math.floor(n/2)]+times[Math.floor((n-1)/2)])/2:undefined}
}
export async function measure(e:Endpoint,project:string,plan:Plan,signal:AbortSignal,draw:(r:Result)=>void){
 const seed=plan.fixedSeed?plan.seed:crypto.getRandomValues(new Uint32Array(1))[0]
 plan={...plan,seed,uniformTemperature:true}
 if(plan.custom){
  const extra={...plan.custom.extra}
  delete extra.seed
  plan.custom={...plan.custom,seed,extra}
 }
 const r:Result={id:crypto.randomUUID(),profileId:e.profileId??null,project,model:e.model,publicName:e.publicName,label:e.label||e.model,created:Date.now(),suite:'truth-performance-v1',plan,state:'running',profile:{},rows:[]}
 draw(r)
 signal.throwIfAborted()
 const {profile,local}=await invoke<{profile:Result['profile'],local:boolean}>('performance_discover',{url:e.url,model:e.model,key:e.key})
 r.profile=profile;r.local=local
 for(const k of plan.keys){
  signal.throwIfAborted()
  const row:Row={key:k,config:settings(k,plan),prompt:'',answers:[],done:false,duration:0}
  r.rows.push(row);draw(r)
  try{
   row.prompt=await input(k,e,r,signal)
   signal.throwIfAborted()
   let begin=performance.now()
   async function one(i:number){
    const id=crypto.randomUUID(),stream=new Channel<any>()
    const a:Reply={text:'',reasoning:'',trace:[],start:performance.now()-begin}
    row.answers.push(a)
    let chars=0,closed=false,prefillComplete=false
    const started=performance.now()
    stream.onmessage=d=>{
     if(closed||signal.aborted)return
     a.text+=d.text||'';a.reasoning+=d.reasoning||'';chars+=Array.from(d.text||'').length
     if(d.live?.source==='slots'&&d.live?.prefill_tps)prefillComplete=true
     if(d.live?.processed!=null&&d.live.prompt_tokens>0)
      promptProgress.set(a,d.live.processed/d.live.prompt_tokens)
     const n=d.live?.tokens??d.tokens
     if(n!=null&&n>=(a.tokens??0))a.tokens=n
     a.decode_tps=d.live?.decode_tps??d.decode_tps??a.decode_tps
     a.prefill_tps=d.live?.prefill_tps??d.prefill_tps??a.prefill_tps
     a.first_ms=d.first_ms??a.first_ms
     const last=a.trace.at(-1)
     const ms=Math.max(last?.ms||0,d.ms||performance.now()-started)
     if(!last||ms-last.ms>=100||d.live?.tokens!=null){
      a.trace.push({ms,n:a.tokens,speed:a.decode_tps,chars})
      draw(r)
     }
    }
    const stop=()=>void invoke('cancel_request',{id}).catch(console.error)
    signal.addEventListener('abort',stop,{once:true})
    try{
     const config={...row.config,model:e.model,url:e.url,key:e.key,id}
     if(isPrefill(k)&&local&&profile.engine==='Basalt Ogre'&&config.extra?.stream!==false)
      config.extra={return_progress:true,...config.extra}
     const out=await invoke<Reply>('generate',{config,seed:(row.config.seed+i)>>>0,prompt:row.prompt,stream})
     if(!signal.aborted){
      const lastPrefill=a.prefill_tps
      Object.assign(a,out)
      if(!a.prefill_tps&&lastPrefill&&prefillComplete)a.prefill_tps=lastPrefill
      a.trace.push({ms:out.elapsed_ms!,n:out.tokens,speed:out.decode_tps,chars:Array.from(out.text).length})
     }
    }catch(err){a.error=String(err)}
    finally{closed=true;signal.removeEventListener('abort',stop);a.end=performance.now()-begin}
   }
   if(k==='sustain'){
    do{await one(row.answers.length)}while(!signal.aborted&&complete(row.answers.at(-1)!)&&performance.now()-begin<plan.minutes*60000)
   }else await Promise.all(Array.from({length:/^c\d+$/.test(k)?+k.slice(1):1},(_,i)=>one(i)))
   // Keep only the measured attempt. A fresh prefix avoids a cached calibration prompt.
   if(isPrefill(k)){
    const target=Number(k.slice(1))*1024
    for(let attempt=0;attempt<2&&!signal.aborted;attempt++){
     const reply=row.answers[0], n=reply.prompt_tokens
     if(!complete(reply)||!n||n<=0||Math.abs(n/target-1)<=.05)break
     const head='Document '+crypto.randomUUID()+':\n',tail='\n\nIn one sentence, what is this document?'
     const size=row.prompt.length-head.length-tail.length
     const want=Math.min(target-128,(Number(r.profile.context)||Infinity)-160)
     row.prompt=head+filler(Math.max(32,Math.min(target*5,Math.floor(size*want/n))))+tail
     row.answers=[]
     begin=performance.now()
     await one(0)
    }
   }
   row.duration=performance.now()-begin
   if(signal.aborted){r.rows.pop();signal.throwIfAborted()}
   if(!row.answers.every(complete))row.error=row.answers.find(x=>x.error)?.error||t('반복 생성','Generation loop')
   if(isPrefill(k)){
    const n=row.answers[0].prompt_tokens
    if(!row.error&&n&&Math.abs(n/(+k.slice(1)*1024)-1)>.05)row.error=t('입력 길이 불일치','Input length mismatch')+' · '+n
   }
  }catch(err){signal.throwIfAborted();row.error=String(err)}
  row.done=true;draw(r)
  await saveRecord({...r,state:'partial'})
 }
 r.state=r.rows.every(good)?'done':'partial'
 await saveRecord(r);draw(r)
 return r
}
