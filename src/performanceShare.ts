import {invoke} from '@tauri-apps/api/core'
import {dialog,modal,t,esc as h,icon,toast} from './ui'
import {signIn,connectedAccount,privateSystem} from './community'
import {rankingNameField,publicModelName} from './profiles'
import {modelPlaces,environmentPreview} from './community/rank.mjs'
import {Result,good,rate,summary,recordedSettings,tasks,menu,removePerformance} from './performanceRun'

type Public=Record<string,any>
type Entry={id:string,number:number,row:Public,created?:string}
const metric=(n?:number)=>Number.isFinite(n)?Number(n!.toFixed(1)):null
function describe(r:Result){
 const p=r.profile,w=p.hardware||{},m=p.system?.memory?.[0],ram=w.ram||p.ram
 const label=(v:any)=>typeof v==='string'&&v.trim()&&v.length<=110&&!/[\x00-\x1f<>\\/:@\u202a-\u202e\u2066-\u2069]|bearer |sk-|gh[pousr]_/i.test(v)?v.trim():'—'
 const s=summary(r),base=['conv','struct','prose'].every(k=>good(r.rows.find(x=>x.key===k)))
 const gpus=typeof w.gpu==='string'?w.gpu.split(' + ').map((v:string)=>v.split(' · ')):[]
 const driver=[...new Set(gpus.map((g:string[])=>g[2]).filter(Boolean))]
 const row:Public={suite:r.suite,date:new Date(r.created).toLocaleDateString('sv-SE'),seed:r.plan.seed,
  model:r.publicName||label(p.name&&p.name!=='Unnamed model'?p.name:r.model),quant:label(p.quant),
  bpw:p.bpw?Number(Number(p.bpw).toFixed(2)):null,GB:p.sizeBytes?Number((p.sizeBytes/1e9).toFixed(2)):null,
  gpu:label(gpus.map((g:string[])=>g.slice(0,2).join(' · ')).join(' + ')),driver:label(driver.join(' + ')),cpu:label(w.cpu||p.cpu),os:label(w.os||p.os),
  ram:label([ram&&Math.round(ram/(ram>100000?1073741824:1))+' GB',(m?.speed||w.speed)&&'RAM '+(m?.speed||w.speed)+' MT-s'].filter(Boolean).join(' ')),
  engine:label([p.engine,p.version].filter(Boolean).join(' ')),draft:label(p.draft),kv:label(p.kv),
  context:Number(p.context)||null,slots:Number(p.slots)||null,avg:base?metric(s.avg):null,
  peak:base?metric(s.peak):null,ttft:base&&s.first!=null?Math.round(s.first):null,tokens:base?s.total:null,
  acceptance:{},sampling:{}}
 for(const k of ['conv','struct','prose','chat','prefill','c1']){
  const c=recordedSettings(k==='prefill'?'p4':k,r)
  row.sampling[k]=[c.temperature,c.top_p,c.max_tokens,...(k==='chat'&&c.extra?.top_k!=null?[c.extra.top_k]:[])]
 }
 for(const x of r.rows){
  if(!good(x)||!menu.includes(x.key)||x.key==='sustain')continue
  const a=x.answers[0],v=a.more
  if(/^p\d/.test(x.key)&&(!a.prompt_tokens||v?.cached_tokens))continue
  if(x.key==='chat'){
   row.chars=Array.from(a.text||'').length
   row.chatTokens=a.tokens
  }
  row[x.key]=metric(rate(x))
  if(x.key in tasks&&v?.draft_proposed&&v.draft_accepted!=null)row.acceptance[x.key]=Number((100*v.draft_accepted/v.draft_proposed).toFixed(2))
 }
 if(p.capture){
  row.capture=p.capture
  row.effort=p.effortDefault||'default'
  // Official Performance task validation checks every request against the fixed plan.
  row.thinking='off'
  const answers=r.rows.flatMap(x=>x.answers)
  for(const [key,dest] of [['applied_effort','appliedEffort'],['applied_thinking','appliedThinking']]){
   const codes=answers.map(a=>a.more?.[key]).filter((x):x is number=>x!=null&&Number.isInteger(x))
   if(codes.length)row[dest]=[...new Set(codes)].sort().join(',')+' ('+codes.length+' of '+answers.length+')'
  }
 }
 const custom=r.plan.custom
 if(custom){
  row.preset='custom'
  const extra=custom.extra||{}
  row.effort=extra.reasoning_effort||'default'
  const think=(extra.chat_template_kwargs as {enable_thinking?:boolean}|undefined)?.enable_thinking
  row.thinking=think==null?'default':think?'on':'off'
  for(const key of 'top_k min_p repeat_penalty repetition_penalty frequency_penalty presence_penalty reasoning_budget max_completion_tokens timeout_sec'.split(' '))if(Number.isFinite(extra[key]))row[key]=extra[key]
 }
 return row
}
// The ranking schema requires each label. Use its missing-value marker.
function submission(row:Public){
 if(!privateSystem())return row
 return {...row,capture:'private',effort:row.preset?row.effort:'default',gpu:'—',driver:'—',cpu:'—',os:'—',ram:'—',engine:'—',draft:'—',kv:'—',context:null,slots:null}
}
function unavailable(r:Result,v:Public){
 if(r.state!=='done'||r.rows.length!==r.plan.keys.length||!r.rows.length||!r.rows.every(good))
  return t('선택한 측정을 모두 완료해야 합니다.','Complete all selected measurements first.')
 if(r.suite!=='truth-performance-v1'||!Number.isInteger(r.plan.seed)||r.plan.seed<0||r.plan.seed>4294967295||
   (r.plan.custom&&(r.plan.custom.seed!==r.plan.seed||!['default','none','minimal','low','medium','high','xhigh','max'].includes(v.effort)))||r.rows.some(x=>
   !menu.includes(x.key)||x.key==='sustain'||(x.key in tasks&&x.prompt!==tasks[x.key as keyof typeof tasks][2])||
   JSON.stringify(x.config)!==JSON.stringify(recordedSettings(x.key,r))))
  return t('공식 측정 항목과 저장된 실행 설정을 확인하세요.','Check official tasks and recorded settings.')
 if(v.chat!=null&&v.chars<5000)return t('Real Chat 답변이 5,000자 미만입니다.','Real Chat requires at least 5,000 characters.')
 if(r.rows.some(x=>!(v[x.key]>0))||v.avg!=null&&!(v.tokens>0))
  return t('유효한 속도와 토큰 수가 필요합니다. 캐시된 프리필은 제외됩니다.','Valid rates and token counts are required. Cached prefill is excluded.')
 return ''
}
const keyOf=(r:Result)=>r.id.replaceAll('-','')
function matchEntry(all:Entry[],r:Result,v:Public){
 const exact=all.find(x=>x.id===keyOf(r))
 if(exact)return exact
 if(r.plan.custom||r.plan.seed!==1512)return
 // The manually imported results predate run IDs. Never infer ownership from a model name.
 if(!(v.avg>0&&v.tokens>0))return
 const matches=all.filter(x=>x.number<=0&&['avg','tokens','conv','struct','prose','chat','chars','chatTokens','GB'].every(k=>x.row[k]===v[k]))
 return matches.length===1?matches[0]:undefined
}
type Place={world:number,local:number}
function placements(board:Public[]){
 const runs=board.map((r,i)=>({...r,issue:i+1,header:{profile:{name:r.model,quant:r.quant,bpw:r.bpw}}}))
 const places=modelPlaces(runs,'avg','p16')
 const result=new Map<Public,Place>()
 board.forEach((row,i)=>{
  const place=places.get(i+1)
  if(place)result.set(row,place)
 })
 return result
}
const notice=()=>t('월드 랭킹에서 내리면 다음 갱신 때 목록에서 빠집니다. GitHub 변경 이력과 기존 복사본은 남을 수 있습니다.','Withdrawal takes effect on refresh. GitHub history and prior copies may remain.')
const label=(v:Public)=>h([v.model,v.quant,v.date,v.avg!=null?v.avg+' tok/s':'',v.draft].filter(Boolean).join(' · '))
const send=(login:string,action:string,id='',row:Public={},number=0)=>invoke<any>('performance_share',{action,login,id,row,number})
async function entries(login:string){
 const issues:Entry[]=await send(login,'list')
 const seeds=login==='yunjingyu'?await invoke<Public[]>('community_read',{resource:'performance_base'}):[]
 const all=issues.filter(x=>!x.row?.withdraw&&x.row?.suite==='truth-performance-v1')
 for(const row of seeds)if(row.id){
  const request=issues.find(x=>x.id===row.id&&x.row?.withdraw===true)
  all.push({id:row.id,row,number:request?-request.number:0})
 }
 return all
}
async function withdraw(login:string,x:Entry){
 if(x.number<0)await send(login,'remove',x.id,{withdraw:true},-x.number)
 else if(x.number)await send(login,'remove',x.id,x.row,x.number)
 else await send(login,'hide',x.id,{withdraw:true})
}
// One lookup for the whole screen, including old runs. Only the confirmation
// dialog can submit changes. Background refreshes never initiate GitHub login.
export class PerformanceRanks {
 private account=''
 private own:Entry[]=[]
 private board:Public[]=[]
 private places=new Map<Public,Place>()
 private loaded=false
 private failed=false
 private serial=0
 private timer=0
 private descriptions=new WeakMap<Result,Public>()
 constructor(private paint:()=>void){}
 stop(){clearTimeout(this.timer);this.serial++}
 async refresh(boardOnly=false){
  this.stop()
  const serial=this.serial
  try{
   const login=boardOnly?this.account:await connectedAccount()
   if(serial!==this.serial)return
   const [own,board]=await Promise.all([boardOnly?this.own:login?entries(login):[],invoke<Public[]>('community_read',{resource:'performance'})])
   if(serial!==this.serial)return
   this.places=placements(board)
   this.board=board;this.account=login;this.own=own;this.failed=false
  }catch{this.failed=true}
  if(serial!==this.serial)return
  this.loaded=true
  this.paint()
  // Poll the public feed only. Recheck ownership on opening the list or a dialog.
  if(this.failed||this.own.length)this.timer=window.setTimeout(()=>void this.refresh(!this.failed),60000)
 }
 button(r:Result,index?:number,disabled=false){
  let v=this.descriptions.get(r)
  if(!v){v=describe(r);this.descriptions.set(r,v)}
  const linked=matchEntry(this.own,r,v)
  const published=this.board.find(x=>x.id===(linked?.id??keyOf(r))&&
   (!this.account||linked&&x.user===this.account)&&(!linked?.number||x.issue===linked.number))
  const place=published&&this.places.get(published)
  let state='linked',text=t('순위 확인 중','Checking'),hint=''
  if(!navigator.onLine||this.failed){
   text=t('순위 미확인','Unavailable');hint=t('연결을 확인한 뒤 다시 시도하세요.','Check your connection and retry.')
  }else if(!this.loaded)disabled=true
  else if(linked&&linked.number<0)text=t('다시 공개','Republish')
  else if(published){
   if(place){
    state='ranked'
    text=place.world?t('월드 ','World ')+'#'+place.world:t('모델 내 ','In model ')+'#'+place.local
    hint=t('전체 환경 · 평균 디코드 · 모델 내 ','All environments · mean decode · within model ')+'#'+place.local
    if(place.world)hint+=' · '+t('월드 ','World ')+'#'+place.world
   }else{text=t('등록 완료','Published');hint=t('평균 디코드를 측정하지 않은 기록입니다.','Mean decode was not measured.')}
  }else if(linked){
   const stale=linked.created&&Date.now()-Date.parse(linked.created)>900000
   text=stale?t('등록 확인','Check entry'):t('집계 중','Updating')
   hint=t('월드 랭킹 반영 대기','Awaiting ranking refresh')+' · #'+linked.number
  }else{
   hint=unavailable(r,v)
   if(hint){state='wait';disabled=true;text=r.state==='done'?t('등록 불가','Ineligible'):t('완료 후 등록','Finish to post')}
   else{state='post';text=t('랭킹 등록','Publish')}
  }
  const where=index==null?'data-pf="sharing"':'data-share="'+index+'"'
  return '<button type="button" '+where+' class="runRank '+state+'" title="'+h(hint||text)+'" aria-label="'+h([r.label||r.model,text,hint].filter(Boolean).join(' · '))+'" '+(disabled?'disabled':'')+'>'+icon(state==='post'?'Upload':'ChartNoAxesCombined',15)+h(text)+'</button>'
 }
}

export function manage(r:Result|undefined,del:boolean,refresh:(removed:boolean)=>void){
 const v=r&&describe(r)
 const title=del?t('성능 기록 삭제','Delete measurement'):r?t('월드 랭킹','World rankings'):t('내 공개 기록','My public results')
 dialog(title,'<div class="padded stack pfManage">'+(v?'<strong id="pfIdentity">'+h(r?.label)+'</strong>':'')+
  (del?'<label class="check"><input type="checkbox" id="pfLocal" checked>'+t('이 PC에서 삭제','Delete from this PC')+'</label><label class="check"><input type="checkbox" id="pfRemote">'+t('월드 랭킹에서도 내리기','Withdraw from world rankings')+'</label>':'')+
  '<div id="pfRemoteBox" class="stack" hidden><small id="pfUser"></small><div class="stack" id="pfEntries"></div><div id="pfFeedback" role="status"></div></div>'+
  '<div class="row end"><button id="pfCancel">'+t('취소','Cancel')+'</button><button class="primary" id="pfApply"></button></div></div>','small')
 const d=modal(),el=(s:string)=>d.querySelector<HTMLInputElement>('#pf'+s)!
 const root=el('RemoteBox'),out=el('Feedback'),box=el('Entries'),yes=d.querySelector<HTMLButtonElement>('#pfApply')!
 const remote=el('Remote'),local=el('Local'),cancel=el('Cancel'),close=d.querySelector<HTMLButtonElement>('#closeModal')!
 const live=()=>root.isConnected&&d.open
 let login='',match:Entry|undefined,mode='',working=false,checking=false
 let preview:Public|undefined
 let draftName:string|undefined
 function sync(){
  const useRemote=!del||remote.checked
  root.hidden=!useRemote
  const connect=useRemote&&mode==='connect'
  yes.textContent=connect?t('GitHub 연동하기','Connect GitHub'):mode==='retry'&&useRemote?t('다시 확인','Retry'):t('확인','Confirm')
  yes.hidden=!r&&!mode&&!checking
  yes.disabled=working||checking||(!useRemote&&!local.checked)||(useRemote&&!mode)
  if(del){local.disabled=remote.disabled=working||checking}
  cancel.disabled=close.disabled=working
 }
 d.oncancel=e=>{if(working)e.preventDefault()}
 cancel.onclick=()=>d.close()
 function confirmRemoval(x:Entry){
  match=x;mode='remove'
  box.innerHTML=(r?'':'<strong>'+label(x.row)+'</strong>')+'<p>'+t('이 기록을 월드 랭킹에서 내릴까요? 개인 기록은 유지됩니다.','Withdraw this result from world rankings? Your local copy will be kept.')+'</p><small>'+notice()+'</small>'
  sync()
 }
 async function prepare(connect=false){
  if(checking||working)return
  checking=true;mode='';match=undefined;box.innerHTML='';out.textContent=t('확인 중…','Checking…');sync()
  try{
   login=connect?await signIn(yes,out):await connectedAccount()
   if(!live())return
   if(!login){mode='connect';out.textContent=t('GitHub를 연결하면 등록 여부를 확인합니다.','Connect GitHub to check this result.');return}
   el('User').textContent='GitHub · @'+login
   const all=await entries(login)
   if(!live())return
   out.textContent=''
   if(!r||!v){
    if(!all.some(x=>x.number>=0))out.textContent=t('공개 기록이 없습니다.','No public results.')
    for(const x of all.filter(x=>x.number>=0)){
     const b=document.createElement('button')
     b.innerHTML=label(x.row)+' · '+t('내리기','Withdraw')
     b.onclick=()=>confirmRemoval(x)
     box.append(b)
    }
    return
   }
   match=matchEntry(all,r,v)
   if(match)el('Identity').textContent=[r.label,match.row.model].join(' · ')
   if(match&&match.number>=0){
    if(del){mode='remove';box.innerHTML='<small>'+notice()+'</small>'}
    else confirmRemoval(match)
   }else if(del){
    match=undefined
    out.textContent=t('공개된 기록이 없습니다. 내리기를 해제하면 개인 기록만 삭제할 수 있습니다.','No public entry. Uncheck withdrawal to delete only the local result.')
   }else if(match){
    mode='restore'
    box.innerHTML='<p>'+t('기존 공개 정보 그대로 월드 랭킹에 복원할까요?','Restore the original public result with its original details?')+'</p>'
   }else{
    const reason=unavailable(r,v)
    if(reason){out.textContent=reason;return}
    mode='publish'
    preview=submission(v)
    box.innerHTML='<p>'+t('이 기록을 월드 랭킹에 등록할까요?','Publish this result to world rankings?')+'</p><small>'+(privateSystem()?t('GitHub에 모델, 측정 수치와 샘플링 설정을 공개합니다. 시스템 정보와 답변 원문은 제외합니다.','Only the model, metrics and sampling settings will be published on GitHub. System details and answers are excluded.'):t('GitHub에 측정 수치, 장비, 엔진과 실행 설정을 공개합니다. 답변, 추론 원문, 키, 파일 경로는 제외합니다.','Metrics, hardware, engine and settings will be public on GitHub. Answers, reasoning, keys and paths stay private.'))+'</small>'
    box.insertAdjacentHTML('beforeend',rankingNameField(draftName??(preview.model==='—'?'':preview.model)))
    const input=box.querySelector<HTMLInputElement>('.publicName')!
    input.placeholder=preview.model==='—'?t('공개할 모델 이름 입력','Enter a public name'):preview.model
    box.insertAdjacentHTML('beforeend','<small class="rankPreview">'+t('공개할 주요 환경 · ','Environment summary · ')+h(environmentPreview(preview,t))+'</small>')
   }
  }catch(e){if(live()){mode='retry';out.textContent=String(e)}}
  finally{checking=false;if(live())sync()}
 }
 if(del){
  local.onchange=sync
  remote.onchange=()=>{if(remote.checked)void prepare();else sync()}
  sync()
 }else void prepare()
 yes.onclick=async()=>{
  if(working||checking||yes.disabled)return
  const useRemote=!del||remote.checked,erase=del&&local.checked
  if(useRemote&&(mode==='connect'||mode==='retry')){void prepare(mode==='connect');return}
  if(useRemote&&mode==='publish'&&preview){
   const input=box.querySelector<HTMLInputElement>('.publicName')!
   draftName=input.value.trim()
   try{preview.model=publicModelName(draftName||String(v?.model||''))}
   catch(e){out.textContent=String(e);input.focus();return}
   input.value=preview.model
   input.disabled=true
  }
  working=true;sync()
  if(useRemote)out.textContent=mode==='remove'?t('내리는 중…','Withdrawing…'):t('등록 중…','Publishing…')
  try{
   if(useRemote){
    if(mode==='publish'&&r&&preview){
     if(privateSystem()!==(preview.capture==='private'))throw Error(t('공개 설정이 변경됐습니다. 다시 확인하세요.','Sharing preferences changed. Check the preview again.'))
     await send(login,'publish',keyOf(r),preview)
    }
    else if(match&&(mode==='remove'||mode==='restore'))await withdraw(login,match)
    else throw Error(t('등록 상태를 다시 확인하세요.','Recheck publication status.'))
   }
   if(erase&&r)await removePerformance(r.id)
   if(live())d.close()
   refresh(erase)
   toast(useRemote&&mode==='remove'?t('랭킹에서 내리기를 요청했습니다.','Withdrawal submitted.'):erase?t('개인 기록을 삭제했습니다.','Local record deleted.'):t('등록 요청 완료 · 집계 중','Submitted · awaiting ranking refresh'))
  }catch(e){
   if(live()){out.textContent=String(e);mode='retry';working=false;sync();root.hidden=false}
  }
 }
}
