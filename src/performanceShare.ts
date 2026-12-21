import {invoke} from '@tauri-apps/api/core'
import {dialog,modal,t,esc as h,toast} from './ui'
import {signIn} from './community'
import {Result,good,rate,summary,settings,tasks,menu,removePerformance} from './performanceRun'

type Public=Record<string,any>
type Entry={id:string,number:number,row:Public}
const metric=(n?:number)=>Number.isFinite(n)?Number(n!.toFixed(1)):null
function describe(r:Result){
 const p=r.profile,w=p.hardware||{},m=p.system?.memory?.[0],ram=w.ram||p.ram
 const label=(v:any)=>typeof v==='string'&&v.trim()&&v.length<=110&&!/[\x00-\x1f<>\\/:@\u202a-\u202e\u2066-\u2069]|bearer |sk-|gh[pousr]_/i.test(v)?v.trim():'—'
 const s=summary(r),base=['conv','struct','prose'].every(k=>good(r.rows.find(x=>x.key===k)))
 const gpu=label(w.gpu).split(' · ')
 const row:Public={suite:r.suite,date:new Date(r.created).toLocaleDateString('sv-SE'),seed:r.plan.seed,
  model:label(p.name&&p.name!=='Unnamed model'?p.name:r.model),quant:label(p.quant),
  bpw:p.bpw?Number(Number(p.bpw).toFixed(2)):null,GB:p.sizeBytes?Number((p.sizeBytes/1e9).toFixed(2)):null,
  gpu:label(gpu.slice(0,2).join(' · ')),driver:label(gpu[2]),cpu:label(w.cpu||p.cpu),os:label(w.os||p.os),
  ram:label([ram&&Math.round(ram/(ram>100000?1073741824:1))+' GB',m?.speed&&'RAM '+m.speed+' MT-s'].filter(Boolean).join(' ')),
  engine:label([p.engine,p.version].filter(Boolean).join(' ')),draft:label(p.draft),kv:label(p.kv),
  context:Number(p.context)||null,slots:Number(p.slots)||null,avg:base?metric(s.avg):null,
  peak:base?metric(s.peak):null,ttft:base&&s.first!=null?Math.round(s.first):null,tokens:base?s.total:null,
  acceptance:{},sampling:{}}
 for(const k of ['conv','struct','prose','chat','prefill','c1']){
  const c=settings(k==='prefill'?'p4':k,r.plan)
  row.sampling[k]=[c.temperature,c.top_p,c.max_tokens,...(k==='chat'?[c.extra?.top_k]:[])]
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
 return row
}
function permitted(r:Result,v:Public){
 return r.state==='done'&&r.suite==='truth-performance-v1'&&v.model!=='—'&&!r.plan.custom&&r.plan.seed===1512&&
 r.rows.length===r.plan.keys.length&&r.rows.length>0&&r.rows.every(x=>menu.includes(x.key)&&x.key!=='sustain'&&good(x)&&v[x.key]>0&&
  (!(x.key in tasks)||x.prompt===tasks[x.key as keyof typeof tasks][2])&&
  JSON.stringify(x.config)===JSON.stringify(settings(x.key,r.plan)))&&(!v.chat||v.chars>=5000)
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
export function manage(r:Result|undefined,del:boolean,refresh:()=>Promise<void>){
 const v=r&&describe(r),id=r?.id.replaceAll('-','')||''
 const title=del?t('성능 기록 삭제','Delete measurement'):t('월드 랭킹 공개 관리','Manage public results')
 dialog(title,'<div class="padded stack pfManage">'+(v?'<strong>'+label(v)+'</strong>':'')+
  (del?'<label class="check"><input type="checkbox" id="pfLocal" checked>'+t('이 PC에서 삭제','Delete from this PC')+'</label><label class="check"><input type="checkbox" id="pfRemote">'+t('월드 랭킹에서도 내리기','Withdraw from world rankings')+'</label>':'')+
  '<div id="pfRemoteBox" '+(del?'hidden':'')+'><button id="pfLink">'+t('GitHub 연결 · 내 공개 기록 확인','Connect GitHub · Check my results')+'</button><div class="stack" id="pfEntries"></div></div>'+
  '<small>'+notice()+'</small><div id="pfFeedback" role="status"></div><div class="row end"><button id="pfCancel">'+t('취소','Cancel')+'</button><button class="primary" id="pfApply">'+t('선택한 기록 삭제','Delete selected')+'</button></div></div>')
 const d=modal(),el=(s:string)=>d.querySelector<HTMLInputElement>('#pf'+s)!
 const apply=el('Apply'),link=d.querySelector<HTMLButtonElement>('#pfLink')!,box=el('Entries'),out=el('Feedback')
 let login='',match:Entry|undefined,mode=del?'delete':'',working=false
 const sync=()=>{
  apply.disabled=working||!mode||(del&&(!el('Local').checked&&!el('Remote').checked||el('Remote').checked&&!match))
  apply.hidden=!mode
  el('RemoteBox').hidden=del&&!el('Remote').checked
 }
 if(del)el('Local').onchange=el('Remote').onchange=sync
 el('Cancel').onclick=()=>d.close()
 async function run(fn:()=>Promise<void>){
  if(working)return
  working=true;out.textContent=t('확인 중…','Checking…')
  const controls=Array.from(d.querySelectorAll('input,button'))
  controls.forEach(b=>b.setAttribute('disabled',''))
  d.oncancel=e=>e.preventDefault()
  try{await fn()}catch(e){out.textContent=String(e)}
  finally{working=false;d.oncancel=null;controls.forEach(b=>b.removeAttribute('disabled'));sync()}
 }
 link.onclick=()=>void run(async()=>{
  login=await signIn(link,out)
  link.disabled=true
  const all=await entries(login)
  out.textContent=''
  link.hidden=true
  box.innerHTML='<small>GitHub · @'+h(login)+'</small>'
  if(!r||!v){
   if(!all.some(x=>x.number>=0))out.textContent=t('공개 기록이 없습니다.','No public results.')
   for(const x of all.filter(x=>x.number>=0)){
    const b=document.createElement('button')
    b.innerHTML=label(x.row)+' · '+t('내리기','Withdraw')
    b.onclick=()=>{match=x;mode='remove';box.innerHTML='<strong>'+label(x.row)+'</strong>';apply.textContent=t('월드 랭킹에서 내리기','Withdraw result');sync()}
    box.append(b)
   }
   return
  }
  match=all.find(x=>x.id===id)||all.find(x=>x.number<=0&&['avg','tokens','conv','struct','prose','chat','chars','chatTokens','GB'].every(k=>x.row[k]===v[k]))
  if(match&&match.number<0&&!del){
   mode='restore'
   box.innerHTML+='<strong>'+label(match.row)+'</strong>'
   apply.textContent=t('기존 기록 다시 공개','Restore public result')
  }else if(match&&match.number>=0){
   box.innerHTML+='<strong>'+t('공개 기록','Public result')+' · '+label(match.row)+'</strong>'
   if(!del){mode='remove';apply.textContent=t('월드 랭킹에서 내리기','Withdraw result')}
  }else if(del){
   match=undefined;el('Remote').checked=false
   out.textContent=t('연결된 공개 기록이 없습니다. 개인 기록만 삭제할 수 있습니다.','No linked public record. Local deletion only.')
  }else if(permitted(r,v)){
   mode='publish';apply.textContent=t('월드 랭킹에 공개','Publish result')
   box.innerHTML+='<p>'+t('GitHub에 다음 정보와 측정 수치, 샘플링 설정을 공개합니다. 답변, 추론 원문, 키, 파일 경로는 제외합니다.','Publish these details, metrics and sampling settings on GitHub. No answers, reasoning, keys or paths.')+'</p><small>'+h([v.engine,v.gpu,v.cpu,v.ram,v.os,v.driver,v.kv,v.context,v.slots,v.bpw,v.GB].join(' · '))+'</small>'
  }else out.textContent=t('기본 설정으로 완료한 공식 항목만 공개할 수 있습니다. 실제 채팅은 5,000자 이상이어야 합니다.','Only completed official preset tasks qualify. Real Chat requires 5,000 characters.')
 })
 apply.onclick=()=>void run(async()=>{
  const local=del&&el('Local').checked,remote=del&&el('Remote').checked||mode==='remove'
  if(remote){
   if(!match||match.number<0)throw Error(t('먼저 공개 기록을 확인하세요.','Check the public record first.'))
   await withdraw(login,match)
   if(del){el('Remote').checked=false;match=undefined}
  }
  if(mode==='restore'&&match)await withdraw(login,match)
  if(mode==='publish')await send(login,'publish',id,v)
  if(local&&r)await removePerformance(r.id)
  d.close()
  if(local)await refresh()
  toast(remote?t('랭킹에서 내리기를 요청했습니다.','Withdrawal submitted.'):local?t('개인 기록을 삭제했습니다.','Local record deleted.'):t('공개 요청 완료 · 랭킹 갱신 대기','Submitted · awaiting ranking refresh'))
 })
 sync()
}
