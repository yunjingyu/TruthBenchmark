import {invoke} from '@tauri-apps/api/core'
import {editLocalName} from './profiles'
import type {Hub,Project} from './hub'
import type {Run} from './domain'
import {packLength,packName} from './community/format.mjs'
import {changeVisibility,confirmWorldRun,connectedAccount,projectLookup,signIn,submitted,submitting,type RankingRef} from './community'
import {dialog,esc,icon,modal,t,toast} from './ui'

export function projectMenu(hub:Hub,p:Project){
 const local=hub.runs().filter(r=>p.ids.includes(r.id)&&!r.archive&&!r.imported)
 dialog(t('프로젝트 관리','Manage project'),`<section class="padded stack projectMenu">
  <strong>${esc(p.name)}</strong>
  <button id="renameProject">${icon('NotebookText',16)} ${t('프로젝트 이름 변경','Rename project')}</button>
  ${local.length?`<details><summary>${t('기록별 관리명 변경','Rename local records')}</summary><div class="stack">
   ${local.map((r,i)=>`<button data-local-name="${i}">${esc(r.label)} · ${esc(r.model)} · ${esc(new Date(r.created).toLocaleString())}</button>`).join('')}
  </div></details>`:''}
  <button id="manageProject">${icon('Globe2',16)} ${t('월드 랭킹 공개 관리','Manage world rankings')}</button>
 </section>`,'small')
 modal().querySelector<HTMLButtonElement>('#renameProject')!.onclick=()=>hub.edit(p)
 for(const button of modal().querySelectorAll<HTMLButtonElement>('[data-local-name]')){
  const run=local[Number(button.dataset.localName)]
  button.onclick=()=>editLocalName(run,async label=>{
   await invoke('rename_run',{id:run.id,label})
   run.label=label
   if(!hub.current)hub.render()
  })
 }
 modal().querySelector<HTMLButtonElement>('#manageProject')!.onclick=()=>projectVisibility(hub,p,false)
}
export function projectVisibility(hub:Hub,p:Project,deleting:boolean){
 if(hub.deleting||hub.current)return
 const updated=p.updated
 const rows=hub.runs().filter(r=>p.ids.includes(r.id)&&r.pack===p.pack&&!r.imported&&!r.archive&&r.settings&&packLength(r.pack)>0)
 const complete=({id,pack,mode}:Run)=>{
  const counts=hub.counts[id]?.byQuestion
  return counts?.length===packLength(pack)&&counts.every(n=>n===mode.count)
 }
 const runs=rows.filter(r=>submitted(r.id)||submitting(r.id)||complete(r))
 if(!deleting&&runs.length===1&&!submitting(runs[0].id))return confirmWorldRun(runs[0])
 const title=deleting?t('프로젝트 삭제','Delete project'):t('월드 랭킹 공개 관리','Manage world rankings')
 dialog(title,`<section class="padded stack removeProject" id="visibility">
  <strong>${esc(p.name)}</strong>
  ${deleting?`<label class="check"><input type="checkbox" id="localProject" checked> ${t('이 PC에서 프로젝트 삭제','Delete project from this PC')}</label>
   <small>${t('실행 기록과 답변, 공유 서버, 다른 프로젝트는 유지됩니다.','Saved runs, answers, shared servers and other projects stay on this PC.')}</small>
   ${runs.length?`<label class="check"><input type="checkbox" id="remoteProject"> ${t('월드 랭킹에서도 내리기','Withdraw from world rankings')}</label>`:''}`:''}
  ${runs.some(r=>submitting(r.id))?'<small>'+t('등록 대기 중인 기록이 있습니다. 프로젝트만 삭제해도 등록 요청은 유지됩니다.','Deleting this project does not cancel pending submissions.')+'</small>':''}
  <div id="runVisibility" class="stack" ${deleting?'hidden':''}>
   ${runs.length?`<button id="linkRuns">${icon('Link2',15)} ${t('GitHub 연결 · 내 공개 기록 확인','Connect GitHub · Check my results')}</button>
   <div class="stack" id="linkedRuns"></div>
   <small>${t('선택한 기록만 순위에서 내립니다. GitHub Gist의 공개 답변은 남습니다. 원문 삭제는 GitHub에서 별도로 진행하세요.','Withdrawal removes the selected runs from rankings. Public answers remain on GitHub. Delete the original Gist separately on GitHub.')}</small>`:
    '<p>'+t('완주한 Truth 200 또는 Truth Challenge 150 전체 기록만 등록할 수 있습니다.','Only complete Truth 200 or Truth Challenge 150 runs can be submitted.')+'</p>'}
  </div>
  <div class="note" id="visibilityStatus" role="status"></div>
  <div class="row end">
   <button id="keepProject">${t('닫기','Close')}</button>
   <button class="danger" id="confirmDeleteProject"></button>
  </div></section>`,'small')
 const d=modal(),q=<T extends HTMLElement=HTMLElement>(id:string)=>d.querySelector<T>('#'+id)!
 const root=q('visibility'),local=q<HTMLInputElement>('localProject'),remote=q<HTMLInputElement>('remoteProject')
 const box=q('runVisibility'),list=q('linkedRuns'),status=q('visibilityStatus')
 const link=q<HTMLButtonElement>('linkRuns'),apply=q<HTMLButtonElement>('confirmDeleteProject')
 const cancel=q<HTMLButtonElement>('keepProject'),close=q<HTMLButtonElement>('closeModal')
 const entries=new Map<Run,RankingRef>()
 const chosen=new Set<Run>()
 const failed=new Map<Run,string>()
 const live=()=>root.isConnected&&d.open
 const sync=()=>{
  box.hidden=deleting&&!remote?.checked
  if(box.hidden)chosen.clear()
  if(remote)remote.parentElement!.lastChild!.textContent=local.checked?t('월드 랭킹에서도 내리기','Also withdraw from world rankings'):t('월드 랭킹에서 내리기','Withdraw from world rankings')
  if(list)for(const input of list.querySelectorAll('input'))if(box.hidden)input.checked=false
  const del=!!local?.checked
  apply.hidden=!deleting&&!chosen.size
  apply.disabled=hub.deleting||(!del&&!chosen.size)||(!box.hidden&&deleting&&!chosen.size)
  apply.textContent=chosen.size?(del?t('프로젝트 삭제 및 순위 내리기','Delete and withdraw'):t('월드 랭킹에서 내리기','Withdraw from rankings'))+' ('+chosen.size+')':t('프로젝트 삭제','Delete project')
 }
 if(local)local.onchange=sync
 if(remote)remote.onchange=()=>{sync();if(remote.checked&&!list.childElementCount)void connect(false)}
 cancel.onclick=()=>d.close()
 d.oncancel=e=>{if(hub.deleting)e.preventDefault()}
 const locked=async(task:()=>Promise<void>)=>{
  if(hub.deleting||!live())return
  hub.deleting=true;root.inert=true;close.disabled=true;status.textContent=''
  try{
   await hub.waitForWrites()
   if(!live()||hub.current||!hub.updateIdleFor(p,updated))throw Error(t('실행 중이거나 프로젝트가 변경됐습니다.','Project changed or busy.'))
   await task()
  }catch(e){if(link)link.hidden=false;status.textContent=String(e)}
  finally{hub.deleting=false;root.inert=false;close.disabled=false;sync()}
 }
 function render(){
  list.replaceChildren()
  const title=document.createElement('b')
  title.textContent=t('연결된 공개 기록','Linked public runs')+' · '+[...entries.values()].filter(x=>!x.closed).length
  list.append(title)
  for(const r of runs){
   const ref=entries.get(r),shared=hub.projects.filter(x=>x.id!==p.id&&x.ids.includes(r.id))
   const row=document.createElement('div')
   row.className='linkedRun'
   const count=hub.counts[r.id]?.correct
   const pct=count?.length===packLength(r.pack)?' · '+(100*count.filter(n=>n>=r.mode.need).length/count.length).toFixed(1)+'%':''
   const name=document.createElement('label')
   if(deleting&&ref&&!ref.closed){
    const check=document.createElement('input')
    check.type='checkbox';check.checked=chosen.has(r)
    check.onchange=()=>{if(check.checked)chosen.add(r);else chosen.delete(r);sync()}
    name.append(check)
   }
   const tag=failed.get(r)??(ref?'#'+ref.issue+' · '+(ref.closed?t('내림','Withdrawn'):t('공개 중','Public')):submitting(r.id)?t('등록 대기','Pending'):t('미등록','Not listed'))
   name.append(r.label+pct)
   row.append(name)
   const desc=document.createElement('small')
   desc.textContent=[packName(r.pack),tag,new Date(r.created).toLocaleString()].join(' · ')
   row.append(desc)
   if(shared.length){
    const note=document.createElement('small')
    note.className='sharedRun'
    note.textContent=t('공유 중 · ','Shared with · ')+shared.map(x=>x.name).join(', ')
    row.append(note)
   }
   if(ref){
    const copy=document.createElement('button')
    copy.className='tiny'
    copy.textContent=t('공개 원문 주소 복사','Copy Gist URL')
    copy.onclick=async()=>{
     const url='https://gist.github.com/'+ref.gist
     try{await navigator.clipboard.writeText(url);toast(t('주소를 복사했습니다.','URL copied.'))}catch{status.textContent=url}
    }
    row.append(copy)
   }
   if(!failed.has(r)&&!deleting&&!submitting(r.id)&&(!ref||!ref.closed||ref.canRestore)){
    const add=document.createElement('button')
    add.className='tiny'
    add.textContent=!ref?t('공개하기','Publish'):ref.closed?t('다시 공개','Republish'):t('내리기','Withdraw')
    add.onclick=()=>confirmWorldRun(r,()=>projectVisibility(hub,p,false))
    row.append(add)
   }
   list.append(row)
  }
 }
 const connect=(prompt:boolean)=>locked(async()=>{
  link.hidden=true
  const login=await connectedAccount()||(prompt?await signIn(link,status):'')
  if(!login){link.hidden=false;return}
  chosen.clear();entries.clear();failed.clear();list.replaceChildren()
  const lookup=projectLookup(login)
  for(const [i,r] of runs.entries()){
   status.textContent=t('내 기록 확인 중 ','Checking results ')+(i+1)+' / '+runs.length
   try{
    const ref=await lookup(r)
    if(ref)entries.set(r,ref)
   }catch(e){failed.set(r,t('확인 실패 · ','Check failed · ')+String(e))}
  }
  status.textContent='';render()
 })
 if(link){
  link.onclick=()=>void connect(true)
  if(!deleting)void connect(false)
 }
 apply.onclick=()=>void locked(async()=>{
  const del=!!local?.checked
  if(deleting&&!box.hidden&&!chosen.size)return
  let done=0
  for(const r of [...chosen]){
   const ref=entries.get(r)!
   status.textContent='#'+ref.issue+' · '+t('내리는 중…','Withdrawing…')
   try{entries.set(r,await changeVisibility(r,ref))}
   catch(e){throw Error(t('내린 기록 ','Withdrawn ')+done+' · #'+ref.issue+' · '+String(e))}
   chosen.delete(r);done++;render()
  }
  if(del)await hub.deleteLocal(p,updated)
  if(done){
   status.textContent=t('선택한 기록을 내렸습니다. 랭킹 갱신 후 반영됩니다.','Selected records withdrawn. Rankings will refresh shortly.')
   if(del)toast(status.textContent)
  }
 })
 sync();cancel.focus()
}
