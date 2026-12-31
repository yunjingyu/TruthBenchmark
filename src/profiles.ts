import {invoke} from '@tauri-apps/api/core'
import {type Line,type Mode,resumeCount,loopbackEndpoint} from './domain'
import {$,dialog,esc,icon,opt,t,toast} from './ui'
import './profiles.css'

// The only persistent fields are the display information and a clean base URL.
// Keys typed for model discovery or for a run never enter this data structure.
export type Profile={id:string,url:string,model:string,label:string,publicName?:string}
type Book={profiles:Profile[],seen:string[],links:Record<string,string>}
const locationKey=(project:string)=>'truth:profiles:v1:'+project
export function removeProjectProfiles(project:string){
 // Keep other projects' server choices, even when the same run is shared.
 localStorage.removeItem(locationKey(project))
 sessionStorage.removeItem('tb-url:'+project)
}
const sensitive=/(?:bearer\s+|\bsk-(?:proj-)?[a-z0-9_-]{15,}|\bhf_[a-z0-9]{15,}|\b(?:access_token|api[_-]?key|authorization)\s*[:=])/i

export function baseURL(input:string){
 const raw=input.trim()
 try{
  if(!raw||/[\\\s?#]/.test(raw))throw Error()
  const url=new URL(raw.includes('://')?raw:'http://'+raw)
  if(!['http:','https:'].includes(url.protocol)||!url.hostname||url.password||url.username||sensitive.test(decodeURIComponent(url.href)))throw Error()
  return url.href.replace(/\/+$/,'')
 }catch{throw Error(t('서버 주소를 확인하세요. 인증 정보나 쿼리는 주소에 넣을 수 없습니다.','Use an HTTP(S) base URL without credentials, query or fragment.'))}
}

export function isLocal(url:string){
 try{
  const host=new URL(baseURL(url)).hostname
  return host==='localhost'||host==='[::1]'||/^127\.\d+\.\d+\.\d+$/.test(host)
 }catch{return false}
}

export function publicModelName(raw:string){
 const name=raw.trim()
 if(!name||name==='—'||/^unnamed model$/i.test(name)||new TextEncoder().encode(name).length>160||
    sensitive.test(name)||/[\x00-\x1f\x7f<>\\/:@\u202a-\u202e\u2066-\u2069]|\.\.|sk-|gh[pousr]_|github_pat_/i.test(name))
  throw Error(t('랭킹 등록명을 확인하세요. 주소·경로·인증 정보 없이 모델 이름만 입력하세요.','Enter a ranking name without paths, addresses or credentials.'))
 return name
}
export function rankingNameField(value='',fixed=false){
 return '<label>'+t('랭킹 등록명','Ranking name')+'<input class="publicName" autocomplete="off" value="'+esc(value)+'" placeholder="'+t('자동 · 모델 정보 사용','Automatic · use model info')+'" '+(fixed?'readonly':'')+'></label>'
}

// A native select keeps the full catalogue visible even when the ID field has a value.
export function modelChoices(input:HTMLInputElement,anchor:HTMLElement){
 const list=document.createElement('select')
 list.className='modelChoices'
 list.setAttribute('aria-label',t('서버 모델 선택','Select a server model'))
 list.hidden=true
 anchor.before(list)
 const sync=()=>{list.value=input.value;if(list.selectedIndex<0)list.selectedIndex=0}
 input.addEventListener('input',sync)
 list.onchange=()=>{
  if(!list.value){input.focus();input.select();return}
  input.value=list.value
  input.dispatchEvent(new Event('input',{bubbles:true}))
  input.dispatchEvent(new Event('change',{bubbles:true}))
 }
 return (ids:string[]=[])=>{
  list.hidden=input.readOnly||!ids.length
  list.replaceChildren(new Option(t('모델 선택 · ','Select model · ')+ids.length,''))
  for(const id of ids)list.append(new Option(id,id))
  if(ids.length===1&&!input.value&&!input.readOnly){
   input.value=ids[0]
   input.dispatchEvent(new Event('input',{bubbles:true}))
  }
  sync()
 }
}

export function editLocalName(run:{model:string,label:string},save:(name:string)=>Promise<void>){
 dialog(t('프로젝트 관리명 변경','Rename local record'),`<form class="padded stack" id="editLocalName">
  <small>${esc(run.model)}</small>
  <label>${t('프로젝트 관리명','Local display name')}<input autocomplete="off" required value="${esc(run.label)}"></label>
  <small>${t('이 기록을 사용하는 프로젝트에 반영됩니다. 모델 ID와 랭킹 등록명은 유지됩니다.','Applies to projects using this record. The model ID and ranking name stay the same.')}</small>
  <div role="status" class="errorMsg"></div>
  <div class="row end"><button type="button">${t('취소','Cancel')}</button><button class="primary" type="submit">${t('저장','Save')}</button></div>
 </form>`,'small')
 const form=$<HTMLFormElement>('#editLocalName'),input=form.querySelector('input')!
 const submit=form.querySelector<HTMLButtonElement>('.primary')!
 form.querySelector('button')!.onclick=()=>$('#closeModal').click()
 input.select()
 form.onsubmit=async event=>{
  event.preventDefault()
  if(submit.disabled)return
  try{
   const name=input.value.trim()
   if(!name||sensitive.test(name)||/[\x00-\x1f\x7f]|:\/\//.test(name))throw Error(t('관리명을 확인하세요.','Check the local name.'))
   submit.disabled=true
   if(name!==run.label)await save(name)
   if(form.isConnected)$('#closeModal').click()
  }catch(e){submit.disabled=false;form.querySelector('[role=status]')!.textContent=String(e)}
 }
}

function clean(p:Profile):Profile{
 const label=p.label.trim()||p.model.trim(),model=p.model.trim(),url=baseURL(p.url)
 if(!model||!p.id||[model,label].some(x=>/[\u0000-\u001f\u007f]|:\/\//.test(x)||sensitive.test(x))){
  throw Error(t('모델 ID와 표시 이름을 확인하세요.','Check the model ID and display name.'))
 }
 return {id:p.id,url,model,label,publicName:p.publicName?.trim()?publicModelName(p.publicName):undefined}
}

function read(project:string):Book{
 const shared='truth:shared-servers:v2'
 if(!localStorage.getItem(shared)){
  const all=new Map<string,Profile>()
  for(const k of Object.keys(localStorage).filter(k=>k.startsWith('truth:profiles:v1:'))){
   for(const p of JSON.parse(localStorage.getItem(k)!).profiles||[])all.set(p.id,clean(p))
  }
  localStorage.setItem(shared,JSON.stringify([...all.values()]))
 }
 const raw=localStorage.getItem(locationKey(project))||'{"links":{},"seen":[]}'
 const {seen,links}=JSON.parse(raw),profiles=JSON.parse(localStorage.getItem(shared)!)
 if(!Array.isArray(profiles)||!Array.isArray(seen))throw Error(t('프로필 목록을 읽을 수 없습니다.','Cannot read profiles.'))
 const valid=profiles.map(clean),available=new Set(valid.map(p=>p.id))
 const assigned:Record<string,string>={}
 if(links&&typeof links==='object')for(const [run,id] of Object.entries(links)){
  if(typeof id==='string'&&available.has(id))assigned[run]=id
 }
 return {profiles:valid,seen:seen.filter(s=>typeof s==='string'),links:assigned}
}
function write(project:string,book:Book){
 localStorage.setItem('truth:shared-servers:v2',JSON.stringify(book.profiles.map(clean)))
 localStorage.setItem(locationKey(project),JSON.stringify({seen:book.seen,links:book.links}))
}
const same=(a:Profile,b:Profile)=>a.url===b.url&&a.model===b.model&&a.label===b.label&&a.publicName===b.publicName

// A Performance shortcut is replaced on each save. It never becomes a shared
// profile unless the user explicitly saves it from the profile editor.
export function performanceShortcut(values:Omit<Profile,'id'>){
 return clean({id:'recent',url:values.url,model:values.model,label:values.label,publicName:values.publicName})
}
export function linkedProfiles(){
 const ids=new Set<string>()
 for(const key of Object.keys(localStorage).filter(k=>k.startsWith('truth:profiles:v1:'))){
  const links=JSON.parse(localStorage.getItem(key)!).links||{}
  for(const id of Object.values(links))if(typeof id==='string')ids.add(id)
 }
 return ids
}
export function removeUnusedProfiles(project:string,selection:Profile[]){
 const book=read(project),links=linkedProfiles()
 const ids=new Set(selection.map(p=>p.id))
 if(selection.some(p=>links.has(p.id)||!book.profiles.some(v=>v.id===p.id&&same(v,p))))
  throw Error(t('프로필이 변경되었거나 프로젝트에 연결되어 있습니다. 설정을 다시 열어 주세요.','A profile changed or is linked to a project. Reopen settings.'))
 book.profiles=book.profiles.filter(p=>!ids.has(p.id))
 write(project,book)
}

export function projectProfiles(project?:string,_lines:Line[]=[]){
 return read(project||'local').profiles
}

export function boundProfile(project:string|undefined,line:Line,profiles:Profile[]){
 if(!project||!profiles.length)return
 const id=read(project).links[line.run.id]
 return profiles.find(p=>p.id===id&&p.model===line.run.model)
}

// A profile explicitly selected when creating a run is also its resume target.
// A temporary URL entered in the resume form never changes a saved link.
export function linkProfile(project:string,line:Line,mode:Mode|undefined,id:string){
 const book=read(project)
 link(book,line,mode,id)
 if(!book.seen.includes(line.run.id))book.seen.push(line.run.id)
 write(project,book)
}

function editable(l:Line,mode?:Mode){
 return resumeCount(l,mode||l.run.mode)>0
}
function link(book:Book,line:Line,mode:Mode|undefined,id:string){
 if(line.live||!editable(line,mode))throw Error(t('진행 중이거나 완료된 기록은 변경할 수 없습니다.','Cannot reassign a running or completed run.'))
 if(!id){delete book.links[line.run.id];return}
 const profile=book.profiles.find(p=>p.id===id)
 if(!profile||profile.model!==line.run.model)throw Error(t('기록과 동일한 모델 ID를 선택하세요.','Choose the same model ID as the saved run.'))
 book.links[line.run.id]=id
}

export function saveProfile(project:string,values:Omit<Profile,'id'>,id?:string,assign?:{line:Line,mode?:Mode}){
 const book=read(project), p=clean({id:id||crypto.randomUUID(),...values})
 const ix=book.profiles.findIndex(v=>v.id===id)
 if(id&&ix<0)throw Error(t('프로필이 이미 삭제됐습니다.','This profile has been removed.'))
 const match=book.profiles.find(v=>same(v,p)&&v.id!==id)
 if(match&&id)throw Error(t('동일한 프로필이 있습니다.','This profile already exists.'))
 if(ix>=0){
  if(book.profiles[ix].model!==p.model&&linkedProfiles().has(p.id))
   throw Error(t('연결된 모델 ID는 변경할 수 없습니다. 새 프로필을 추가하세요.','The model ID is linked to a run. Add a new profile instead.'))
  book.profiles[ix]=p
 }else if(!match)book.profiles.push(p)
 if(assign)link(book,assign.line,assign.mode,(match||p).id)
 write(project,book)
 return match||p
}

export function profileOptions(profiles:Profile[],selected?:string){
 return opt('',t('직접 입력','Enter manually'),!selected)+profiles.map(p=>
  opt(p.id,p.label+'  ·  '+p.url,selected===p.id)).join('')
}

export function manageProfiles(project?:string,lines:Line[]=[],mode?:Mode,current?:Line,back?:()=>void){
 if(!project){toast(t('먼저 프로젝트를 열어 주세요.','Open a project first.'));return}
 const projectId=project
 const ordered=current&&lines.includes(current)?[current,...lines.filter(l=>l!==current)]:lines
 const pending=ordered.filter(l=>editable(l,mode)&&!l.live)
 let profiles:Profile[]
 try{profiles=projectProfiles(projectId,lines)}catch(e){toast(e);return}
 dialog(t('모델 서버 프로필','Model server profiles'),`
 <section id="projectProfiles" class="padded stack">
  ${back?'<div><button type="button" id="backToRun" class="tiny bare">'+icon('ArrowLeft',15)+t('서버 연결 · 실행','Connect & run')+'</button></div>':''}
  ${ordered.length?`<div class="flow"><strong>${t('이 프로젝트의 모델','Project models')}</strong><small>${pending.length?t('이어서 실행할 때 적용','Used when resuming'):''}</small></div>
   <div id="profileBindings"></div>`:''}
  <div class="flow"><span class="note">${t('서버는 모든 프로젝트에서 공유합니다. API 키는 저장하지 않습니다.','Servers are shared across projects. API keys are never stored.')}</span>
   <button class="tiny" id="profileNew">${icon('Plus',15)}${t('새 프로필','New profile')}</button></div>
  <div id="profileList"></div>
  <form id="profileEdit" class="box stack">
   <div class="flow"><strong id="profileHeading"></strong><button class="tiny bare" type="button" id="profileDelete">${icon('Trash2',14)}${t('삭제','Remove')}</button></div>
   <label ${pending.length?'':'hidden'}>${t('저장할 때 연결할 모델','Assign on save')}<select id="profileTarget">${opt('',t('프로필만 저장','Save profile only'))}${pending.map(l=>opt(l.run.id,l.run.label+' · '+l.run.model)).join('')}</select></label>
   <label>Base URL<input id="profileUrl" autocomplete="off" required placeholder="http://127.0.0.1:8080/v1"></label>
   <div class="pair">
    <label>${t('모델 ID','Model ID')}<input id="profileModel" required autocomplete="off" placeholder="model-id"></label>
    <label>${t('프로젝트 관리명','Local display name')}<input id="profileLabel" autocomplete="off" placeholder="${t('모델 ID 사용','Use model ID')}"></label>
   </div>
   ${rankingNameField()}
   ${localApiPicker()}
   <div class="flow"><label class="grow">${t('모델 조회용 API 키 · 선택','API key for discovery · optional')}<input type="password" autocomplete="off" id="profileKey"></label>
    <button id="profileFind" type="button">${icon('RefreshCw',15)}${t('모델 조회','Models')}</button></div>
   <div class="flow"><span id="profileStatus" class="hint" role="status"></span><button class="primary" type="submit">${icon('Check',15)}${t('저장','Save')}</button></div>
   <div id="profileConfirm" hidden><div class="flow"><span>${t('모든 프로젝트에서 이 서버를 삭제할까요? 실행 기록은 유지됩니다.','Remove this server from all projects? Existing runs will be kept.')}</span>
    <div class="row"><button type="button" id="profileKeep" class="tiny bare">${t('취소','Cancel')}</button><button type="button" id="profileRemove" class="tiny danger">${t('삭제','Remove')}</button></div></div></div>
  </form>
 </section>`)
 const input=(name:string)=>$<HTMLInputElement>('#profile'+name)
 const url=input('Url'),key=input('Key'),model=input('Model'),label=input('Label')
 const ranking=$<HTMLInputElement>('#profileEdit .publicName')
 const choicesForModel=modelChoices(model,model.closest<HTMLElement>('.pair')!)
 let lastModel=''
 model.oninput=()=>{
  if(model.value!==lastModel){ranking.value='';if(label.value===lastModel)label.value='';lastModel=model.value}
 }
 const target=$<HTMLSelectElement>('#profileTarget')
 const status=$('#profileStatus'),ask=$('#profileConfirm'),list=$('#profileList'),find=$<HTMLButtonElement>('#profileFind')
 let selected:string|undefined,query=0
 const active=(id:string)=>lines.some(l=>l.live&&boundProfile(projectId,l,profiles)?.id===id)
 function bindings(){
  if(!ordered.length)return
  const list=$('#profileBindings')
  list.replaceChildren()
  for(const line of ordered){
   const assigned=boundProfile(projectId,line,profiles)
   const choices=profiles.filter(p=>p.model===line.run.model)
   const row=document.createElement('div')
   row.className='profileBinding'
   const canAssign=pending.includes(line)
   const state=line.live?t('실행 중','Running'):canAssign?t('미완료','Pending'):t('저장 기록','Saved')
   row.innerHTML=`<div class="flow"><strong>${esc(line.run.label)}</strong><small>${state}</small></div>
    <div class="hint">${esc(line.run.model)}</div>`+(canAssign?`
    <div class="bindRow">
     <select aria-label="${esc(line.run.label)}">
      ${opt('',t('연결 안 함','Unassigned'),!assigned)}${choices.map(p=>opt(p.id,p.label+' · '+p.url,assigned?.id===p.id)).join('')}
     </select>
     <button type="button" class="tiny probe">${icon('RefreshCw',13)}${t('연결 확인','Check')}</button>
     <button type="button" class="tiny assign">${icon('Check',13)}${t('연결 저장','Save link')}</button>
     <button type="button" class="tiny addFor">${icon('Plus',13)}${t('새 서버','New server')}</button>
    </div>
    <div class="bindFeedback">
     <input type="password" autocomplete="off" placeholder="${t('조회용 API 키 · 선택','Test key · optional')}" aria-label="API key">
     <span class="hint" role="status"></span>
    </div>`:assigned?`<div class="hint">${esc(assigned.url)}</div>`:'')
   list.append(row)
   if(!canAssign)continue
   const select=row.querySelector('select')!,token=row.querySelector('input')!
   const check=row.querySelector<HTMLButtonElement>('.probe')!,save=row.querySelector<HTMLButtonElement>('.assign')!
   const note=row.querySelector<HTMLElement>('[role=status]')!
   let version=0
   const feedback=(s:unknown,bad=false)=>{note.textContent=String(s);note.classList.toggle('errorMsg',bad)}
   const reset=()=>{
    version++;token.value='';check.disabled=!select.value
    save.disabled=false
    feedback(choices.length?'':t('같은 모델 ID의 서버를 추가하세요.','Add a server with this model ID.'))
   }
   select.onchange=reset;reset()
   check.onclick=async()=>{
    const profile=choices.find(p=>p.id===select.value)
    if(!profile)return
    const v=++version
    check.disabled=true
    feedback(t('연결 중…','Connecting…'))
    try{
     const ids=await invoke<string[]>('models',{url:profile.url,key:token.value.trim()})
     if(v!==version||!row.isConnected)return
     const ok=ids.includes(line.run.model)
     save.disabled=!ok
     feedback(ok?t('모델 ID 일치','Model ID verified'):t('이 서버에 해당 모델 ID가 없습니다.','Model ID not listed by server.'),!ok)
    }catch(e){if(v===version)feedback(e,true)}
    finally{if(v===version)check.disabled=false}
   }
   save.onclick=()=>{
    try{
     linkProfile(projectId,line,mode,select.value)
     feedback(select.value?t('연결 저장됨','Link saved'):t('연결 해제됨','Link removed'))
     token.value=''
    }catch(e){feedback(e,true)}
   }
   row.querySelector<HTMLButtonElement>('.addFor')!.onclick=()=>newFor(line)
  }
 }
 const message=(text:unknown,error=false)=>{status.classList.toggle('errorMsg',error);status.textContent=String(text)}
 const invalidate=()=>{query++;key.value='';find.disabled=false;choicesForModel();message('')}
 key.oninput=()=>{query++;find.disabled=false;choicesForModel();message('')}
 function edit(p?:Profile){
  invalidate();selected=p?.id
  target.value=''
  $('#profileHeading').textContent=p?t('프로필 편집','Edit profile'):t('프로필 추가','Add profile')
  $('#profileDelete').hidden=!p;ask.hidden=true
  url.value=p?.url||'';model.value=p?.model||'';label.value=p?.label||''
  ranking.value=p?.publicName||'';lastModel=model.value
  list.innerHTML=profiles.map(v=>`<button type="button" aria-pressed="${v.id===selected}">${icon('Server',17)}<span class="clip">${esc(v.label)}<small class="clip">${esc(v.model)}</small></span><span class="clip">${esc(v.url)}</span></button>`).join('')
  list.querySelectorAll('button').forEach((b,i)=>b.onclick=()=>edit(profiles[i]))
 }
 function newFor(line?:Line){
  edit()
  if(line){target.value=line.run.id;lastModel=model.value=line.run.model;label.value=line.run.label}
  url.focus()
 }
 target.onchange=()=>{
  const line=pending.find(l=>l.run.id===target.value)
  if(!line)return
  if(!selected){model.value=line.run.model;model.dispatchEvent(new Event('input'));if(!label.value)label.value=line.run.label}
  if(line.run.model!==model.value)message(t('기록과 모델 ID가 다릅니다.','Model ID mismatch.'),true)
 }
 $('#profileNew').onclick=()=>newFor()
 $('#profileDelete').onclick=()=>{ask.hidden=false}
 $('#profileKeep').onclick=()=>{ask.hidden=true}
 $('#profileRemove').onclick=()=>{
  try{
   if(selected&&active(selected))throw Error(t('실행 중인 서버는 삭제할 수 없습니다.','Cannot remove an active server.'))
   const book=read(projectId)
   book.profiles=book.profiles.filter(p=>p.id!==selected)
   for(const id of Object.keys(book.links))if(book.links[id]===selected)delete book.links[id]
   write(projectId,book);profiles=book.profiles;bindings();edit(profiles[0])
  }catch(e){message(e,true)}
 }
 const local=bindLocalApi(r=>{newFor();url.value=r.url;lastModel=model.value=r.model;label.value=r.model||r.app})
 url.oninput=()=>{local.value='';invalidate()}
 find.onclick=async()=>{
  const request=++query
  find.disabled=true;message(t('연결 중…','Connecting…'))
  try{
   const ids=await invoke<string[]>('models',{url:baseURL(url.value),key:key.value.trim()})
   if(request!==query||!find.isConnected)return
   choicesForModel(ids)
   message(ids.length+t('개 모델',' models'))
  }catch(e){if(request===query)message(e,true)}
  finally{if(request===query)find.disabled=false}
 }
 $<HTMLFormElement>('#profileEdit').onsubmit=e=>{
  e.preventDefault()
  try{
   if(selected&&active(selected))throw Error(t('실행 중인 서버는 변경할 수 없습니다.','Cannot edit an active server.'))
   const line=pending.find(l=>l.run.id===target.value)
   const p=saveProfile(projectId,{url:url.value,model:model.value,label:label.value,publicName:ranking.value},selected,line?{line,mode}:undefined)
   profiles=projectProfiles(projectId);bindings();edit(p)
   message(line?t('연결 저장됨','Link saved')+' · '+line.run.label:t('저장했습니다.','Profile saved.'))
  }catch(err){message(err,true)}
 }
 if(back)$('#backToRun').onclick=back
 const holder=$('#projectProfiles')
 $('#modal').addEventListener('close',()=>{
  holder.querySelectorAll<HTMLInputElement>('input[type=password]').forEach(el=>el.value='')
  query++
 },{once:true})
 bindings()
 edit(profiles[0])
}

type LocalApi={app:string,url:string,model:string,auth:boolean,gpu?:number[]}
let search:Promise<LocalApi[]>|undefined
export function localApiPicker(){return `<div class="flow apiChooser"><select class="grow serverProfile" style="min-width:0;flex:1" aria-label="${t('모델 선택','Select model')}"></select><button type="button" class="localRefresh">${t('로컬 모델 찾기','Find local models')}</button></div>`}
export function bindLocalApi(choose:(r:LocalApi)=>void,root:ParentNode=document,profiles:Profile[]=[],selected='',requiredModel=''){
 const local=root.querySelector<HTMLSelectElement>('.apiChooser select')!
 const refresh=root.querySelector<HTMLButtonElement>('.localRefresh')!
 let rows:LocalApi[]=[]
 const draw=(value:string,msg='')=>{
  const group=(label:string)=>{const g=document.createElement('optgroup');g.label=label;local.append(g);return g}
  local.replaceChildren(new Option(t('직접 입력','Enter manually'),''))
  const live=group(msg||t('실행 중인 서버','Running servers'))
  rows.forEach((r,i)=>live.append(new Option([r.model||(r.auth?t('인증 필요','Authentication required'):t('모델 없음','No model')),r.app,r.gpu?.length?'GPU '+r.gpu.join(', '):'',r.url].filter(Boolean).join(' · '),'@'+i)))
  if(profiles.length){
   const saved=group(t('저장된 서버','Saved servers'))
   for(const p of profiles)saved.append(new Option(p.label+' · '+p.model+' · '+p.url,p.id))
  }
  local.value=value
  if(local.selectedIndex<0)local.value=''
 }
 async function discover(){
  refresh.disabled=true
  refresh.textContent=t('검색 중…','Searching…')
  try{
   const found=await(search??=invoke<LocalApi[]>('local_openai_models').finally(()=>search=undefined))
   const old=local.value,prev=old.startsWith('@')?rows[+old.slice(1)]:null
   rows=found.filter(r=>!requiredModel||!r.model||r.model===requiredModel)
   const ix=prev?rows.findIndex(r=>r.url===prev.url&&r.model===prev.model):-1
   draw(prev?(ix<0?'':'@'+ix):old,rows.length?'':t('실행 중인 모델 없음','No running models'))
   refresh.textContent=t('새로고침','Refresh')+' ('+rows.length+')'
  }catch(e){refresh.textContent=t('검색 실패 · 재시도','Search failed · Retry');toast(e)}
  finally{refresh.disabled=false}
 }
 local.onchange=()=>{
  const p=profiles.find(r=>r.id===local.value)
  choose(local.value.startsWith('@')?rows[+local.value.slice(1)]:{app:'',auth:false,url:p?.url||'',model:p?.model||''})
 }
 refresh.onclick=()=>void discover()
 draw(selected)
 void discover()
 return Object.assign(local,{showProfile:(id:string)=>draw(id)})
}
