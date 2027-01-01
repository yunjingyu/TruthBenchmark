import {beforeTruth,perfBusy} from './performance'
import {observe,endObservation,type SlotSample} from './live'
import {version} from '../package.json'
import {pendingCommunityRun,beginCommunity,finishCommunity,pendingRecipe,consumeRecipe,offerAfterRun} from './community'
import { Channel,invoke } from '@tauri-apps/api/core'
import { Board } from './board'
import { Attempt, counted, Detail, Line, Mode, Run, Settings, group, resumeCount, runBounds, remaining, loopbackEndpoint, quick, standard } from './domain'
import {$,dialog,esc,icon,modal,modeHelp,modeSelect,t,toast,verdict} from './ui'
import {type ApiKey,apiKey,keyOptions,bindKeyOptions,changeKey,modelChoices,publicModelName,rankingNameField,bindLocalApi,localApiPicker,baseURL,boundProfile,isLocal,linkProfile,manageProfiles,profileOptions,projectProfiles,saveProfile,type Profile} from './profiles'

import type {PackPolicy} from './domain'
const cap=(r:PackPolicy,tokens=r.recommended_tokens)=>tokens*r.multiplier
export function packSettings(r:PackPolicy):Settings{
 return {max_tokens:cap(r),seed:1000,temperature:0,top_p:1,extra:{}}
}
type Execution=NonNullable<Settings['execution']>
interface Connection {url:string,key:ApiKey,model:string,label:string,publicName?:string,run?:Line,reconnect?:boolean,profileId?:string,execution:Execution,concurrency:number,start:number,end:number,seed:number,settings:Settings}
interface Job {connection:Connection;line:Line;idx?:number;id?:string;stop?:boolean;wake?:()=>void;state?:string}
interface Queue {line:Line;connection:Connection;pending:number[];cursor:number;workers:Job[]}
type Chunk=Pick<Attempt,'tokens'|'first_ms'|'prompt_tokens'|'decode_tps'|'prefill_tps'|'source'|'more'>&{text:string;reasoning:string;ms:number;live?:SlotSample|null}
const connectionError='[connection] '
function retryDelay(job:Job,seconds:number){
 return new Promise<void>(resolve=>{
  const done=()=>{clearTimeout(timer);job.wake=undefined;resolve()}
  const timer=window.setTimeout(done,seconds*1000)
  job.wake=done
 })
}

type Grade={correct:boolean;note?:string;note_en?:string}
async function gradeAttempt(job:Job,idx:number,answer:string,pack:string){
 if(job.stop)throw 'cancelled'
 // The worker may still be finishing this answer. A late result must never
 // update a stopped session, including one resumed on the same run and seed.
 const stopped=new Promise<never>((_,reject)=>{job.wake=()=>reject('cancelled')})
 try{
  const result=await Promise.race([invoke<Grade>('grade_answer',{idx,answer,pack}),stopped])
  if(!result||typeof result.correct!=='boolean')throw Error(t('채점 결과를 확인할 수 없습니다.','No grading result.'))
  return result
 }finally{job.wake=undefined}
}
export class Session{
 jobs:Job[]=[]
 starting=false
 nextTick=0
 constructor(public board:Board,public changed:()=>void){}
 private cancel(j:Job){
  if(j.stop)return
  j.stop=true
  j.wake?.()
  if(j.id)invoke('cancel_request',{id:j.id}).catch(toast)
 }
 setDrain(){
  const b=this.board
  b.drain=!b.drain
  // A reconnecting worker has no answer to drain. Do not cancel other active
  // slots, including other questions of the same model.
  if(b.drain)for(const j of this.jobs)if(j.state)this.cancel(j)
  this.update(true)
 }
 stop(line?:Line,idx?:number){
  for(const j of this.jobs){
   if((line&&j.line!==line)||(idx!==undefined&&idx!==j.idx)||j.stop||!j.line.live)continue
   this.cancel(j)
  }
  if(!line&&idx===undefined&&$('#stop'))$('#stop').textContent=t('중지 중…','Stopping…')
 }
 update(force=false){
  if(force){
   clearTimeout(this.nextTick);this.nextTick=0;this.board.refresh()
   const stalled=new Map<Line,Job[]>()
   for(const j of this.jobs){
    if(!j.line.live||!j.state)continue
    if(!stalled.has(j.line))stalled.set(j.line,[])
    stalled.get(j.line)!.push(j)
   }
   for(const [line,workers] of stalled){
    const label=$('#transport [data-track="'+this.board.lines.indexOf(line)+'"]')
    if(label){
     const status=document.createElement('span')
     status.className='retryLabel';status.textContent=workers[0].state!+(workers.length>1?' × '+workers.length:'');label.append(status)
    }
   }
   this.board.draw();return
  }
  if(!this.nextTick)this.nextTick=window.setTimeout(()=>{this.nextTick=0;this.board.draw()},80)
 }
 async launch(conns:Connection[],mode:Mode,keep:Line[]){
  if(!conns.length||this.jobs.length||this.starting)throw Error('No free endpoint')
  const b=this.board
  const policy=b.pack.policy
  if(policy)for(const c of conns){
   const s=c.run?.run.settings??c.settings
   if(s.max_tokens!==cap(policy)||s.extra?.max_completion_tokens!==undefined)throw Error(b.pack.name+' · '+cap(policy)+' tokens')
  }
  if(conns.some(c=>c.run)){
   const projects=await invoke<{id:string,ids:string[],pack:string}[]>('list_projects')
   for(const c of conns)if(c.run){
    const owners=projects.filter(p=>p.ids.includes(c.run!.run.id))
    if(owners.length!==1||owners[0].id!==b.projectId||owners[0].pack!==b.pack.hash)
     throw Error(t('이 프로젝트의 실행 기록만 이어갈 수 있습니다.','Only runs owned by this project can be resumed.'))
   }
   if(this.jobs.length||this.starting)throw Error('No free endpoint')
  }
  const queues:Queue[]=[],seen=new Set<string>()
  for(const c of conns){
   const {start,end,seed,execution,concurrency,settings}=c
   if(![start,end,seed,concurrency].every(Number.isSafeInteger)||start<0||end>=b.pack.items.length||end<start||seed<0||seed>4294967295||concurrency<1)
    throw Error(t('문항 범위와 동시 요청 수, 시드를 확인하세요.','Check the range, concurrent requests and seed.'))
   const r:Run=c.run?.run??{app:version,id:crypto.randomUUID(),model:c.model,publicName:c.publicName,label:c.label||c.model,pack:b.pack.hash,mode,created:Date.now(),settings:{...settings,start,end,seed,execution,concurrency},endpoint:loopbackEndpoint(c.url)}
   if(c.run&&(!b.projectId||!b.lines.includes(c.run)||!resumeCount(c.run,mode)||r.model!==c.model))throw Error(t('현재 프로젝트에서 이어갈 수 없는 기록입니다.','Cannot resume this run in the current project.'))
   if(seen.has(r.id)||r.pack!==b.pack.hash)throw Error(t('실행 기록이 중복되거나 문제집이 다릅니다.','Duplicate run or mismatched pack.'))
   seen.add(r.id)
   const line=c.run??group(r,[],b.pack.items.length)
   const pending:number[]=[]
   for(let idx=start;idx<=end;idx++)if(line.items[idx].slice(0,mode.count).filter(counted).length<mode.count)pending.push(idx)
   if(!pending.length)continue
   const workers=Array.from({length:Math.min(concurrency,pending.length)},():Job=>({line,connection:c}))
   queues.push({line,connection:c,pending,cursor:0,workers})
  }
  if(!queues.length)throw Error(t('선택한 범위는 이미 완료됐습니다.','Range already complete.'))
  this.starting=true
  try{
   for(const {line,connection:c} of queues){
    if(!c.run&&c.execution==='independent')line.run.settings!.lanes=conns.filter(x=>x.url===c.url&&x.model===c.model&&x.execution==='independent').length
    if(!c.run)await invoke('save_run',{meta:line.run})
    if(c.profileId&&b.projectId){
     try{linkProfile(b.projectId,line,mode,c.profileId)}catch(e){toast(e)}
    }
   }
  }finally{this.starting=false}
  this.starting=true
  try{
   await Promise.all(queues.map(({line,connection:c})=>beginCommunity(b.pack,line,c.url,!!c.run,mode,line.run.settings?.lanes||1,c.key)))
   if(!conns[0].run&&pendingRecipe?.header.pack===b.pack.hash)consumeRecipe()
  }catch(e){toast(e)}finally{this.starting=false}
  b.drain=false
  this.jobs=queues.flatMap(q=>q.workers)
  const newLines=queues.map(q=>q.line)
  b.lines=[...keep,...newLines.filter(l=>!keep.includes(l))]
  b.mode=mode
  for(const q of queues){q.line.live=true;q.line.current=q.pending[0];q.line.concurrency=q.workers.length;q.line.error=undefined}
  b.idx=queues[0].pending[0];b.pos=b.idx+1;b.pinned=false;b.panel.selected=b.lines.indexOf(newLines[0]);b.panel.tab='questions'
  modal().close();this.changed()
  try{await Promise.allSettled(queues.map(async q=>{
    try{await Promise.allSettled(q.workers.map(async j=>{
     try{await this.run(j,q)}
     catch(e){
      if(!q.line.error){q.line.error=String(e);toast(q.line.run.label+' · '+String(e))}
      for(const peer of q.workers)if(peer.state)this.cancel(peer)
     }
    }))}
    finally{q.connection.key='';q.line.live=false;q.line.concurrency=undefined;this.update(true);finishCommunity(q.line)}
  }))}finally{
   this.jobs=[];b.drain=false
   if(!b.pinned)b.pos=b.complete?b.pack.items.length:(b.lines[b.panel.selected]?.current??b.idx)+1
   this.update(true);this.changed()
   offerAfterRun(newLines)
  }
 }
 async request(j:Job,a:Attempt,d:Detail){
  const {connection:c,line:l}=j,settings=l.run.settings!,question=this.board.pack.items[a.idx],prompt=question.prompt
  const policy=this.board.pack.policy
  const recommended_tokens=policy?(question.recommended_tokens??policy.recommended_tokens):undefined
  // Keep one logical request and seed across transport retries. The server
  // decides whether to honour Idempotency-Key. Never replay scoring or storage.
  const retry_key=c.reconnect?crypto.randomUUID():undefined
  let failures=0
  while(!j.stop){
   const id=crypto.randomUUID()
   j.id=id
   if(failures){
    j.state=t('재연결 중','Reconnecting')
    a.note=j.state
    this.update(true)
   }
   const stream=new Channel<Chunk>()
   stream.onmessage=chunk=>{
    if(j.stop||j.id!==id)return
    if(chunk.live)observe(a,chunk.live)
    if(!chunk.text&&!chunk.reasoning){
     // Timing-only events don't advance the text cursor or contaminate saved points.
     if(!chunk.live){
      a.tokens=chunk.tokens??a.tokens
      a.prompt_tokens=chunk.prompt_tokens??a.prompt_tokens
      a.prefill_tps=chunk.prefill_tps??a.prefill_tps
      a.decode_tps=chunk.decode_tps??a.decode_tps
      if(chunk.source)a.source=chunk.source
     }
     this.update();return
    }
    const recovered=!!j.state
    if(recovered){j.state=undefined;a.note=''}
    d.text+=chunk.text;d.reasoning+=chunk.reasoning
    a.elapsed_ms=chunk.ms
    a.first_ms=chunk.first_ms??a.first_ms
    a.prompt_tokens=chunk.prompt_tokens??a.prompt_tokens
    a.tokens=chunk.tokens??a.tokens
    a.prefill_tps=chunk.prefill_tps??a.prefill_tps
    a.decode_tps=chunk.decode_tps??a.decode_tps
    a.source=chunk.source;a.more=chunk.more??a.more
    d.points!.push([Math.round(chunk.ms),d.text.length,d.reasoning.length,chunk.tokens??null])
    this.update(recovered)
   }
   try{
    const result=await invoke<Attempt&Detail>('generate',{timeLimit:policy?.time_limit_seconds??null,config:{...settings,recommended_tokens,max_tokens:policy?cap(policy,recommended_tokens):settings.max_tokens,id,url:c.url,key:c.key,model:c.model,retry_key,extra:settings.extra||{}},seed:a.seed,prompt,stream})
    j.state=undefined;a.note=''
    return result
   }catch(e){
    if(j.stop)throw 'cancelled'
    const msg=String(e)
    if(msg==='pack_deadline')return {...a,text:d.text,reasoning:d.reasoning,finish:'pack_deadline'}
    if(this.board.pack.policy?.time_limit_seconds||!msg.startsWith(connectionError))throw e
    if(this.board.drain){j.stop=true;throw 'cancelled'}
    if(!c.reconnect||l.error)throw msg.slice(connectionError.length)
   }finally{endObservation(a);j.id=undefined}
   // Don't leave partial text or live telemetry on the board during backoff.
   Object.assign(a,{tokens:null,first_ms:null,prompt_tokens:null,elapsed_ms:null,prefill_tps:null,decode_tps:null,source:undefined,more:undefined})
   d.text='';d.reasoning='';d.points=[]
   const seconds=Math.min(60,2**Math.min(6,++failures))
   j.state=t('연결 끊김 · '+seconds+'초 후 재시도','Disconnected · retry in '+seconds+'s')
   a.note=j.state+' · #'+(a.idx+1)+' / '+(a.rep+1)+' · '+t('재시도 ','Retry ')+failures
   this.update(true)
   await retryDelay(j,seconds)
  }
  throw 'cancelled'
 }
 async run(j:Job,q:Queue){
  const {line:l}=j, b=this.board, settings=l.run.settings!
  // Claim one whole question before awaiting. All its repetitions stay on
  // this worker, so no two workers can claim a row or write reps out of order.
  while(!j.stop&&!b.drain&&!l.error&&q.cursor<q.pending.length){
   const idx=q.pending[q.cursor++]
   for(let rep=0;rep<b.mode.count&&!j.stop;rep++){
    if(b.drain||l.error)return
    if(counted(l.items[idx][rep]))continue
    const prev=l.items[idx][rep], seed=prev?.seed??((settings.seed+idx+rep*1000)>>>0)
    if(!b.active.some(slot=>slot.line===l&&slot.idx===l.current))l.current=idx
    const d:Detail={text:'',reasoning:'',points:[]}
    const slot={line:l,idx,rep,content:d}
    j.idx=idx
    b.active.push(slot)
    const a:Attempt={idx,rep,seed,status:'running',tokens:null,note:''}
    l.items[idx][rep]=a
    try{
     this.update(true)
     const out=await this.request(j,a,d)
     if(j.stop)return
     const {text,reasoning,...metrics}=out
     d.text=text;d.reasoning=reasoning
     Object.assign(a,metrics)
     // Keep the visible slot provisional until the complete, graded row has
     // committed. Neither errors nor a partial answer are a scored attempt.
     const final:Attempt={...a}
     if(a.finish==='pack_deadline'){final.status='fail';final.note='문항 시간 초과';final.note_en='Time limit exceeded'}
     else if(a.finish==='loop_reasoning'||a.finish==='loop_answer'){
      final.status='fail'
      final.note=a.finish==='loop_reasoning'?'추론 반복 감지 · 생성 중단':'답변 반복 감지 · 생성 중단'
      final.note_en=a.finish==='loop_reasoning'?'Reasoning loop · generation stopped':'Answer loop · generation stopped'
     }
     else if((b.pack.policy&&(a.tokens??0)>cap(b.pack.policy,b.pack.items[idx].recommended_tokens))||a.finish==='length'||a.finish==='max_tokens'){
      if(b.pack.policy&&(a.tokens??0)>cap(b.pack.policy,b.pack.items[idx].recommended_tokens))final.finish='pack_tokens'
      final.status='limit';final.note=t('생성 토큰 한도에 도달했습니다.','Generation reached the token limit.')
     }
     else if(!a.finish||!['eos','stop','done'].includes(a.finish)){throw Error('finish_reason: '+a.finish)}
     else{
       a.note=t('채점 중','Grading');this.update()
       const v=await gradeAttempt(j,idx,text,b.pack.hash)
       final.status=v.correct?'pass':'fail';final.note=v.note||verdict(final.status)
       if(v.note_en)final.note_en=v.note_en
     }
     if(j.stop)return
     j.id=crypto.randomUUID()
     a.note=t('저장 중','Saving');this.update()
     await invoke('save_attempt',{id:l.run.id,attempt:final,detail:d,requestId:j.id})
     // Once the commit won the race, preserve it even if Stop was pressed
     // while the IPC response was returning. The loop won't start a new row.
     l.items[idx][rep]=final
    }catch(e){
     if(j.stop&&String(e)==='cancelled')return
     throw e
    }finally{
     const row=l.items[idx]
     if(row[rep]===a){
      if(prev)row[rep]=prev
      else{delete row[rep];while(row.length&&!row[row.length-1])row.pop()}
     }
     j.state=undefined;j.id=undefined;j.wake=undefined;j.idx=undefined
     b.active=b.active.filter(v=>v!==slot)
     if(l.current===idx)l.current=b.active.find(v=>v.line===l)?.idx??idx
     this.update(true)
    }
   }
  }
 }
}
const field=(name:string,caption:string,value:number|undefined,attrs='')=>`<label>${caption}<input type="number" name="${name}" value="${value??''}" required ${attrs}></label>`
const defaults:Settings={max_tokens:32768,temperature:1,top_p:.95,seed:1000}
type ModelInfo={id:string,context?:number,efforts:string[]|null,default:string|null}
const effortOptions=['none','minimal','low','medium','high','xhigh','max']
type Options=Record<string,unknown>
const isObject=(x:unknown):x is Options=>!!x&&typeof x==='object'&&!Array.isArray(x)

// One server owns its sampling and reasoning settings. Extra JSON and the
// dedicated controls edit the same wire fields, never two competing overlays.
import {tokenShortcuts} from './tokenLimit'
function inference(host:HTMLElement,original:Settings|undefined,saved:Run[],sync:()=>void,preset?:Settings,policy?:PackPolicy|null,limits:number[]=[]){
 const server=t('서버 기본','Server default')
 const numberField=(key:string,label:string,attrs:string)=>`<label>${label}<input class="${key}" type="number" ${attrs}></label>`
 host.innerHTML=`
  <div class="flow"><strong>${t('추론 설정','Reasoning')}</strong>
   ${original?'<small>'+t('기존 설정 유지 · 변경하려면 새 모델 추가','Original settings · Start a new run to edit')+'</small>':saved.length?
   '<select class="copyInference" aria-label="'+t('설정 가져오기','Load settings')+'"><option value="">'+t('설정 가져오기','Load settings')+'</option><option value="-1">'+t('기본값으로 초기화','Reset to defaults')+'</option>'+saved.map((r,i)=>'<option value="'+i+'">'+esc(r.label)+' · '+new Date(r.created).toLocaleString()+'</option>').join('')+'</select>':''}
  </div>
  <fieldset ${original?'disabled':''}>
   <div class="thinkFields">
    <label title="chat_template_kwargs.enable_thinking">${t('생각 모드','Thinking')}<select class="think"><option value="">${server}</option><option value="true">${t('켜기','On')}</option><option value="false">${t('끄기','Off')}</option></select></label>
    <label title="reasoning_effort">${t('추론 강도','Reasoning effort')}<select class="effort"><option value="">${server}</option>${effortOptions.map(v=>'<option>'+v+'</option>').join('')}<option value="@">${t('직접 입력','Custom')}</option></select></label>
    <label class="directEffort" hidden>reasoning_effort<input class="custom" autocomplete="off" spellcheck="false"></label>
   </div>
   <small class="serverContext" hidden></small>
   <details class="sampling"><summary>${t('샘플링','Sampling')} <span></span></summary>
    <div class="sampleFields">
     ${numberField('temp','Temperature','min="0" step="any" required')}
     ${numberField('topP','Top P','min="0" max="1" step="any" required')}
     ${numberField('topK','Top K','step="1" placeholder="'+server+'"')}
     ${numberField('minP','Min P','min="0" max="1" step="any" placeholder="'+server+'"')}
     ${numberField('maxTokens','Max tokens','min="1" max="4294967295" required')}
     ${numberField('sampleSeed','Seed','min="0" max="4294967295" required')}
    </div>
    <label>${t('추가 요청 옵션','Request fields')} · JSON<textarea class="extra" rows="3" spellcheck="false"></textarea></label>
    <small>${t('추론 설정과 JSON은 함께 바뀝니다. 시드나 사용량을 보내지 않으려면 null을 사용하세요.','Reasoning controls and JSON stay in sync. Use null to omit seed or stream_options.')} {"seed":null,"stream_options":null}</small>
   </details>
  </fieldset><small class="settingsError errorMsg" role="alert" hidden></small>`
 const input=(s:string)=>host.querySelector<HTMLInputElement>('.'+s)!
 const effort=host.querySelector<HTMLSelectElement>('.effort')!,think=host.querySelector<HTMLSelectElement>('.think')!
 const raw=host.querySelector<HTMLTextAreaElement>('.extra')!, custom=input('custom')
 const error=host.querySelector<HTMLElement>('.settingsError')!, panel=host.querySelector<HTMLDetailsElement>('.sampling')!
 const report=(e?:unknown)=>{error.hidden=!e;error.textContent=e?String(e):''}
 const read=():Options=>{
  const x:unknown=JSON.parse(raw.value.trim()||'{}')
  if(!isObject(x))throw Error(t('추가 옵션에는 JSON 객체를 입력하세요.','Request fields must be a JSON object.'))
  return x
 }
 const presets=tokenShortcuts(input('maxTokens'))
 if(!original&&!policy)raw.parentElement!.before(presets)
 const show=(x:Options)=>{
  const limit=input('maxTokens'),baseSeed=input('sampleSeed')
  if(!limit.readOnly)limit.dataset.base=limit.value
  if(typeof x.max_completion_tokens==='number')limit.value=String(x.max_completion_tokens)
  else if(limit.readOnly)limit.value=limit.dataset.base!
  limit.readOnly=!!policy||'max_completion_tokens' in x
  if(policy){
   limit.value=String(cap(policy))
   if(limits.length>1){
    limit.type='text'
    limit.value=limits.map(n=>n.toLocaleString('en-US')).join(' / ')
   }
  }
  presets.style.display=limit.readOnly?'none':'flex'
  limit.parentElement!.firstChild!.textContent=policy?'Max tokens · '+(limits.length>1?t('문항별','Per item'):policy.recommended_tokens+' × '+policy.multiplier)+' · '+(policy.time_limit_seconds?policy.time_limit_seconds+'s':t('시간 제한 없음','No deadline')):limit.readOnly?'Max tokens · JSON':'Max tokens'
  baseSeed.readOnly=x.seed===null||x.seed===false
  const seed=baseSeed.readOnly?t('시드 생략','No seed'):'Seed '+baseSeed.value
  baseSeed.parentElement!.firstChild!.textContent=baseSeed.readOnly?seed:'Seed'
  panel.querySelector('span')!.textContent=['T '+input('temp').value,'Top P '+input('topP').value,
   ...('top_k' in x?['Top K '+x.top_k]:[]),...('min_p' in x?['Min P '+x.min_p]:[]),
   (!policy&&limit.readOnly?'max_completion_tokens ':'')+limit.value+' tokens',seed].join(' · ')
 }
 const selectEffort=()=>{
  input('directEffort').hidden=effort.value!=='@'
  custom.required=effort.value==='@'
 }
 let supported=effortOptions
 const reflect=(x:Options)=>{
  const v=x.reasoning_effort
  effort.value=typeof v==='string'?(supported.includes(v)?v:'@'):''
  custom.value=effort.value==='@'?String(v):''
  selectEffort()
  const flag=isObject(x.chat_template_kwargs)?x.chat_template_kwargs.enable_thinking:undefined
  think.value=typeof flag==='boolean'?String(flag):''
  input('topK').value=typeof x.top_k==='number'?String(x.top_k):''
  input('minP').value=typeof x.min_p==='number'?String(x.min_p):''
  show(x)
 }
 const fill=(s:Settings)=>{
  input('temp').value=String(s.temperature);input('topP').value=String(s.top_p)
  input('maxTokens').readOnly=false
  input('maxTokens').value=String(s.max_tokens);input('sampleSeed').value=String(s.seed)
  raw.value=JSON.stringify(s.extra??{},null,2)
  reflect(s.extra??{});report()
 }
 fill(original??preset??defaults)
 if(original)return ()=>original
 host.addEventListener('modelInfo',event=>{
  const info=(event as CustomEvent<ModelInfo|undefined>).detail
  const windowInfo=host.querySelector<HTMLElement>('.serverContext')!
  windowInfo.hidden=!info?.context
  windowInfo.textContent=info?.context?t('서버 문맥 한도 · ','Server context · ')+info.context.toLocaleString()+' tok':''
  supported=info?.efforts?[...new Set(info.efforts)]:effortOptions
  effort.replaceChildren(new Option(server+(info?.default?' · '+info.default:''),''),
   ...supported.map(v=>new Option(v,v)),new Option(t('직접 입력','Custom'),'@'))
  try{reflect(read())}catch(e){report(e)}
 })
 const load=host.querySelector<HTMLSelectElement>('.copyInference')
 if(load)load.onchange=()=>{
  if(!load.value)return
  fill(saved[Number(load.value)]?.settings??(policy?preset:undefined)??defaults)
  load.value='';sync()
 }
 const validate=(x:Options)=>{
  const reserved=['model','messages','n','max_tokens','temperature','top_p'].filter(k=>k in x)
  if('seed' in x&&x.seed!==null&&x.seed!==false)reserved.push('seed')
  if(reserved.length)throw Error(t('JSON에서 중복 설정을 빼주세요. ','Remove duplicate request fields from JSON. ')+reserved.join(', '))
  if('reasoning_effort' in x&&(typeof x.reasoning_effort!=='string'||!x.reasoning_effort.trim()))throw Error('reasoning_effort · '+t('값을 입력하세요.','Enter a value.'))
  const kwargs=x.chat_template_kwargs
  if('chat_template_kwargs' in x&&(!isObject(kwargs)||('enable_thinking' in kwargs&&typeof kwargs.enable_thinking!=='boolean')))throw Error('chat_template_kwargs · {"enable_thinking": true / false}')
  if('top_k' in x&&!Number.isSafeInteger(x.top_k))throw Error('top_k · '+t('정수를 입력하세요.','Enter an integer.'))
  if('min_p' in x&&(typeof x.min_p!=='number'||x.min_p<0||x.min_p>1))throw Error('min_p · 0 – 1')
  if('max_completion_tokens' in x&&(!Number.isSafeInteger(x.max_completion_tokens)||Number(x.max_completion_tokens)<1))throw Error('max_completion_tokens · '+t('양의 정수를 입력하세요.','Enter a positive integer.'))
 }
 host.oninput=e=>{
  if(e.target===load)return
  try{
   const x=read()
   if(e.target===raw)reflect(x)
   else{
    if(e.target===effort||e.target===custom){
     selectEffort()
     if(isObject(x.chat_template_kwargs)){
      delete x.chat_template_kwargs.enable_thinking
      if(!Object.keys(x.chat_template_kwargs).length)delete x.chat_template_kwargs
     }
     think.value=''
     if(effort.value)x.reasoning_effort=effort.value==='@'?custom.value.trim():effort.value
     else delete x.reasoning_effort
    }else if(e.target===think){
     if(think.value){delete x.reasoning_effort;effort.value='';custom.value='';selectEffort()}
     if('chat_template_kwargs' in x&&!isObject(x.chat_template_kwargs))throw Error(t('JSON의 chat_template_kwargs를 확인하세요.','Check chat_template_kwargs in JSON.'))
     const args=isObject(x.chat_template_kwargs)?x.chat_template_kwargs:{}
     if(think.value)args.enable_thinking=think.value==='true'
     else delete args.enable_thinking
     if(Object.keys(args).length)x.chat_template_kwargs=args
     else delete x.chat_template_kwargs
    }else if(e.target===input('topK')||e.target===input('minP')){
     const field=e.target as HTMLInputElement,key=field===input('topK')?'top_k':'min_p'
     if(field.value)x[key]=field.valueAsNumber
     else delete x[key]
    }
    raw.value=JSON.stringify(x,null,2)
    show(x)
   }
   validate(x);report()
  }catch(e){report(e)}
 }
 return ()=>{
  try{
   const extra=read();validate(extra)
   if(!error.hidden)throw error.textContent
   if(!input('maxTokens').checkValidity())throw Error(t('최대 출력 토큰은 양의 정수로 입력하세요.','Enter a positive integer for max tokens.'))
   return {max_tokens:policy?cap(policy):Number(input('maxTokens').dataset.base),seed:input('sampleSeed').valueAsNumber,
    top_p:input('topP').valueAsNumber,temperature:input('temp').valueAsNumber,extra}
  }catch(e){report(e);panel.open=true;host.scrollIntoView({block:'center'});throw e}
 }
}
export function setup(session:Session,resume:boolean,focus?:Line){

 const b=session.board,size=b.pack.items.length,project=b.projectId
 if(session.jobs.length||session.starting)return
 let profiles:Profile[]=[]
 try{profiles=projectProfiles(project,b.lines)}catch(e){toast(e)}
 const eligible=b.lines.filter(l=>resumeCount(l,b.mode)>0)
 const pending=resume?eligible:[]
 if(resume&&!pending.length){toast(t('이어서 실행할 기록이 없습니다.','Nothing to resume.'));return}
 const recipe=!resume&&pendingRecipe?.header.pack===b.pack.hash?pendingRecipe?.header:null
 const mode:Mode=recipe?.mode??(resume||b.mode.kind!=='archive'?b.mode:quick)
 const saved=b.lines.map(l=>l.run).filter(r=>!!r.settings&&!r.archive&&!(r as Run&{imported?:boolean}).imported)
 const readers=new WeakMap<HTMLElement,()=>Settings>()
 const saveConnections=new WeakMap<HTMLElement,()=>Promise<void>>()
 const sessionKey='tb-url:'+(project||'local')
 const lastUrl=loopbackEndpoint(sessionStorage.getItem(sessionKey)||'')||''
 let seq=0
 dialog(t('서버 연결 · 실행','Connect & run'),`
 <form id="setup" class="padded stack">
 <div class="flow"><div class="row">
 ${eligible.length?'<button type="button" id="resumeTab" class="'+(resume?'active':'bare')+'">'+t('기존 기록 이어서','Resume')+'</button>':''}
 <button type="button" id="newTab" class="${!resume?'active':'bare'}">${t('새 모델 추가','New run')}</button></div>
 ${project?'<button type="button" id="profileTab" class="bare tiny">'+icon('Settings2',15)+t('프로필 관리','Profiles')+'</button>':''}</div>

 ${!resume?'<div class="flow"><strong>OpenAI compatible</strong><button type="button" class="tiny bare" id="add">'+icon('Plus',15)+t('병렬 모델 추가','Add parallel model')+'</button></div>':''}
 <div id="endpoints" class="stack"></div>
 <div class="trio">
 <label><span class="row">${t('평가 모드','Mode')}${modeHelp()}</span><select name="kind" id="kind" ${resume?'disabled':''}>${modeSelect(mode,false)}</select></label>
 ${field('count',t('반복 횟수','Attempts'),mode.count,'min="1"')}${field('need',t('최소 정답 횟수','Required passes'),mode.need,'min="1"')}
 </div>
 <div class="flow"><h3>${esc(b.pack.name)} · ${size+t('문항',' questions')}</h3><small id="requestCount"></small></div>
 ${!resume&&b.lines.length?'<label class="check"><input type="checkbox" checked name="keep">'+t('현재 선택한 저장 기록과 함께 비교','Compare with the current saved results')+'</label>':''}
 <div id="setupError" class="errorMsg"></div><div class="flow"><small>${t('문제 원문을 지정한 서버에 전송합니다.','Prompts will be sent to the selected servers.')}</small><button class="primary" id="launch">${icon('Play')}${t('실행','Run')}</button></div></form>`)
 const form=$<HTMLFormElement>('#setup'),inp=(n:string)=>form.elements.namedItem(n) as HTMLInputElement
 if($('#resumeTab'))$('#resumeTab').onclick=()=>{if(!resume)setup(session,true)}
 $('#newTab').onclick=()=>{if(resume)setup(session,false)}
 if($('#profileTab'))$('#profileTab').onclick=()=>manageProfiles(project,b.lines,b.mode,focus,()=>setup(session,resume,focus))
 const endpoints=()=>Array.from(form.querySelectorAll<HTMLElement>('.endpoint'))
 const bounds=(el:Element)=>({
  start:el.querySelector<HTMLInputElement>('.runStart')!.valueAsNumber-1,
  end:el.querySelector<HTMLInputElement>('.runEnd')!.valueAsNumber-1
 })
 const range=(start=0,end=size-1)=>`<label>${t('시작 문항','First')}<input class="runStart" type="number" min="1" max="${size}" value="${start+1}" required></label><label>${t('끝 문항','Last')}<input class="runEnd" type="number" min="1" max="${size}" value="${end+1}" required></label>`
 const execution=(el:Element)=>el.querySelector<HTMLSelectElement>('.preset')!.value as Execution
 const spans=(el:Element)=>Array.from(el.querySelectorAll<HTMLElement>(execution(el)==='independent'?'.benchLane':'.runRange'))
 const sync=()=>{
  const k=$<HTMLSelectElement>('#kind').value
  const m=k==='quick'?quick:k==='standard'?standard:null
  if(m){inp('count').value=String(m.count);inp('need').value=String(m.need)}
  inp('count').readOnly=!!m||resume;inp('need').readOnly=!!m||resume
  const total=endpoints().reduce((sum,el,i)=>{
   const skip=resume&&!el.querySelector<HTMLInputElement>('.enabled')!.checked
   el.classList.toggle('skipped',skip)
   const kind=execution(el)
   el.querySelector<HTMLElement>('.parallelN')!.hidden=kind!=='parallel'
   el.querySelector<HTMLElement>('.runRange')!.hidden=kind==='independent'
   el.querySelector<HTMLElement>('.benchLanes')!.hidden=kind!=='independent'
   let subtotal=0
   for(const span of spans(el)){
    const {start,end}=bounds(span)
    const valid=Number.isInteger(start)&&Number.isInteger(end)&&start>=0&&end>=start&&end<size
    if(resume){
     const {first,total}=valid?remaining(pending[i].items,mode.count,start,end+1):{first:0,total:0}
     el.querySelector<HTMLElement>('.missing')!.textContent=!valid?t('범위 확인','Check range'):total?t('다음 '+(first+1)+'번 · '+total+'회 남음','Next #'+(first+1)+' · '+total+' left'):t('이 범위 완료','Range complete')
     subtotal+=total
    }else if(valid)subtotal+=(end-start+1)*+inp('count').value
    if(kind==='independent'){
     const name=el.querySelector<HTMLInputElement>('.label')!.value.trim()||el.querySelector<HTMLInputElement>('.model')!.value.trim()
     const label=span.querySelector<HTMLInputElement>('.laneLabel')!
     label.placeholder=(name||t('모델','Model'))+' #'+span.dataset.seq
     if(!label.dataset.edited)label.value=name?label.placeholder:''
     const seed=span.querySelector<HTMLInputElement>('.laneSeed')!
     const baseSeed=el.querySelector<HTMLInputElement>('.sampleSeed')!
     seed.readOnly=baseSeed.readOnly
     seed.parentElement!.firstChild!.textContent=seed.readOnly?t('시드 생략','No seed'):'Seed'
     if(!seed.dataset.edited)seed.value=String((baseSeed.valueAsNumber+(Number(span.dataset.seq)-1)*1000003)>>>0)
    }
   }
   el.classList.toggle('rangeDone',resume&&!subtotal)
   el.querySelectorAll<HTMLInputElement|HTMLButtonElement|HTMLSelectElement>('input:not(.enabled),button,select').forEach(field=>{
    const hold=resume&&field.matches('.preset,.slots')&&pendingCommunityRun(pending[i].run.id)
    if(hold)field.title=t('랭킹 등록 중인 기록은 처음 요청 방식을 유지합니다.','An enrolled run keeps its original request schedule.')
    field.disabled=hold||skip||!!field.closest('.execution [hidden],.inference [hidden]')||!!(resume&&!subtotal&&!field.closest('.execution'))
   })
   return sum+(skip?0:subtotal)
  },0)
  $<HTMLButtonElement>('#launch').disabled=!total||session.starting
  $('#requestCount').textContent=total.toLocaleString()+t('회 요청',' requests')
 }
 const add=(l?:Line)=>{
  const i=++seq
  const available=()=>profiles.filter(p=>!l||p.model===l.run.model)
  const assigned=l?boundProfile(project,l,profiles):undefined
  const startUrl=assigned?.url||(l?(!project&&loopbackEndpoint(l.run.endpoint||''))||'':i===1?lastUrl:'')
  const el=document.createElement('div');el.className='box stack endpoint'
  el.innerHTML=`<div class="flow">${l?'<label class="check"><input class="enabled" type="checkbox" checked><strong>'+esc(l.run.label)+'</strong></label><small class="missing"></small>':'<strong>Server '+i+'</strong>'}${i>1&&!resume?'<button type="button" class="icon remove">'+icon('X')+'</button>':''}</div>
  ${localApiPicker()}
  <details class="endpointFields" open><summary>${t('연결 설정','Connection settings')}</summary>
  <div class="flow"><label class="grow">Base URL<input class="url" required placeholder="http://127.0.0.1:8080/v1" autocomplete="off" value="${esc(startUrl)}"></label><label style="width:28%">API key<input class="key" type="password" autocomplete="off" placeholder="${t('선택','Optional')}"></label>
  <button class="find" style="align-self:flex-end" type="button">${icon('RefreshCw',15)}${t('연결 확인','Check connection')}</button></div>
  <div class="pair"><label>${t('모델 ID','Model ID')}<input class="model" required autocomplete="off" value="${esc(l?.run.model)}" ${l?'readonly':''} placeholder="model-id"></label><label>${t('프로젝트 관리명','Local display name')}<input class="label" value="${esc(l?.run.label)}" ${l?'readonly':''} placeholder="${t('모델 ID 사용','Use model ID')}"></label></div>
   ${rankingNameField(l?l.run.publicName:assigned?.publicName,!!l)}
  </details>
  <div class="row">${keyOptions()}${project?'<button type="button" class="saveProfile tiny">'+icon('Plus',14)+t('서버 저장','Save server')+'</button>':''}</div>
  <div class="inference"></div>
  <div class="execution">
   <div class="execFields">
    <label class="presetLabel">${t('요청 방식','Request schedule')}<select class="preset">
     <option value="serial">${t('한 번에 하나','One at a time')}</option>
     <option value="parallel">${t('서로 다른 문항 동시 실행','Parallel questions')}</option>
     ${l?'':'<option value="independent">'+t('독립 벤치 동시 실행','Concurrent independent runs')+'</option>'}
    </select></label>
    <label class="parallelN" hidden>${t('동시 요청 수','Concurrency')}<input class="slots" type="number" min="1" required value="${l?.run.settings?.execution==='parallel'?l.run.settings.concurrency:3}"></label>
    <div class="runRange">${range(l?.run.settings?.start,l?.run.settings?.end)}</div>
   </div>
   <div class="benchLanes" hidden>
    <div class="flow"><small>${t('같은 서버와 모델로 각각 별도 기록을 만듭니다.','Each run uses the same server and model and saves its own results.')}</small>
    <button type="button" class="moreLane tiny">${icon('Plus',14)} ${t('벤치 추가','Add run')}</button></div>
   </div>
  </div>
  <div><label class="check"><input class="reconnect" type="checkbox"> ${t('연결이 끊기면 같은 회차 다시 요청','Retry the same attempt after a disconnect')}</label>
  <div class="reconnectHint">${t('이전 응답은 합치지 않습니다. 유료 서버는 재요청에 추가 비용이 들 수 있습니다.','A retry restarts the response. Paid servers may bill the new request.')}</div></div>
  <div class="hint status" role="status" hidden></div>`
  readers.set(el,inference(el.querySelector<HTMLElement>('.inference')!,l?.run.settings,saved,sync,recipe?.settings??(b.pack.policy?packSettings(b.pack.policy):undefined),b.pack.policy,b.pack.policy?[...new Set(b.pack.items.map(q=>cap(b.pack.policy!,q.recommended_tokens)))].sort((a,b)=>a-b):[]))
  if(l){
   if(focus)el.querySelector<HTMLInputElement>('.enabled')!.checked=focus===l
  }
  $('#endpoints').append(el)
  if(el.querySelector('.remove'))el.querySelector<HTMLButtonElement>('.remove')!.onclick=()=>{el.remove();sync()}
  const get=(name:string)=>el.querySelector<HTMLInputElement>('.'+name)!
  const lanes=get('benchLanes')
  let laneSeq=0
  const addLane=()=>{
   const lane=document.createElement('div')
   lane.className='benchLane';lane.dataset.seq=String(++laneSeq)
   const {start,end}=bounds(get('runRange'))
   lane.innerHTML=`<label>${t('표시 이름','Display name')}<input class="laneLabel" autocomplete="off"></label>${range(start,end)}<label>Seed<input class="laneSeed" type="number" required min="0" max="4294967295"></label><button type="button" class="icon" aria-label="${t('벤치 제거','Remove run')}">${icon('X',15)}</button>`
   lane.querySelectorAll<HTMLInputElement>('.laneLabel,.laneSeed').forEach(field=>field.oninput=()=>{field.dataset.edited='1'})
   const removals=()=>{
    const buttons=lanes.querySelectorAll<HTMLButtonElement>('.benchLane button')
    buttons.forEach(btn=>btn.hidden=buttons.length<=2)
   }
   lane.querySelector('button')!.onclick=()=>{lane.remove();removals();sync()}
   lanes.append(lane);removals()
  }
  get('moreLane').onclick=()=>{addLane();sync()}
  get('preset').value=recipe?.settings.execution??(l?.run.settings?.execution==='parallel'?'parallel':'serial')
  if(recipe)get('slots').value=String(recipe.settings.concurrency)
  get('preset').onchange=()=>{
   if(execution(el)==='independent'&&!lanes.querySelector('.benchLane'))for(let j=0;j<3;j++)addLane()
   sync()
  }
  if(recipe?.settings.execution==='independent')for(let z=0;z<recipe.settings.lanes;z++)addLane()
  const selector=el.querySelector<HTMLSelectElement>('.serverProfile')
  const chooseModel=modelChoices(get('model'),get('model').closest<HTMLElement>('.pair')!)
  let previousModel=get('model').value
  const status=(message:unknown)=>{const out=get('status');out.hidden=false;out.textContent=String(message)}
  const keys=bindKeyOptions(el,get('key'),project||'local',status)
  const selected=()=>available().find(p=>p.id===selector?.value&&p.url===get('url').value.trim()&&p.model===get('model').value.trim())
  let query=0
  let catalog:ModelInfo[]=[]
  const applyInfo=()=>el.querySelector('.inference')!.dispatchEvent(new CustomEvent('modelInfo',{detail:catalog.find(m=>m.id===get('model').value.trim())}))
  async function lookup(manual=false){
   if(!manual&&(l||!isLocal(get('url').value)||!get('model').value.trim()))return
   const task=++query
   if(manual)status(t('조회 중…','Connecting…'))
   try{
    const found=await invoke<ModelInfo[]>('models',{url:baseURL(get('url').value),key:apiKey(get('key').value,selected()),details:true})
    if(query!==task||!el.isConnected)return
    catalog=found
    const models=found.map(m=>m.id)
    chooseModel(models)
    if(!l&&models.length>1)fields.open=true
    applyInfo()
    if(manual)status(get('model').value&&!models.includes(get('model').value)?t('저장한 모델 ID가 목록에 없습니다.','Saved model not found.'):l?t('연결됨 · ','Connected · ')+l.run.model:models.length+t('개 모델',' models'))
   }catch(e){if(query===task&&manual)status(e)}
  }
  const resetTarget=()=>{
   catalog=[];applyInfo()
   query++;get('key').value='';keys.show(selected());get('status').hidden=true;chooseModel()
   get('reconnect').checked=isLocal(get('url').value)
  }
  get('url').oninput=()=>{if(selector)selector.value='';resetTarget()}
  get('label').oninput=()=>{if(selector&&!selected()?.hasKey)selector.value=''}
  get('model').oninput=()=>{
   if(selector?.value&&!selected()){selector.value='';keys.show()}
   if(!l&&get('model').value!==previousModel){
    if(get('label').value===previousModel)get('label').value=''
    get('publicName').value='';previousModel=get('model').value
   }
   applyInfo();sync()
  }
  get('model').onchange=()=>{if(!catalog.length)void lookup()}
  get('url').onchange=()=>void lookup()
  get('key').oninput=()=>{query++;catalog=[];chooseModel();applyInfo()}
  const fields=el.querySelector<HTMLDetailsElement>('.endpointFields')!
  const bind=(id?:string)=>bindLocalApi(r=>{
    get('url').value=r.url
    if(!l){
     const profile=available().find(p=>p.id===selector?.value)
     previousModel=get('model').value=r.model
     get('label').value=profile?.label||r.model
     get('publicName').value=profile?.publicName||''
    }
    fields.open=!l||!r.url||!r.model
    resetTarget();sync();void lookup()
  },el,available(),id,l?.run.model)
  bind(assigned?.id)
  const saveConnection=async()=>{
   const existing=selected()
   const saved=keys.check.checked&&existing?existing:saveProfile(project||'local',{url:get('url').value,model:get('model').value,label:get('label').value,publicName:get('publicName').value},undefined,l?{line:l,mode}:undefined)
   if(keys.check.checked){
    await changeKey(project||'local',saved,get('key').value)
    if(existing&&l&&project)linkProfile(project,l,mode,saved.id)
    if(!form.isConnected||!modal().open)return
    get('key').value=''
   }
   profiles=projectProfiles(project)
   bind(saved.id)
   keys.show(selected())
   status(l?l.run.label+t('에 연결을 저장했습니다.',' · Link saved.'):t('프로필을 저장했습니다.','Profile saved.'))
  }
  saveConnections.set(el,saveConnection)
  if(project&&selector)get('saveProfile').onclick=async()=>{
   if(form.inert)return
   form.inert=true
   try{await saveConnection()}catch(e){status(e)}finally{form.inert=false}
  }
  resetTarget()
  void lookup()
  get('find').onclick=()=>void lookup(true)
 }
 modal().addEventListener('close',()=>form.querySelectorAll<HTMLInputElement>('.key').forEach(input=>input.value=''),{once:true})
 if(resume)pending.forEach(add);else add()
 if(recipe){
  const banner=document.createElement('div');banner.className='flow'
  banner.textContent='#'+pendingRecipe.issue+' · '+recipe.profile.name+' · '+(recipe.profile.engine||'Legacy')+' · '+t('추론 설정 적용','Sampling settings applied')
  const reset=document.createElement('button');reset.type='button';reset.textContent=t('초기화','Reset')
  reset.onclick=()=>{consumeRecipe();setup(session,false)}
  banner.append(reset);form.prepend(banner)
 }
 if($('#add'))$('#add').onclick=()=>{add();sync()}
 form.oninput=sync;sync()
 form.onkeydown=e=>{if(e.key==='Enter'&&(e.target as HTMLElement).tagName==='INPUT')e.preventDefault()}
 form.onsubmit=async e=>{
  e.preventDefault();if(form.inert)return
  const put=$<HTMLButtonElement>('#launch');put.disabled=true
  try{
   const n=(s:string)=>Number(inp(s).value)
   if(n('need')>n('count')||n('count')>4294967295)throw Error(t('반복 횟수를 확인하세요.','Invalid attempt count.'))
   for(const el of endpoints()){
    if(el.classList.contains('skipped')||el.classList.contains('rangeDone')||!el.querySelector<HTMLInputElement>('.storeKey')?.checked)continue
    form.inert=true
    try{await saveConnections.get(el)!()}finally{form.inert=false}
    if(!form.isConnected||!modal().open)return
   }
   const conns=endpoints().flatMap<Connection>((el,i)=>{
    if(el.classList.contains('skipped'))return []
    if(bounds(el).start>bounds(el).end&&execution(el)!=='independent')throw Error(t('문항 범위를 확인하세요.','Invalid question range.'))
    if(el.classList.contains('rangeDone'))return []
    const val=(s:string)=>el.querySelector<HTMLInputElement>('.'+s)!.value.trim()
    const url=baseURL(val('url')),model=val('model'),reconnect=el.querySelector<HTMLInputElement>('.reconnect')!.checked
    if(pending[i]&&model!==pending[i].run.model)throw Error(t('기존 모델 ID와 다릅니다.','Model ID does not match the saved run.'))
    const profile=profiles.find(p=>p.id===el.querySelector<HTMLSelectElement>('.serverProfile')?.value&&p.url===url&&p.model===model)
    const profileId=profile?.id
    const kind=execution(el)
    const settings=readers.get(el)!()
    const publicName=val('publicName')?publicModelName(val('publicName')):undefined
    const base={url,publicName,key:apiKey(val('key'),profile),model,run:pending[i],reconnect,profileId,execution:kind,settings}
    return spans(el).map(span=>{
     const name=span.querySelector<HTMLInputElement>('.laneLabel')
     const label=name?name.value.trim()||name.placeholder:val('label')
     const seed=span.querySelector<HTMLInputElement>('.laneSeed')?.valueAsNumber??settings.seed
     return {...base,label,seed,...bounds(span),concurrency:kind==='parallel'?+val('slots'):1}
    })
   })
   if(!conns.length||conns.some(x=>!x.url||!x.model))throw Error('URL / Model ID')
   const m:Mode={kind:inp('kind').value as Mode['kind'],count:n('count'),need:n('need')}
   sessionStorage.setItem(sessionKey,loopbackEndpoint(conns[0].url)||'')
   if(perfBusy())return
   if(!resume){
    session.starting=true
    await new Promise<void>(done=>{modal().addEventListener('close',()=>done(),{once:true});modal().close()})
    try{if(!await beforeTruth(session,conns))return}finally{session.starting=false}
   }
   await session.launch(conns,m,resume||inp('keep')?.checked?b.lines:[])
  }catch(err){if($('#setupError')&&modal().open){$('#setupError').textContent=String(err);put.disabled=false}else toast(err)}
 }
}
