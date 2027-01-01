import {manage,PerformanceRanks} from './performanceShare'
import {guide} from './guide'
import {refreshUpdates} from './updates'
import {LiveGauge} from './liveGauge'
import {invoke} from '@tauri-apps/api/core'
import type {Session} from './session'
import {apiKey,keyOptions,bindKeyOptions,changeKey,saveProfile,editLocalName,modelChoices,publicModelName,rankingNameField,localApiPicker,bindLocalApi,isLocal,baseURL,projectProfiles,linkedProfiles,removeUnusedProfiles} from './profiles'
import {ko,t,esc as h,dialog,modal,toast,icon,mark,workspaceTabs,opt} from './ui'
import {renamePerformance,defaults,history,measure,menu,title,settings,rate,summary,good,tasks,type Result,type Plan,type Endpoint} from './performanceRun'
import {single,compare,row,engineLabel} from './performanceView'
import {exportPerf} from './performanceExport'

const key='truth-performance-options-v1',choice='truth-performance-first'
const current=(s:Session)=>hubMode?'local':s.board.projectId||'local'
const recentEndpoints=new Map<string,string>()
const lastProfile='truth-performance-profile',rememberLocal='truth-performance-remember-local'
const orderKey='truth-performance-order',groupKey='truth-performance-group',metricKey='truth-performance-metric'
let recentServer:Omit<Endpoint,'key'>|undefined
type PerformanceActions={world:()=>void,settings:()=>void,language:()=>void}
let actions:PerformanceActions
export function setPerformanceActions(value:PerformanceActions){actions=value}
let hubMode=false
let busy=false
export const perfBusy=()=>busy
import {tokenShortcuts} from './tokenLimit'
const field=(sel:string)=>modal().querySelector<HTMLInputElement>(sel)!
function ask():Promise<string>{
 const auto=localStorage.getItem(choice)
 if(auto==='run'||auto==='skip')return Promise.resolve(auto)
 dialog('Truth Performance','<div class="padded stack"><strong>'+t('추론 성능을 먼저 측정할까요?','Measure performance first?')+'</strong><p>'+t('선택한 성능 측정이 끝나면 같은 서버에서 Truth Benchmark를 시작합니다.','Truth Benchmark starts on the same server after measurement.')+'</p><label class="check"><input type="checkbox" id="pfremember">'+t('다음부터 이 선택 기억','Remember this choice')+'</label><div class="flow"><button id="pfskip">'+t('바로 시작','Skip')+'</button><button id="pffirst" class="primary">'+t('측정 후 시작','Measure first')+'</button></div></div>','small')
 return new Promise(resolve=>{
  let v='cancel'
  modal().addEventListener('close',()=>resolve(v),{once:true})
  for(const [id,value] of [['#pfskip','skip'],['#pffirst','run']])field(id).onclick=()=>{
   v=value
   if(field('#pfremember').checked){
    if(value==='skip')localStorage.setItem(choice,'skip')
    else v='remember-run'
   }
   modal().close()
  }
 })
}
const savedPlan=():Plan=>JSON.parse(localStorage.getItem(key)||'null')||{keys:defaults,seed:0,minutes:3}
type SetupOptions={locked?:Endpoint[],rememberRun?:boolean,prior?:Result,editOnly?:boolean}
function configure(s:Session,{locked,rememberRun=false,prior,editOnly=false}:SetupOptions={}):Promise<{plan:Plan,endpoints:Endpoint[]}|null>{
 const id=current(s),p=prior?.plan??savedPlan()
 let lastId=localStorage.getItem(lastProfile)
 // 1.6.2–1.6.4 stored one inline shortcut instead of a saved profile ID.
 if(!locked&&lastId?.startsWith('{')){
  try{
   const {model,label,url,publicName}=JSON.parse(lastId)
   lastId=saveProfile(id,{model,label,url,publicName}).id
   localStorage.setItem(lastProfile,lastId)
  }catch(err){toast(String(err))}
 }
 const ps=projectProfiles(id,hubMode?[]:s.board.lines)
 const first=rememberRun?'run':localStorage.getItem(choice)
 const extras=p.keys.filter(k=>/^c\d+$/.test(k)&&!menu.includes(k))
 const check=(k:string)=>'<label class="check"><input name="job" type="checkbox" value="'+k+'" '+(p.keys.includes(k)?'checked':'')+'>'+title(k)+(k==='chat'?' #001 · Navier–Stokes':'')+'</label>'
 const option=p.custom||{temperature:.6,top_p:.95,max_tokens:8192,extra:{top_k:20,min_p:0,repeat_penalty:1,frequency_penalty:0,presence_penalty:0,}}
 const extraFields=['top_k','min_p','repeat_penalty','repetition_penalty','frequency_penalty','presence_penalty','reasoning_budget','timeout_sec','max_completion_tokens']
 const values:Record<string,any>=option.extra||{}
 const controls=extraFields.map(k=>'<label>'+k+'<input type="number" step="any" id="pfx_'+k+'" value="'+(Number.isFinite(values[k])?values[k]:'')+'"></label>').join('')
 const thinking=values.chat_template_kwargs?.enable_thinking
 dialog(editOnly?t('측정 설정','Measurement settings'):'Truth Performance','<form class="padded pfconfig" id="pfsetup">'+(locked?'<strong>'+locked.map(x=>h(x.model)).join(' · ')+'</strong>':
 localApiPicker()+ '<details id="pfSaved" class="endpointFields"><summary></summary><div></div></details><details class="endpointFields" open><summary>'+t('연결 설정','Connection settings')+'</summary><div class="pair"><label>OpenAI API<input required id="pfurl" placeholder="http://localhost:8080/v1"></label><label>API Key<input type="password" autocomplete="off" id="pfkey"></label></div><div class="row"><input required class="grow" id="pfmodel" placeholder="Model ID"><button type="button" id="pfget">'+t('모델 조회','Models')+'</button></div><div class="pair"><label>'+t('프로젝트 관리명','Local display name')+'<input id="pflabel" placeholder="'+t('모델 ID 사용','Use model ID')+'"></label>'+rankingNameField()+'</div><div class="row"><button type="button" class="tiny" id="pfRename" hidden>'+t('프로필 이름 저장','Save profile names')+'</button><label class="check"><input type="checkbox" id="pfsave">'+t('연결 저장','Save connection')+'</label></div>'+keyOptions()+'</details>')+
 '<fieldset><legend>'+t('공식 측정 항목','Official tasks')+'</legend>'+['conv','struct','prose','chat'].map(check).join('')+'</fieldset>'+
 '<fieldset><legend>'+t('장문 프리필 · 목표 길이','Prefill target')+'<small id="pfctx"></small></legend>'+menu.filter(k=>/^p\d/.test(k)).map(check).join('')+'</fieldset>'+
 '<fieldset><legend>'+t('동시 요청 · 동일 대화','Concurrent requests')+'</legend>'+menu.filter(k=>/^c\d/.test(k)).map(check).join('')+'<input type="number" min="1" step="1" id="pfextra" class="smallnum" placeholder="N" value="'+(extras[0]?.slice(1)||'')+'"></fieldset>'+
 '<div class="row">'+check('sustain')+'<input type="number" min="1" required class="smallnum" value="'+p.minutes+'" id="pfmin">'+t('분','min')+'<span class="gap"></span><label class="check"><input type="checkbox" id="pfFixed" '+(p.fixedSeed?'checked':'')+'>'+t('시드 고정','Fixed seed')+'</label><input id="pfseed" type="number" min="0" max="4294967295" required placeholder="'+t('매번 무작위','Random')+'" value="'+(p.fixedSeed?p.seed:'')+'" style="width:118px"></div>'+
 '<details id="pfSampling" open><summary>'+t('온도 · 샘플링 · 추론 강도','Sampling options')+'</summary><label class="check"><input type="checkbox" id="pfcustom" '+(p.custom?'checked':'')+'>'+t('모든 작업에 적용 · 등록 시 설정 공개','Apply to all tasks · settings shared on submission')+'</label><div class="row">'+t('온도','Temperature')+'<input class="smallnum" type="number" min="0" step="any" id="pft" value="'+option.temperature+'">Top-P<input class="smallnum" type="number" min="0" max="1" step="any" id="pfp" value="'+option.top_p+'">Max Tokens<input class="smallnum" type="number" min="1" max="4294967295" required id="pfmax" value="'+option.max_tokens+'"></div><div class="pair" style="flex-wrap:wrap">'+controls+'<label>'+t('생각 모드','Thinking')+'<select id="pfthinking">'+opt('',t('서버 기본','Server default'),thinking==null)+opt('true',t('켜기','On'),thinking===true)+opt('false',t('끄기','Off'),thinking===false)+'</select></label><label>'+t('추론 강도','Reasoning effort')+'<select id="pfeffort">'+opt('',t('서버 기본','Server default'))+[...new Set(['none','minimal','low','medium','high','xhigh','max',...(typeof values.reasoning_effort==='string'&&values.reasoning_effort?[values.reasoning_effort]:[])])].map(v=>opt(v,v,v===values.reasoning_effort)).join('')+'</select></label></div></details>'+
 '<div class="row"><small>Truth Benchmark</small><select id="pfauto">'+opt('',t('항상 묻기','Ask'),!first)+opt('run',t('성능 먼저','Measure first'),first==='run')+opt('skip',t('바로 시작','Skip'),first==='skip')+'</select><span class="gap"></span>'+(locked?'':'<button type="submit" id="pfSaveOptions" formnovalidate class="'+(editOnly?'primary':'')+'">'+t('설정 저장','Save settings')+'</button>')+(editOnly?'':'<button type="submit" class="primary">'+t('측정 시작','Start')+'</button>')+'</div><div class="errorMsg" id="pferr"></div></form>')
  const fixed=field('#pfFixed'),seedField=field('#pfseed')
  fixed.onchange=()=>{
   seedField.disabled=!fixed.checked
   seedField.value=fixed.checked?String(p.seed):''
  }
  seedField.disabled=!fixed.checked
  const maximum=field('#pfmax')
  maximum.parentElement!.after(tokenShortcuts(maximum))
  const sampling=field('#pfcustom')
  for(const control of modal().querySelectorAll<HTMLInputElement>('#pfSampling input:not(#pfcustom),#pfSampling select')){
   control.oninput=()=>{
    sampling.checked=true
    if(control.id==='pfeffort'&&control.value&&control.value!=='none'&&field('#pfthinking').value==='false')field('#pfthinking').value=''
    if(control.id==='pfthinking'&&control.value==='false')field('#pfeffort').value=''
   }
  }
 if(!locked){
  const last=ps.find(x=>x.id===lastId)
  const remember=field('#pfsave')
  const keys=bindKeyOptions(field('#pfsetup'),field('#pfkey'),id,msg=>field('#pferr').textContent=msg)
  keys.check.onchange=()=>{if(keys.check.checked){remember.checked=true;rememberOverride=true}}
  let rememberOverride:boolean|undefined
  remember.onchange=()=>{rememberOverride=remember.checked;if(!remember.checked)keys.check.checked=false}
  function restoreRemember(url:string){
   remember.checked=!!url&&(rememberOverride??(isLocal(url)?localStorage.getItem(rememberLocal)!=='off':ps.some(x=>x.url===url)))
  }
  const url=prior&&!prior.profileId?recentEndpoints.get(prior.id):undefined
  const candidates=prior?ps.filter(x=>x.model===prior.model&&(!url||x.url===url)):[]
  const matching=candidates.filter(x=>x.label===prior?.label)
  // Only legacy results lack a profileId field. Never guess after removal or opt-out.
  const saved=!prior?(recentServer?undefined:last):prior.profileId!==undefined?candidates.find(x=>x.id===prior.profileId)
   :matching.length===1?matching[0]:candidates.length===1?candidates[0]:undefined
  const fields=field('#pfmodel').closest('details')!
  const ranking=field('#pfsetup .publicName')
  const chooseModel=modelChoices(field('#pfmodel'),field('#pfmodel').parentElement!)
  let previous='',ticket=0
  let catalog:{id:string,context?:number}[]=[]
  const showContext=()=>{
   const n=catalog.find(m=>m.id===field('#pfmodel').value.trim())?.context
   field('#pfctx').textContent=n?t(' · 서버 한도 ',' · Server limit ')+n.toLocaleString()+' tok':''
  }
  const picker=bindLocalApi(r=>{
   const profile=ps.find(p=>p.id===picker.value)
   fill(r.url,r.model,profile?.label||r.model,profile?.publicName)
  },modal(),ps,saved?.id)
  const savedPanel=modal().querySelector<HTMLDetailsElement>('#pfSaved')!
  const list=savedPanel.querySelector('div')!
  function renderSaved(){
   savedPanel.hidden=!ps.length
   savedPanel.querySelector('summary')!.textContent=t('저장한 연결 관리','Manage saved connections')+' ('+ps.length+')'
   if(!ps.length){list.replaceChildren();return}
   const links=linkedProfiles()
   const chosen=new Set<number>()
   const recent=localStorage.getItem(lastProfile)
   list.innerHTML='<div class="pfAddressList">'+ps.map((p,i)=>{
    const locked=links.has(p.id)
    const name=h(p.label+' · '+p.model+' · '+p.url)
    return '<div><input type="checkbox" aria-label="'+name+'" '+(locked?'disabled':'')+'><button class="bare" type="button" title="'+name+'">'+name+'</button><small>'+
     (locked?t('프로젝트 연결','Linked'):p.id===recent?t('최근 연결','Recent'):isLocal(p.url)?t('로컬','Local'):t('원격','Remote'))+'</small></div>'
   }).join('')+'</div><div class="row"><button type="button" class="tiny" data-local>'+t('로컬 전체 선택','Select local')+'</button><span class="gap"></span><button type="button" class="tiny danger" data-remove disabled></button></div><small role="status"></small>'
   const remove=list.querySelector<HTMLButtonElement>('[data-remove]')!
   const note=list.querySelector('small[role=status]')!
   const checks=Array.from(list.querySelectorAll<HTMLInputElement>('input'))
   let confirm=false
   const sync=()=>{
    confirm=false
    note.textContent=''
    remove.disabled=!chosen.size
    remove.textContent=t('선택 삭제','Remove selected')+' ('+chosen.size+')'
    checks.forEach((el,i)=>el.checked=chosen.has(i))
   }
   checks.forEach((el,i)=>{
    el.onchange=()=>{if(el.checked)chosen.add(i);else chosen.delete(i);sync()}
    el.nextElementSibling!.addEventListener('click',()=>{
     const p=ps[i]
     picker.showProfile(p.id)
     fill(p.url,p.model,p.label,p.publicName)
     savedPanel.open=false
     chosen.clear();sync()
    })
   })
   list.querySelector<HTMLButtonElement>('[data-local]')!.onclick=()=>{
    const locals=ps.map((_,i)=>i).filter(i=>!checks[i].disabled&&isLocal(ps[i].url))
    const all=locals.every(i=>chosen.has(i))
    chosen.clear()
    if(!all)locals.forEach(i=>chosen.add(i))
    sync()
   }
   remove.onclick=async()=>{
    if(!confirm){
     confirm=true
     note.textContent=t('선택한 연결과 저장된 키를 삭제합니다. 측정 설정과 기록은 유지됩니다.','Remove selected connections and their saved keys. Settings and results are kept.')
     remove.textContent=t('삭제 확인','Confirm removal')+' ('+chosen.size+')'
     return
    }
    try{
     list.inert=true
     const selected=Array.from(chosen,i=>ps[i])
     await removeUnusedProfiles(id,selected)
     if(!remove.isConnected)return
     if(last&&selected.includes(last)&&localStorage.getItem(lastProfile)===recent)localStorage.removeItem(lastProfile)
     const wasSelected=selected.some(p=>p.id===picker.value)
     ps.splice(0,ps.length,...ps.filter((_,i)=>!chosen.has(i)))
     picker.showProfile(wasSelected?'':picker.value)
     if(wasSelected)fill('','','')
     else if(selected.some(p=>p.url===field('#pfurl').value&&p.model===field('#pfmodel').value))remember.checked=false
     renderSaved()
    }catch(err){note.textContent=String(err)}finally{list.inert=false}
   }
   sync()
  }
  renderSaved()
  const rename=field('#pfRename')
  rename.onclick=()=>{
   try{
    const index=ps.findIndex(p=>p.id===picker.value)
    const profile=ps[index]
    if(!profile||profile.url!==baseURL(field('#pfurl').value)||profile.model!==field('#pfmodel').value.trim())throw Error(t('저장한 프로필을 다시 선택하세요.','Reselect a saved profile.'))
    const values={model:profile.model,url:profile.url,label:field('#pflabel').value,publicName:ranking.value}
    const updated=saveProfile(id,values,profile.id)
    Object.assign(profile,updated)
    picker.showProfile(profile.id);renderSaved()
    toast(t('프로필 이름을 저장했습니다.','Profile names saved.'))
   }catch(e){field('#pferr').textContent=String(e)}
  }
  function fill(url:string,model:string,label:string,publicName?:string){
   ticket++
   field('#pfkey').value=''
   keys.show(ps.find(p=>p.id===picker.value&&p.url===url&&p.model===model))
   field('#pfurl').value=url
   restoreRemember(url)
   previous=field('#pfmodel').value=model
   field('#pflabel').value=label
   ranking.value=publicName||'';chooseModel()
   catalog=[];showContext()
   rename.hidden=!ps.some(p=>p.id===picker.value&&p.url===url&&p.model===model)
   fields.open=true
   if(model&&url&&isLocal(url))queueMicrotask(()=>void lookup(false))
  }
  if(prior){
   fill(saved?.url||url||'',prior.model,prior.label,prior.publicName)
   if(!saved&&!url)field('#pfurl').placeholder=t('연결을 선택하거나 주소를 입력하세요','Select a connection or enter a URL')
  }
  else if(saved)fill(saved.url,saved.model,saved.label,saved.publicName)
  else if(recentServer)fill(recentServer.url,recentServer.model,recentServer.label,recentServer.publicName)
  field('#pfurl').oninput=()=>{ticket++;rename.hidden=true;restoreRemember(field('#pfurl').value);catalog=[];showContext();picker.value='';field('#pfkey').value='';keys.show();chooseModel()}
  field('#pfkey').oninput=()=>{ticket++;catalog=[];chooseModel();showContext()}
  field('#pfmodel').oninput=()=>{showContext();if(field('#pfmodel').value!==previous){if(picker.value)keys.show();picker.value='';rename.hidden=true;field('#pflabel').value='';ranking.value='';previous=field('#pfmodel').value}}
  field('#pfget').onclick=()=>void lookup(true)
  async function lookup(manual:boolean){
   const task=++ticket;try{const found=await invoke<typeof catalog>('models',{url:baseURL(field('#pfurl').value),key:apiKey(field('#pfkey').value,ps.find(p=>p.id===picker.value&&p.url===baseURL(field('#pfurl').value))),details:true});if(ticket!==task||!fields.isConnected)return
    catalog=found
    const a=found.map(m=>m.id)
    chooseModel(a);showContext()
    if(manual){
     fields.open=true
     field('#pferr').textContent=a.length?'':t('서버에 모델이 없습니다.','No models on this server.')
    }
   }
   catch(err){if(manual&&task===ticket&&fields.isConnected&&field('#pferr'))field('#pferr').textContent=String(err)}
  }
 }
 return new Promise(resolve=>{
  let result:{plan:Plan,endpoints:Endpoint[]}|null=null
  const form=modal().querySelector<HTMLFormElement>('#pfsetup')!
  modal().addEventListener('close',()=>{
   const key=form.querySelector<HTMLInputElement>('#pfkey')
   if(key)key.value=''
   resolve(result)
  },{once:true})
  form.onsubmit=async ev=>{
   ev.preventDefault()
   if(form.inert)return
   try{
    const onlySave=editOnly||(ev as SubmitEvent).submitter?.id==='pfSaveOptions'
    if(onlySave){
     for(const el of modal().querySelectorAll<HTMLInputElement>('#pfsetup input:not(#pfurl):not(#pfmodel)'))if(!el.reportValidity())return
    }
    const keys=Array.from(modal().querySelectorAll<HTMLInputElement>('input[name=job]:checked'),x=>x.value)
    if(field('#pfextra').value)keys.push('c'+field('#pfextra').valueAsNumber)
    if(!keys.length)throw Error(t('측정 항목을 선택하세요.','Select a task.'))
    const order=[...menu.slice(0,10),...[...new Set(keys.filter(k=>/^c\d/.test(k)))].sort((a,b)=>+a.slice(1)-+b.slice(1)),'sustain']
    const plan:Plan={keys:order.filter(k=>keys.includes(k)),fixedSeed:fixed.checked,seed:fixed.checked?seedField.valueAsNumber:0,minutes:field('#pfmin').valueAsNumber}
    if(field('#pfcustom').checked){
     const extra:Record<string,any>={...values}
     delete extra.seed
     delete extra.max_completion_tokens
     for(const k of extraFields){
      const v=field('#pfx_'+k).value
      if(v==='')delete extra[k];else extra[k]=Number(v)
     }
     const effort=field('#pfeffort').value.trim()
     if(effort)extra.reasoning_effort=effort;else delete extra.reasoning_effort
     const think=field('#pfthinking').value
     const kwargs={...values.chat_template_kwargs}
     if(think)kwargs.enable_thinking=think==='true';else delete kwargs.enable_thinking
     if(Object.keys(kwargs).length)extra.chat_template_kwargs=kwargs;else delete extra.chat_template_kwargs
     const allowed=['top_k','min_p','repeat_penalty','repetition_penalty','frequency_penalty','presence_penalty','reasoning_effort','reasoning_budget','chat_template_kwargs','stream','stream_options','timeout_sec','max_completion_tokens','seed']
     if(!extra||Array.isArray(extra)||typeof extra!=='object'||Object.keys(extra).some(k=>!allowed.includes(k))||/password|secret|authorization|api.?key|access.?token/i.test(JSON.stringify(extra)))throw Error(t('샘플링 설정만 입력하세요.','Sampling options only'))
     if(['#pft','#pfp','#pfmax'].some(k=>!field(k).value))throw Error('T / Top-P / Max Tokens')
     if(!maximum.checkValidity())throw Error(t('최대 출력 토큰은 양의 정수로 입력하세요.','Enter a positive integer for max tokens.'))
     plan.custom={temperature:+field('#pft').value,top_p:+field('#pfp').value,max_tokens:+field('#pfmax').value,seed:plan.seed,extra}
    }
    const endpoints=locked||[]
    if(!locked){
     const model=field('#pfmodel').value.trim(),label=field('#pflabel').value.trim()
     if(!onlySave||model||field('#pfurl').value.trim()||field('#pfsave').checked){
      const url=baseURL(field('#pfurl').value)
      if(!model)throw Error(t('모델을 선택하세요.','Choose a model.'))
      const name=field('#pfsetup .publicName').value.trim()
      const publicName=name?publicModelName(name):undefined
      const remember=field('#pfsave').checked
      const selected=ps.find(p=>p.id===field('#pfsetup .serverProfile').value&&p.model===model&&p.url===url)
      const profile=remember?(selected??saveProfile(id,{model,label,url,publicName})):undefined
      let key=apiKey(field('#pfkey').value,selected)
      if(profile&&field('#pfsetup .storeKey').checked){
       form.inert=true
       await changeKey(id,profile,field('#pfkey').value)
       if(!form.isConnected||!modal().open)return
       key=apiKey('',profile)
      }
      if(isLocal(url))localStorage.setItem(rememberLocal,remember?'on':'off')
      if(profile)localStorage.setItem(lastProfile,profile.id)
      recentServer=profile?undefined:{model,label,url,publicName}
      if(!onlySave)endpoints.push({model,label,url,publicName,profileId:profile?.id,key})
     }else{
      recentServer=undefined
     }
    }
    localStorage.setItem(key,JSON.stringify(plan));localStorage.setItem(choice,field('#pfauto').value)
    if(onlySave)toast(t('측정 설정을 저장했습니다.','Measurement settings saved.'))
    else result={endpoints,plan}
    modal().close()
   }catch(err){if(form.isConnected)field('#pferr').textContent=String(err)}
   finally{form.inert=false}
  }
 })
}

class PerformanceScreen {
 private gauge=new LiveGauge()
 private ranks=new PerformanceRanks(()=>{
  if(!this.root.isConnected||this.controller)return
  this.root.querySelectorAll<HTMLElement>('[data-share]').forEach(b=>{
   const i=Number(b.dataset.share)
   b.outerHTML=this.ranks.button(this.catalog[i],i,this.session.board.running||this.session.starting)
  })
  const detail=this.root.querySelector<HTMLElement>('[data-pf="sharing"]')
  if(detail&&this.picks.length===1)detail.outerHTML=this.ranks.button(this.picks[0])
 })
 root=document.createElement('div')
 picks:Result[]=[]
 tab=0
 controller?:AbortController
 exporting=false
 stamp=0
 answer?:{r:Result,k:string,i:number}
 constructor(public session:Session){
  this.root.className='pf'
  this.root.onclick=ev=>{
   const b=(ev.target as HTMLElement).closest<HTMLElement>('[data-pf],[data-record],[data-tab],[data-answer]')
   if(!b||this.exporting)return
   const d=b.dataset
   if(d.answer)this.showAnswer(this.picks[+(d.r||0)],d.answer,+(d.index||0))
   if(d.record){this.picks=[this.picks[+d.record]];this.render()}
   if(d.tab){this.tab=+d.tab;this.render()}
   if(d.pf)this.action(d.pf).catch(toast)
  }
  document.body.append(this.root)
  if(hubMode)document.getElementById('app')?.setAttribute('inert','')
  this.render()
 }
 close(){
  this.ranks.stop()
  this.gauge.stop()
  this.root.remove()
  if(hubMode){
   document.getElementById('app')?.removeAttribute('inert')
   document.getElementById('hubPerf')?.focus({preventScroll:true})
   queueMicrotask(refreshUpdates)
  }
 }
 private catalog:Result[]=[]
 private selected=new Set<string>()
 private term=''
 private filter='all'
 private order=localStorage.getItem(orderKey)||'new'
 async init(){
  const records=await history()
  if(this.controller||!this.root.isConnected)return
  this.catalog=records
  const ids=new Set(records.map(r=>r.id))
  for(const id of this.selected)if(!ids.has(id))this.selected.delete(id)
  if(records.length)void this.ranks.refresh();else this.ranks.stop()
  this.picks=[]
  this.render()
 }
 list(){
  const disabled=this.session.board.running||this.session.starting
  this.root.innerHTML=`<header class="hubHeader">${workspaceTabs(true)}<div class="tools">
    <button class="bare" data-pf="help">${icon('BookOpen',16)}${t('도움말','Help')}</button>
    <button class="bare" id="pfWorld" data-pf="world">${icon('ChartNoAxesCombined',16)}${t('랭킹','Rankings')}</button>
    <button class="bare" data-pf="scores">${icon('ChartColumn',16)}${t('개인 순위','Local ranks')}</button>
    <button class="bare" data-pf="settings">${icon('Settings2',16)}${t('설정','Settings')}</button>
    <button class="bare" data-pf="lang">${icon('Globe2',16)}${ko?'EN':'한국어'}</button>
  </div></header>
  <main class="hub"><section class="hubContent">
   <div class="flow heading"><h1>${t('성능 측정','Measurements')} <span>${this.catalog.length}</span></h1>
    <div class="row"><button id="pfPublished" data-pf="published">${icon('Globe2',16)}${t('내 공개 기록','My public results')}</button><button id="pfOptions" data-pf="options">${icon('Settings2',16)}${t('측정 설정','Measurement settings')}</button><button id="pfOpenPicks"></button><button id="pfNew" class="primary" data-pf="start" ${disabled?'disabled':''}>${icon('Plus',19)}${t('새 측정','New run')}</button></div>
   </div>
   <div class="flow hubBar"><div class="row">${['all','partial','done'].map((k,i)=>'<button class="bare" data-state="'+k+'">'+t(['전체','일부 완료','완료'][i],['All','Partial','Complete'][i])+'</button>').join('')}</div>
    <div class="row"><label class="check"><input type="checkbox" id="pfSelectAll">${t('표시된 기록 전체 선택','Select all shown')}</label><label class="searchBox">${icon('Search',16)}<input type="search" id="pfQuery" placeholder="${t('모델, GPU, 엔진 검색','Model, GPU or engine')}"></label>
    <select id="pfOrder">${opt('new',t('최신순','Newest'))+opt('old',t('오래된 순','Oldest'))+opt('speed',t('평균 디코드순','Mean decode'))}</select></div>
   </div>
   <div class="hubGrid columnTitle"><span>${t('측정 모델','Model')}</span><span>${t('평균 디코드','Mean decode')}</span><span>${t('진행률','Progress')}</span><span>${t('측정 일시','Measured')}</span><span>${t('비교 · 관리','Compare · Manage')}</span></div>
   <div id="pfRecords"></div>
  </section></main>`
  const find=<T extends HTMLElement>(s:string)=>this.root.querySelector<T>(s)!
  const search=find<HTMLInputElement>('#pfQuery'),order=find<HTMLSelectElement>('#pfOrder'),open=find<HTMLButtonElement>('#pfOpenPicks'),rows=find('#pfRecords')
  search.value=this.term;order.value=this.order
  const data=this.catalog.map((r,i)=>({r,i,speed:summary(r).avg,n:r.rows.filter(good).length}))
  const all=find<HTMLInputElement>('#pfSelectAll')
  let visible:typeof data=[]
  const select=(id:string,checked:boolean)=>{if(checked)this.selected.add(id);else this.selected.delete(id)}
  const update=()=>{
   const count=visible.filter(({r})=>this.selected.has(r.id)).length
   all.disabled=!visible.length
   all.checked=count>0&&count===visible.length
   all.indeterminate=count>0&&count<visible.length
   open.disabled=this.selected.size<2
   open.innerHTML=icon('ChartColumn',17)+t('결과 비교','Compare')+' ('+this.selected.size+')'
  }
  const show=()=>{
   this.root.querySelectorAll<HTMLElement>('[data-state]').forEach(b=>b.classList.toggle('active',b.dataset.state===this.filter))
   const list=data.filter(({r})=>(this.filter==='all'||(r.state==='done'?'done':'partial')===this.filter)&&[r.model,r.label,engineLabel(r),r.profile.hardware?.gpu].join(' ').toLowerCase().includes(this.term.trim().toLowerCase()))
   visible=list
   update()
   list.sort((a,b)=>this.order==='speed'?(b.speed||0)-(a.speed||0):this.order==='new'?b.r.created-a.r.created:a.r.created-b.r.created)
   rows.innerHTML=list.map(({r,i,speed,n})=>{
    const when=new Date(r.created),locale=ko?'ko-KR':'en-US',done=r.state==='done'
    const pct=100*n/Math.max(1,r.plan.keys.length)
    const again=t('설정 변경 후 측정','Run with changes')
    return `<article class="hubGrid projectRow" data-openrun="${i}">
     <div class="projectTitle"><div class="mini">${icon('Activity',23)}</div>
      <div><button class="projectOpen">${h(r.label||r.model)}</button><button class="tiny bare" data-rename="${i}" title="${t('관리명 변경','Rename locally')}" aria-label="${t('관리명 변경','Rename locally')}" ${disabled?'disabled':''}>${icon('NotebookText',15)}${t('이름 변경','Rename')}</button>
      <div class="tags">${h([engineLabel(r),r.profile.hardware?.gpu?.split(' · ')[0],r.profile.draft].filter(Boolean).join(' · '))}</div></div></div>
     <span class="hubMode">${speed?speed.toFixed(1)+' tok/s':'—'}</span>
     <div class="hubProgress ${done?'graded':''}"><div class="flow"><b>${done?icon('CircleCheck',15)+'100%':t('일부 완료','Partial')}</b><small>${n} / ${r.plan.keys.length}</small></div><div><i style="width:${pct}%"></i></div></div>
     <time>${when.toLocaleDateString(locale,{month:'short',day:'numeric',year:'numeric'})}<small>${when.toLocaleTimeString(locale,{hour:'2-digit',minute:'2-digit'})}</small></time>
     <div class="projectActions"><input type="checkbox" data-pickrun="${i}" aria-label="${t('비교 선택 ','Select ')+h(r.label)}" ${this.selected.has(r.id)?'checked':''}>
     <button class="icon" data-again="${i}" title="${again}" aria-label="${again}" ${disabled?'disabled':''}>${icon('Settings2',17)}</button>
     <div class="projectRanks pfRank">${this.ranks.button(r,i,disabled)}</div>
     <button class="icon removeProjectButton" data-delete="${i}" aria-label="${t('기록 삭제','Delete record')}" title="${t('기록 삭제','Delete record')}" ${disabled?'disabled':''}>${icon('Trash2',16)}</button></div>
    </article>`
   }).join('')||'<p>'+t('표시할 측정 기록이 없습니다.','No measurements to show.')+'</p>'
  }
  all.onchange=()=>{
   for(const {r} of visible)select(r.id,all.checked)
   rows.querySelectorAll<HTMLInputElement>('[data-pickrun]').forEach(b=>b.checked=all.checked)
   update()
  }
  rows.onchange=e=>{
   const b=e.target as HTMLInputElement
   if(b.dataset.pickrun==null)return
   const id=this.catalog[+b.dataset.pickrun].id
   select(id,b.checked)
   update()
  }
  rows.onclick=e=>{
   const el=e.target as HTMLElement
   const rename=el.closest<HTMLButtonElement>('[data-rename]')
   if(rename){
    const item=this.catalog[Number(rename.dataset.rename)]
    this.rename(item,show)
    return
   }
   const b=el.closest<HTMLElement>(el.closest('.projectActions')?'[data-again],[data-delete],[data-share]':'[data-openrun]')
   if(!b)return
   if(b.dataset.share!=null||b.dataset.delete!=null){
    const item=this.catalog[Number(b.dataset.share??b.dataset.delete)]
    manage(item,b.dataset.delete!=null,removed=>{
     if(removed){this.selected.delete(item.id);void this.init().catch(toast)}
     else void this.ranks.refresh()
    })
    return
   }
   if(b.dataset.openrun!=null){this.picks=[this.catalog[+b.dataset.openrun]];this.tab=0;this.render()}
   if(b.dataset.again!=null)void this.rerun(this.catalog[+b.dataset.again]).catch(toast)
  }
  open.onclick=()=>{this.picks=this.catalog.filter(x=>this.selected.has(x.id));this.tab=0;this.render()}
  search.oninput=()=>{this.term=search.value;show()}
  order.onchange=()=>{this.order=order.value;localStorage.setItem(orderKey,this.order);show()}
  this.root.querySelectorAll<HTMLButtonElement>('[data-state]').forEach(b=>b.onclick=()=>{this.filter=b.dataset.state!;show()})
  show()
 }
 rename(item:Result,refresh:()=>void){
  if(busy||this.session.board.running||this.session.starting)return
  editLocalName(item,async label=>{
   await renamePerformance(item.id,label)
   item.label=label
   refresh()
  })
 }
 async rerun(r?:Result){
  if(busy||this.session.board.running||this.session.starting)return
  const res=await configure(this.session,{prior:r})
  if(res)await this.execute(res.endpoints,res.plan)
 }
 render(){
  if(!this.root.isConnected)return
  const home=!this.controller&&!this.picks.length
  this.root.classList.toggle('pfhome',home)
  if(home){this.list();return}
  const running=!!this.controller
  const button=(id:string,label:string,css='',off=false)=>'<button data-pf="'+id+'" class="'+css+'" '+(off?'disabled':'')+'>'+label+'</button>'
  const r=this.picks[0]
  const scroll=this.root.querySelector('.pfbody')?.scrollTop||0
  this.root.innerHTML='<nav>'+mark+'<strong>Truth Benchmark</strong>'+button('history',icon('ArrowLeft')+'Truth Performance','pftab',running)+button('scores',icon('ChartColumn')+t('개인 순위','Local ranks'),'pftab',running)+'<span></span>'+
    (r?(this.picks.length===1&&!running?'<div class="projectRanks pfRank">'+this.ranks.button(r)+'</div>':'')+button('compare',icon('ChartColumn')+t('결과 비교','Compare'),'',running)+button('png',icon('Download')+'PNG')+button('mp4',icon('Video')+'MP4','',running):'')+
   (running?button('stop',icon('CircleStop')+t('측정 중지','Stop'),'stop'):button(this.picks.length===1?'configure':'start',icon('Play')+(this.picks.length===1?t('다시 측정','Run again'):t('측정 시작','Start')),'primary',this.session.board.running||this.session.starting))+'</nav>'+
   '<div class="pfbody">'+(!r?'<div class="pfempty"><h1>Truth Performance</h1><p>'+t('작업별 디코드　/　장문 프리필　/　동시 요청　/　실제 채팅','Decode　/　Prefill　/　Concurrency　/　Real Chat')+'</p>'+button('start',t('서버 연결 · 측정 항목 선택','Connect & choose tasks'),'primary',this.session.board.running||running)+button('history',t('저장된 결과 열기','Open history'))+'</div>':this.picks.length===1?single(r,running):compare(this.picks,this.tab))+'</div>'
  this.root.querySelector('.pfbody')!.scrollTop=scroll
  this.root.querySelectorAll<HTMLButtonElement>('[data-pf=configure],[data-pf=rename]').forEach(b=>b.disabled=running||this.session.board.running||this.session.starting)
  this.gauge.sync(this.root,running&&this.picks.length===1?r:undefined)
  if(this.answer&&modal().open&&field('#pftext'))this.refreshAnswer()
 }
 refreshAnswer(){
  const {r,k,i}=this.answer!,x=row(r,k),a=x?.answers[i],el=field('#pftext')
  const follow=el.scrollHeight-el.scrollTop-el.clientHeight<40
  el.textContent=a?.text||t('내용 없음','No output')
  if(follow)el.scrollTop=el.scrollHeight

 }
 showAnswer(r:Result,k:string,i:number){
  const x=row(r,k)
  this.answer={r,k,i}
  dialog(title(k)+' · '+r.label,'<div class="pfconfig padded">'+(x&&x.answers.length>1?'<select id="pfslot">'+x.answers.map((a,j)=>opt(j,'#'+(j+1)+'　'+(a.decode_tps?.toFixed(1)||'—')+' tok/s',j===i)).join('')+'</select>':'')+
   '<div id="pftext" class="pfanswer"></div></div>')
  if(field('#pfslot'))field('#pfslot').onchange=()=>this.showAnswer(r,k,+field('#pfslot').value)

  this.refreshAnswer()
 }
 async action(id:string){
  const s=this.session,r=this.picks[0]
  if(id==='published'){manage(undefined,false,()=>void this.ranks.refresh());return}
  if(id==='sharing'&&r&&!busy){manage(r,false,()=>void this.ranks.refresh());return}
  if(id==='stop'){this.controller?.abort();return}
  if(id==='close'&&!busy){this.close();return}
  if(id==='start'){await this.rerun();return}
  if(id==='back'){this.picks=[r];this.render()}
  if(id==='configure'){await this.rerun(r);return}
  if(id==='rename'&&r){this.rename(r,()=>this.render());return}

  if(id==='help'){guide(false,true);return}
  if(id==='settings'){actions.settings();return}
  if(id==='lang'){actions.language();this.render();return}
  if(id==='options'&&!busy){await configure(s,{editOnly:true});return}
  if(id==='world'){this.close();actions.world();return}
  if(id==='scores'){
   const all=await history()
   dialog(t('개인 성능 순위','Local performance rankings'),'<div class="pfconfig padded"><div class="row"><select id="pfgroup">'+opt('base',t('공식 설정','Official preset'))+opt('custom','Custom')+'</select><select id="pfmetric">'+opt('avg',t('평균 디코드','Mean decode'))+Array.from(new Set([...menu,...all.flatMap(v=>v.plan.keys)])).map(k=>opt(k,/^p\d/.test(k)?'Prefill '+title(k):/^c\d/.test(k)?'Concurrent '+title(k):title(k))).join('')+'</select></div><input id="pffilter" placeholder="GPU / Model / Engine"><div id="pfranks" class="stack"></div></div>')
   const sort=()=>{
    const k=field('#pfmetric').value,q=field('#pffilter').value.toLowerCase()
    const list=all.map((r,i)=>{
     const x=row(r,k)
     const ok=r.state==='done'&&r.suite==='truth-performance-v1'&&(k==='avg'?['conv','struct','prose'].every(v=>good(row(r,v))):good(x))
     const base=!r.plan.custom&&r.plan.keys.every(v=>menu.includes(v))&&r.rows.every(y=>
      (y.key==='sustain'?r.plan.minutes===3:true)&&(!(y.key in tasks)||y.prompt===tasks[y.key as keyof typeof tasks][2])&&
      JSON.stringify(y.config)===JSON.stringify(settings(y.key,r.plan)))
     const a=x?.answers[0]
     if(!ok||base!==(field('#pfgroup').value==='base')||!([r.label,r.model,engineLabel(r),r.profile.hardware?.gpu].join(' ').toLowerCase().includes(q)))return
     if(k==='chat'&&Array.from(a?.text||'').length<5000||/^p\d/.test(k)&&(!a?.prompt_tokens||a.more?.cached_tokens))return
     const speed=k==='avg'?summary(r).avg:rate(x)
     if(speed)return {r,i,speed}
    }).filter(v=>v!=null).sort((a,b)=>b.speed-a.speed)
    field('#pfranks').innerHTML=list.map(({r,i,speed},n)=>'<button data-score="'+i+'">'+(n+1)+'　'+h(r.label)+'　'+h(engineLabel(r))+'　'+h(r.profile.hardware?.gpu||'')+'　'+speed.toFixed(1)+' tok/s</button>').join('')||t('해당 기록 없음','No eligible records')
    field('#pfranks').querySelectorAll<HTMLButtonElement>('button').forEach(el=>el.onclick=()=>{this.picks=[all[+el.dataset.score!]];modal().close();this.render()})
   }
   for(const [selector,pref] of [['#pfgroup',groupKey],['#pfmetric',metricKey]]){
    const select=modal().querySelector<HTMLSelectElement>(selector)!
    const value=localStorage.getItem(pref)
    if(value&&Array.from(select.options).some(o=>o.value===value))select.value=value
    select.onchange=()=>{localStorage.setItem(pref,select.value);sort()}
   }
   field('#pffilter').oninput=sort
   sort()
  }
  if(id==='history'||id==='compare'){if(id==='compare')this.picks.forEach(r=>this.selected.add(r.id));await this.init();return}
  if(id==='png'||id==='mp4'){
   if(id==='mp4'&&s.board.running)return toast(t('Truth Benchmark 종료 후 영상 저장이 가능합니다.','Wait for Truth Benchmark to finish.'))
   this.exporting=true
   try{await exportPerf(this.root,this.picks,id==='mp4',this.tab)}
   finally{this.exporting=false;this.render()}
  }
 }
 async execute(endpoints:Endpoint[],plan:Plan){
  if(busy)return false
  this.ranks.stop()
  this.controller=new AbortController();busy=true
  const results:Result[]=[]
  try{
   for(const e of endpoints){
    this.controller.signal.throwIfAborted()
    let shown:Result['rows'][number]|undefined
    const r=await measure(e,current(this.session),plan,this.controller.signal,x=>{
     this.picks=[x]
     const current=x.rows.at(-1)
     if(current!==shown||x.state!=='running'||Date.now()-this.stamp>160){
      shown=current;this.stamp=Date.now();this.render()
     }
    })
    if(!r.profileId)recentEndpoints.set(r.id,e.url)
    results.push(r)
   }
   this.picks=results
   return results.every(x=>x.state==='done')
  }catch(err){
   if(!this.controller.signal.aborted)toast(err)
   if(this.picks[0]?.state==='running'){
    this.picks[0].rows=this.picks[0].rows.filter(x=>x.done)
    this.picks[0].state='partial'
   }
   return false
  }finally{
   busy=false;this.controller=undefined;this.render()
   if(this.root.isConnected&&this.picks.length===1)void this.ranks.refresh()
  }
 }
}
export function openPerformance(s:Session,hub=false){
 hubMode=hub
 if(!document.querySelector('.pf'))void new PerformanceScreen(s).init().catch(toast)
}
export async function beforeTruth(s:Session,conns:Endpoint[]){
 hubMode=false
 const remembered=localStorage.getItem(choice)==='run'
 const v=await ask()
 if(v!=='run'&&v!=='remember-run')return v==='skip'
 const profiles=projectProfiles(current(s))
 const targets=conns.filter((c,i)=>i===conns.findIndex(x=>x.model===c.model&&x.url===c.url))
  .map(c=>({...c,profileId:profiles.find(p=>p.id===c.profileId&&p.model===c.model&&p.url===c.url)?.id}))
 const cfg=remembered?{endpoints:targets,plan:savedPlan()}:await configure(s,{locked:targets,rememberRun:v==='remember-run'})
 if(!cfg)return false
 const ui=new PerformanceScreen(s)
 if(!await ui.execute(cfg.endpoints,cfg.plan)){
  toast(t('성능 측정 중단 또는 미완료. Truth Benchmark는 시작하지 않았습니다.','Performance incomplete. Truth Benchmark did not start.'))
  return false
 }
 if(modal().open)modal().close()
 ui.close()
 return true
}
