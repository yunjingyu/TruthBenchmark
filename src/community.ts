import {packOptions,sections,personalRanks,type Scope} from './packScope'
import type {Hub} from './hub'
import {performanceRanks} from './community/performance.mjs'
import {history as performanceHistory} from './performanceRun'
import './community/performance.css'
import {invoke} from '@tauri-apps/api/core'
import {listen} from '@tauri-apps/api/event'
import {type ApiKey,baseURL,publicModelName,rankingNameField} from './profiles'
import {version} from '../package.json'
import type {Run,Pack,Line,Mode,Attempt,Detail} from './domain'
import {$,ko,t,icon,dialog,esc,toast,modal} from './ui'
import {cleanSettings,PACK,CHALLENGE,packLength,packName,sectionIndex,scopeRecords,sample,compress,digest,legacyAnswers,legacyReport,modelProfile} from './community/format.mjs'
import {validate,stable,unpack,measurementRow} from './community/check.mjs'
import {rankings,leaderTabs,bindLeaders,environmentPreview} from './community/rank.mjs'
import './community/rank.css'
import './community.css'

const pref='truth:community:1', job='truth:send:', receipt='truth:submitted:'
type Profile={model:string,server:string,public:Record<string,any>}
type Preferences={privateSystem?:boolean,challenge?:boolean,automatic?:boolean,enabled:boolean,user:string,answers:boolean,profiles:Profile[]}
const read=(key:string)=>JSON.parse(localStorage.getItem(key)||'null')
const prefs=():Preferences=>({answers:true,...(read(pref)??{enabled:false,user:'',automatic:true,profiles:[]})})
export const privateSystem=()=>prefs().privateSystem===true
const keys=(pre:string)=>Object.keys(localStorage).filter(x=>x.startsWith(pre))
const gh=(action:string,payload:any={})=>invoke<any>('community_github',{action,payload})
const serverKey=(url:string)=>digest(url.trim().replace(/\/+$/,''))
const update=(enabled:boolean)=>invoke('community_enabled',{enabled})
const status=(id:string,msg:string)=>{const j=read(job+id);if(j)localStorage.setItem(job+id,JSON.stringify({...j,msg}))}
const active=new Set<string>()
let epoch=0
const clean=(v:string)=>v.length<=160&&!/[<>\\\n\r]|:\/\/|bearer |sk-|gh[pousr]_/i.test(v)
function requireModelName(name:unknown){
 if(typeof name!=='string'||!name.trim()||/^unnamed model$/i.test(name.trim()))throw Error(t('공개 등록 전에 설정에서 모델명을 지정하세요.','Set a model name in Settings before sharing.'))
}
async function reserve(id:string){
 const j=read(job+id)
 if(!j||j.gist||!prefs().enabled||read(receipt+id))return
 if(await gh('account')!==j.user)throw Error('GitHub account changed')
 if(read(job+id)?.header.nonce!==j.header.nonce||!prefs().enabled)return
 requireModelName(j.header.profile?.name)
 const r=await gh('begin',{data:JSON.stringify(j.header)})
 const current=read(job+id)
 if(current&&r.user===current.user)localStorage.setItem(job+id,JSON.stringify({...current,gist:r.gist,online:!current.finished&&!current.offline,msg:''}))
}
const discoveries=new Map<string,Promise<{profile:Record<string,any>}>>()
function discover(server:string,url:string,model:string,key:ApiKey,fingerprint:boolean){
 const id=JSON.stringify([server,model,key,fingerprint])
 let req=discoveries.get(id)
 if(!req){
  req=invoke<{profile:Record<string,any>}>('community_discover',{url,key,model,fingerprint}).finally(()=>discoveries.delete(id))
  discoveries.set(id,req)
 }
 return req
}
export function pendingCommunityRun(id:string){
 const entry=read(job+id)
 return !!entry&&!entry.finished&&prefs().enabled
}

export async function beginCommunity(pack:Pack,line:Line,url:string,resume:boolean,mode:Mode,lanes:number,apiKey:ApiKey=''){
 const c=prefs(),r=line.run
 if(!packLength(pack.hash)||!r.settings||r.imported||r.archive||read(receipt+r.id))return
 const ticket=epoch,key=job+r.id
 const server=await serverKey(baseURL(url)),override=c.profiles.find(x=>x.model===r.model&&x.server===server)
 const eligible=c.enabled&&!!c.user&&(pack.hash===PACK||c.challenge)&&r.settings.start===0&&r.settings.end===packLength(pack.hash)-1&&(override||c.automatic)
 const auto=!!eligible&&(!resume||!!read(key))
 if(!auto&&read(key))localStorage.removeItem(key)
 if(resume&&!r.environment&&!auto)return
 try{
 let detected:Record<string,any>
 try{
  if(auto&&!override)toast(t('모델·실행 장치 확인 중 · 처음에는 파일 해시 계산에 시간이 걸려요.','Detecting hardware and model. The first file hash may take a moment.'))
  detected=(await discover(server,url,r.model,apiKey,auto&&!override)).profile
 }catch(e){
  if(auto&&!override)throw e
  detected={capture:'missing'}
 }
 const env=await invoke<Record<string,any>|null>('save_environment',{id:r.id,profile:detected,resume})
 if(env)r.environment=env
 if(!auto)return
 let profile
 if(override){
  for(const f of [override.public.file,override.public.binary])if(f&&!(await invoke('community_unchanged',{sha:f.sha})))throw Error(t('파일 변경 · 설정에서 파일을 다시 선택하세요.','File changed. Select it again in Settings.'))
  profile=visibleProfile({...override.public,capture:'manual'})
 }else{
  profile=visibleProfile(detected)
  if(profile.file&&Number.isSafeInteger(detected.params)&&detected.params>0)profile.params=detected.params
  if(profile.file&&profile.params)profile.bpw=Number((8*profile.file.bytes/profile.params).toFixed(5))
  if((!profile.name&&!r.publicName)||!profile.engine)throw Error('No public model metadata')
 }
 if(r.publicName)profile.name=publicModelName(r.publicName)
 profile=rankingProfile(profile,!!c.privateSystem)
 requireModelName(profile.name)
 if(ticket!==epoch||!prefs().enabled)return
 if(resume){
  const prev=read(key)
  if(prev&&!prev.finished&&(prev.user!==c.user||prev.server!==server||stable(prev.header.mode)!==stable(mode)||stable(prev.header.profile)!==stable(profile))){
   localStorage.removeItem(key);toast(t('실행 환경이 달라 자동 등록을 취소했습니다.','Environment changed. Automatic submission cancelled.'))
  }
  return
 }
 const settings=cleanSettings(r.settings)
 if(settings.execution==='independent')Object.assign(settings,{lanes})
 const header={schema:1,app:version,grader:(pack.hash===PACK?'truth200/':'challenge150/')+version,nonce:crypto.randomUUID(),pack:pack.hash,mode,profile,settings,answers:c.answers,parent:pendingRecipe&&pendingRecipe.header.pack===pack.hash&&stable(pendingRecipe.header.settings)===stable(settings)&&stable(pendingRecipe.header.mode)===stable(mode)?pendingRecipe.issue:null}
 if(ticket!==epoch||!prefs().enabled)return
 localStorage.setItem(key,JSON.stringify({user:c.user,header,server,created:Date.now(),msg:''}))
 if(!navigator.onLine){const j=read(key);localStorage.setItem(key,JSON.stringify({...j,offline:true}));return}
 await reserve(r.id)
 }catch(e){if(!auto){toast(t('실행 환경 저장 실패 · ','Environment not saved · ')+String(e));return}
 if(resume)localStorage.removeItem(key);status(r.id,String(e));toast(t('커뮤니티 등록 대기 · ','Community pending · ')+String(e))}
}
export function finishCommunity(line:Line){
 const id=line.run.id,j=read(job+id)
 if(!j||j.finished||!prefs().enabled)return
 if(!complete(line)||line.run.mode.count!==j.header.mode.count)return
 localStorage.setItem(job+id,JSON.stringify({...j,finished:Date.now()}))
 void transmit(id)
}
async function transmit(id:string){
 if(active.has(id)||!navigator.onLine||!prefs().enabled)return
 let j=read(job+id)
 if(!j?.finished||(j.header.pack!==PACK&&!prefs().challenge)||j.user!==prefs().user||j.header.answers&&!prefs().answers)return
 active.add(id)
 const stamp=epoch
 try{
 if(!j.gist)await reserve(id)
 j=read(job+id)
 if(!j?.gist||stamp!==epoch)return
 const attempts=await invoke<Attempt[]>('load_attempts',{id})
 const rows=[]
 for(const a of attempts.sort((a,b)=>a.idx-b.idx||a.rep-b.rep)){
 if(stamp!==epoch)return
 const d=await invoke<Detail>('load_detail',{id,idx:a.idx,rep:a.rep})
 rows.push(await sample(a,d,j.header.answers,j.header.pack))
 }
 const data={header:j.header,online:!!j.online,rows,duration:j.finished-j.created}
 await validate(data)
 const {data:encoded,sha,size}=await compress(data)
 if(await gh('account')!==j.user)throw Error('GitHub account changed')
 if(stamp!==epoch||!prefs().enabled||!read(job+id))return
 const issue=await gh('finish',{gist:j.gist,data:encoded,sha})
 localStorage.setItem(receipt+id,JSON.stringify({issue,size,name:j.header.profile.name,gist:j.gist,sha,login:j.user,sentAt:Date.now()}))
 localStorage.removeItem(job+id)
 toast(t('월드 랭킹 등록 접수 #','World ranking submission #')+issue)
 }catch(e){status(id,String(e));toast(t('월드 랭킹 등록 대기 · ','Submission pending · ')+String(e))}finally{active.delete(id)}
}
async function retry(){
 if(!prefs().enabled)return
 for(const k of keys(job)){
 const j=read(k)
 if(!j)continue
 const id=k.slice(job.length)
 if(read(receipt+id)){localStorage.removeItem(k);continue}
 if(!j.finished&&!j.gist&&!j.offline&&Date.now()-j.created<300000)continue
 if(!j.finished&&!active.has(id)){
 const rows=await invoke<Attempt[]>('load_attempts',{id}).catch(()=>[])
 if(rows.length===packLength(j.header.pack)*j.header.mode.count&&rows.every(a=>['pass','limit','fail'].includes(a.status))){
 localStorage.setItem(k,JSON.stringify({...j,finished:Date.now()}))
 }
 }
 await transmit(id)
 }
}
export async function startCommunity(){
 await update(prefs().enabled)
 window.addEventListener('online',()=>void retry())
 window.setInterval(()=>void retry(),300000)
 await retry()
}
export let pendingRecipe:any
export function consumeRecipe(){pendingRecipe=undefined}
type PublicRow=Omit<Attempt,'note'|'published'> & {answer?:string,points?:[number,number|null,number][]}
type PublicProfile={name:string,quant?:string,bpw?:number,sizeBytes?:number,file?:{sha:string,bytes:number},engine?:string,hardware?:{gpu?:string}}
export type PublishedResult={
 record:{issue:number,user:string,header:{profile:PublicProfile,pack:string,mode:Mode,settings:Run['settings'],app:string}},
 run:{rows:PublicRow[]}
}
export function publicAttempts({record,run}:PublishedResult):Attempt[]{
 return run.rows.map(({answer,points,...row})=>{
  const detail:Detail|null=answer===undefined?null:{text:answer,reasoning:'',points:points?.map(([at,n,len])=>[at,len,0,n])}
  const loop=row.finish==='loop_reasoning'?t('추론 반복 감지','Reasoning loop'):row.finish==='loop_answer'?t('답변 반복 감지','Answer loop'):''
  const regrade=!loop&&answer&&row.status!=='limit'?async()=>{
   const v=await invoke<{correct:boolean,note:string}>('grade_answer',{idx:row.idx,answer,pack:record.header.pack})
   return (v.correct?'✓ ':'✗ ')+v.note
  }:undefined
  return {...row,note:loop,more:row,published:{mode:record.header.mode,detail,regrade}}
 })
}
export function useRankingSettings(r:PublishedResult['record']){
 pendingRecipe=r
 modal().close()
 toast(t('다음 동일 문제집 새 실행에 적용 · 서버와 모델을 선택하세요.','Applied to the next run of the same pack. Choose your server and model.'))
}
export function communityRanks(hub:Hub,openBoard:(entries:PublishedResult[],valid:()=>boolean,scope:Scope,lines?:Line[])=>Promise<void>,previous?:HTMLElement,performanceFirst=false){
 dialog(t('커뮤니티 랭킹','Community rankings'),`<div id="packRankWrap"><div class="packControls"><label>${t('대분류','Pack')} <select id="rankRoot">${packOptions(hub.packs,hub.selection?.root.hash)}</select></label><label>${t('중분류','Section')} <select id="rankPart"></select></label><select id="rankSource" aria-label="${t('랭킹 범위','Ranking scope')}"><option value="world">${t('월드 랭킹','World')}</option><option value="local">${t('개인 순위','Personal')}</option></select></div><div id="communityRanks" class="padded"></div></div>`,'rankDialog')
 const head=$('.rankDialog .dialogHead h2')
 head.insertAdjacentHTML('beforebegin','<div class="rkBrand"><i class="mark"><b></b><b></b><b></b></i>Truth Benchmark</div>')
 head.insertAdjacentHTML('afterend','<button class="workspaceSwitch" id="rankSwitch">Truth Performance</button>')
 $('#packRankWrap').insertAdjacentHTML('afterend','<div id="communityPerformance" hidden></div>')
 const perf=$('#communityPerformance'),switcher=$('#rankSwitch')
 const brand=$('.rankDialog .rkBrand')
 let loaded=false
 // Only inspect saved metadata when the user asks to match their environment.
 const lastEnvironment=async()=>{
  const runs=await invoke<Run[]>('list_runs')
  return runs.find(r=>!r.archive&&!r.imported&&r.environment?.capture==='local'&&
   (r.environment.hardware?.gpu||r.environment.hardware?.os))?.environment
 }
 const lastPerformance=async()=>(await performanceHistory()).find(r=>
  (r.local||r.profile.capture==='local')&&(r.profile.hardware?.gpu||r.profile.hardware?.os))?.profile
 switcher.onclick=async()=>{
  const show=perf.hidden
  perf.hidden=!show
  $('#packRankWrap').hidden=show
  switcher.textContent=show?'Truth Benchmark':'Truth Performance'
  brand.lastChild!.textContent=show?'Truth Performance':'Truth Benchmark'
  if(show&&!loaded){
   loaded=true
   try{await performanceRanks(perf,ko,()=>invoke('community_read',{resource:'performance'}),lastPerformance)}
   catch{loaded=false;perf.textContent=t('성능 기록을 불러오지 못했습니다.','Unable to load performance records.')}
  }
 }
 if(performanceFirst)switcher.click()
 if(previous){$('#packRankWrap').replaceWith(previous);return}
 const root=$<HTMLSelectElement>('#rankRoot'),part=$<HTMLSelectElement>('#rankPart'),source=$<HTMLSelectElement>('#rankSource')
 let current:Scope|undefined
 let snapshot:unknown
 const personalSelection={search:'',ids:new Set<string>()}
 let focusLeader=false
 function reset(){
  const host=document.createElement('div')
  host.id='communityRanks'
  $('#communityRanks').replaceWith(host)
  return host
 }
 function draw(scope:Scope){
  current=scope
  const host=reset(),valid=()=>host.isConnected&&modal().open
  const {section,indexes}=scope
  const hash=scope.root.hash,challenge=hash===CHALLENGE
  const index=section?sectionIndex(hash,indexes[0]):-1
  const leaders=challenge?[t('전체 1등','Overall #1'),t('툴 호출 1등','Tool calls #1'),t('상황 추론 1등','Situations #1'),
   t('지시 이행 1등','Instructions #1'),t('코딩 1등','Coding #1')]:null
  const onLeader=(next:number)=>{
   part.selectedIndex=next+1
   focusLeader=true
   part.dispatchEvent(new Event('change'))
  }
  const restoreFocus=focusLeader
  focusLeader=false
  const focus=()=>{if(restoreFocus&&valid())host.querySelector<HTMLButtonElement>('[data-leader][aria-pressed=true]')?.focus({preventScroll:true})}
  if(source.value==='local'){
   void personalRanks(host,scope,hub.packs,lines=>void openBoard([],valid,scope,lines).catch(toast),challenge?personalSelection:undefined)
    .then(()=>{
     if(!leaders||!valid())return
     host.querySelector('.packControls')!.insertAdjacentHTML('afterend','<div class="rkViews personalLeaders">'+leaderTabs(leaders,index,t)+'</div>')
     bindLeaders(host,onLeader)
     focus()
    }).catch(e=>host.textContent=String(e))
   return
  }
  if(!packLength(hash))return
  void rankings(host,async(resource:string)=>{
   if(resource!=='rankings')return invoke('community_read',{resource})
   if(!challenge)return scopeRecords(await invoke('community_read',{resource}),hash,index)
   snapshot??=await invoke('community_read',{resource})
   return scopeRecords(snapshot,hash,index)
  },{t,scope:hash,section:section?{index}:undefined,leaders,onLeader,lastEnvironment,
   openBoard:(entries:PublishedResult[],ready:()=>boolean)=>openBoard(entries,()=>valid()&&ready(),scope)}).then(focus)
 }
 function change(key?:string){
  current=undefined;snapshot=undefined;reset()
  source.value=packLength(root.value)?'world':'local'
  source.disabled=!packLength(root.value)
  void sections(root,part,key??(root.value===CHALLENGE?'code':''),draw)
 }
 source.onchange=()=>{if(current)draw(current)}
 root.onchange=()=>change()
 change(hub.selection?.section)
}
const field=(k:string,name:string,v:any='')=>'<label>'+esc(name)+'<input id="cs-'+k+'" maxlength="160" value="'+esc(v)+'"></label>'
const blockSelect=(id:string)=>'<label>'+t('주 가중치','Main weights')+'<select id="cs-'+id+'"><option value="">—</option><option value="MoE">MoE experts</option><option value="Dense">Dense FFN</option></select></label>'
// Never derive a public name from a private label, local path or today's server.
function savedModel(r:Run){
 const raw=r.model.trim()
 if(!clean(raw)||/github_pat_|[\x00-\x1f]|[\\@]|\.\./i.test(raw)||raw.startsWith('/')||raw.split('/').length>2)return ''
 const id=raw.split('/').at(-1)!.replace(/\.(gguf|basalt|safetensors|bin)$/i,'').trim()
 if(raw.includes('/')&&!/^[\p{L}\p{N}][\p{L}\p{N}._-]*\//u.test(raw))return ''
 return /^[\p{L}\p{N}][\p{L}\p{N} ·.+_()-]*(?::[\w.-]+)?$/u.test(id)&&!/^unnamed model$/i.test(id)?id:''
}
async function savedReport(r:Run,login:string,include:boolean,live:()=>boolean,publicName:string){
 const existing=submitted(r.id)
 if(!packLength(r.pack)||r.imported||r.archive||!r.settings||r.mode.kind==='archive'||submitting(r.id)||
    (r.settings.start??0)!==0||(r.settings.end??packLength(r.pack)-1)!==packLength(r.pack)-1)
  throw Error(t('전체 실행 기록만 등록할 수 있습니다.','A complete run is required.'))
 if(existing&&(!include||existing.closed||existing.login&&existing.login!==login))throw Error(t('이미 등록된 기록입니다.','Already submitted.'))
 const attempts=await invoke<Attempt[]>('load_attempts',{id:r.id})
 if(attempts.length!==packLength(r.pack)*r.mode.count||attempts.some(a=>!['pass','fail','limit'].includes(a.status)))throw Error(t('완주한 기록만 등록할 수 있습니다.','Finish this run first.'))
 const rows:Record<string,any>[]=[],texts:string[]=[]
 for(const a of attempts.sort((a,b)=>a.idx-b.idx||a.rep-b.rep)){
  if(!live())throw Error('Cancelled')
  const d=await invoke<Detail>('load_detail',{id:r.id,idx:a.idx,rep:a.rep})
  rows.push(await sample(a,d,false,r.pack))
  if(include)texts.push(d.text)
 }
 const {records}=await invoke<{records:any[]}>('community_read',{resource:'rankings'})
 const own=records.filter(v=>v.user===login&&v.header.pack===r.pack)
 // Identical answers on two devices are distinct runs when the recorded
 // timings differ. Reattach answers only to the exact original measurement.
 const fingerprint=include&&!existing&&own.some(v=>v.header.legacy)?await digest(stable(rows.map(measurementRow))):null
 const prior=include&&own.find(v=>existing?v.issue===existing.issue:v.header.legacy&&fingerprint&&v.fingerprint===fingerprint)
 if(existing&&!prior)throw Error(t('기존 등록을 확인할 수 없습니다.','Could not verify the original submission.'))
 let report:ReturnType<typeof legacyReport>
 if(prior){
  if(!include||!prior.header.legacy||prior.sharedAnswers)throw Error(t('이미 등록된 기록입니다.','Already submitted.'))
  const g=await invoke<any>('community_read',{resource:prior.gist+'/'+prior.rev})
  report=await unpack(g.files,prior.sha)
  const check=await validate(report)
  const baseRows:Record<string,unknown>[]=report.rows
  if(check.fingerprint!==prior.fingerprint||check.output!==prior.output||check.sharedAnswers||stable(report.header)!==stable(prior.header)||
    rows.some((x,i)=>['idx','rep','status','tokens','elapsed_ms','answerHash'].some(k=>x[k]!==baseRows[i]?.[k])))throw Error(t('기존 기록과 일치하지 않습니다.','Original result mismatch.'))
 }else{
  const app=r.app?.trim().replace(/^v/,'')
  const name=publicName
  if(!name||!app||!/^\d+\.\d+\.\d+$/.test(app))throw Error(t('저장된 모델 ID 또는 앱 버전을 확인할 수 없어 공개하지 않았습니다.','Saved model ID or app version unavailable. Nothing was published.'))
  const quant=savedModel(r).match(/(?:^|[ ·._-])((?:NV|MX)?FP[48]|BF16|FP16|INT[48]|I?Q[1-8](?:_(?:K(?:_[SML])?|[01]|XXS|XS|S|M|L|NL))?)(?=$|[ ·.-])/i)?.[1]?.toUpperCase()
  if(r.settings.execution==='independent'&&!r.settings.lanes)throw Error(t('독립 실행 수가 남아 있지 않습니다.','Independent lane count unavailable.'))
  const snapshot=r.environment
  const profile=snapshot?rankingProfile(visibleProfile({...snapshot,name,quant:snapshot.quant||quant}),privateSystem()):{name,quant}
  report=legacyReport(r,app,profile,rows)
 }
 const stats=await validate(report)
 if(!prior){
  const matched=own.filter(x=>x.fingerprint===stats.fingerprint)
  if(matched.length===1&&live()){
   const {issue,gist,sha}=matched[0]
   const ref=await gh('run_status',{login,issue,gist,sha})
   if(live())localStorage.setItem(receipt+r.id,JSON.stringify({...ref,login,name:matched[0].header.profile.name}))
  }
  if(matched.length)throw Error(t('이미 등록된 기록입니다.','Already submitted.'))
 }
 const attachment=include?await legacyAnswers(report.rows,texts,r.pack):null
 return {user:login,report,header:report.header,model:(report.header.profile as PublicProfile).name,stats,prior,attachment,gist:''}
}
type SavedReport=Awaited<ReturnType<typeof savedReport>>
async function publishSaved(r:Run,j:SavedReport){
 const {capture}=j.header.profile as {capture?:string}
 if(!j.prior&&privateSystem()&&capture&&capture!=='private')throw Error(t('공개 설정이 변경됐습니다. 다시 열어 주세요.','Sharing preferences changed. Reopen this record.'))
 if(submitting(r.id)||(!j.prior&&submitted(r.id)))throw Error(t('등록 상태가 변경됐습니다.','Submission changed.'))
 active.add(r.id)
 try{
  if(await gh('account')!==j.user)throw Error(t('GitHub 계정이 변경됐습니다.','GitHub account changed.'))
  await update(true)
  const extra=j.attachment?.data??''
  if(j.prior){
   const {issue,gist,sha,rev}=j.prior
   await gh('append_answers',{issue,gist,sha,rev,extra})
   localStorage.setItem(receipt+r.id,JSON.stringify({...submitted(r.id),issue,name:j.model,answers:j.attachment?.count,gist,sha,login:j.user}))
   return issue
  }
  requireModelName(j.model)
  const {data,sha,size}=await compress(j.report)
  if(!j.gist){
   const g=await gh('begin',{data:JSON.stringify(j.header)})
   if(g.user!==j.user)throw Error('GitHub account changed')
   j.gist=g.gist
  }
  const issue=await gh('finish',{gist:j.gist,data,sha,extra})
  localStorage.setItem(receipt+r.id,JSON.stringify({issue,size,name:j.model,gist:j.gist,sha,login:j.user,sentAt:Date.now()}))
  return issue
 }finally{active.delete(r.id);await update(prefs().enabled)}
}
export async function connectedAccount():Promise<string>{
 try{return (await gh('account'))||''}catch{return ''}
}
export function confirmWorldRun(r:Run,next?:()=>void,shareAnswers?:boolean,draftName?:string){
 const receiptAtOpen=submitted(r.id)
 const include=shareAnswers??(!receiptAtOpen&&prefs().answers)
 const manage=receiptAtOpen&&!include
 const action=manage?(receiptAtOpen.closed?t('월드 랭킹에 다시 공개할까요?','Republish this result?'):t('월드 랭킹에서 내릴까요?','Withdraw from world rankings?')):
  receiptAtOpen&&include?t('최종 답변도 공개할까요?','Publish final answers too?'):t('월드 랭킹에 등록할까요?','Publish to world rankings?')
 dialog(action,'<section class="padded stack worldJoin cm" id="worldRun"><strong id="runIdentity"></strong><small id="runAccount"></small><p id="runNotice"></p><div id="worldStatus" role="status"></div><div class="row end"><button id="worldClose">'+t('취소','Cancel')+'</button><button class="primary" disabled id="worldConfirm">'+t('확인','Confirm')+'</button></div></section>','small')
 const root=$('#worldRun'),d=modal(),status=$('#worldStatus'),identity=$('#runIdentity'),notice=$('#runNotice')
 const yes=$<HTMLButtonElement>('#worldConfirm'),no=$<HTMLButtonElement>('#worldClose'),close=$<HTMLButtonElement>('#closeModal')
 const live=()=>root.isConnected&&d.open
 const done=()=>{if(live()){d.close();next?.()}}
 no.onclick=close.onclick=done
 d.oncancel=e=>{e.preventDefault();if(!close.disabled)done()}
 const initialName=r.publicName||savedModel(r)
 let nameInput:HTMLInputElement|undefined
 if(!receiptAtOpen){
  notice.insertAdjacentHTML('beforebegin',rankingNameField(draftName??initialName))
  nameInput=root.querySelector<HTMLInputElement>('.publicName')!
  nameInput.placeholder=initialName||t('공개할 모델 이름 입력','Enter a public model name')
  const label=document.createElement('label'),toggle=document.createElement('input')
  label.className='check'
  toggle.type='checkbox'
  toggle.checked=include
  toggle.onchange=()=>confirmWorldRun(r,next,toggle.checked,nameInput?.value)
  label.append(toggle,t('최종 답변 공개 · 추론 및 GPQA 답변 제외','Publish final answers · excludes reasoning and GPQA'))
  notice.before(label)
 }
 no.focus()
 identity.textContent=packName(r.pack)+' · '+(receiptAtOpen?.name||r.label)
 const withdraw=manage&&!receiptAtOpen.closed
 notice.textContent=manage?(withdraw?t('이 기록만 순위에서 내립니다. 로컬 기록과 공개 Gist는 남습니다.','Withdraw only this submission. Local records and the public Gist remain.'):t('기존 공개 내용을 그대로 복원합니다.','Restore the original submission.')):
  include?t('최종 답변도 GitHub에 공개되며 변경 이력에 남습니다. 추론과 GPQA 답변은 제외합니다.','Final answers persist in GitHub history. Reasoning and GPQA answers are excluded.'):
  t('모델명, 실행 설정, 문항별 측정값과 답변 해시를 GitHub에 공개합니다. 답변과 추론 원문은 비공개입니다.','GitHub will show the model, settings, metrics and answer hashes. Answers and reasoning stay private.')
 let ref:RankingRef|null=null,prepared:SavedReport|undefined,login=''
 const fail=(e:unknown)=>{if(live())status.textContent=String(e).replace(/^Error: /,'')}
 async function prepare(connect=false){
  yes.disabled=true
  status.textContent=t('GitHub 연결 확인 중…','Checking GitHub…')
  try{
   login=connect?await signIn(yes,status):await connectedAccount()
   if(!live())return
   if(!login){
    yes.textContent=t('GitHub 연동하기','Connect GitHub')
    status.textContent=t('GitHub 연결이 필요합니다.','Connect GitHub to continue.')
    yes.disabled=false
    return
   }
   yes.disabled=true;yes.textContent=t('확인','Confirm')
   $('#runAccount').textContent='GitHub · @'+login+' · '+new Date(r.created).toLocaleString()
   status.textContent=t('기록 확인 중…','Checking result…')
   if(manage){
    ref=await projectLookup(login)(r)
    if(!ref||ref.issue!==receiptAtOpen.issue||!!ref.closed!==!!receiptAtOpen.closed||ref.closed&&!ref.canRestore)throw Error(t('등록 상태가 바뀌었거나 변경 권한이 없습니다.','Submission changed or unavailable.'))
    identity.textContent+=' · #'+ref.issue
   }else{
    if(!initialName&&nameInput){
     try{publicModelName(nameInput.value)}catch(e){fail(e);yes.disabled=false;return}
    }
    prepared=await savedReport(r,login,include,live,initialName||nameInput?.value.trim()||'')
    if(!live())return
    const {model,stats,attachment}=prepared
    identity.textContent=packName(r.pack)+' · '+(prepared.prior?model:r.label)+' · '+stats.correct+' / '+packLength(r.pack)
    if(prepared.prior&&nameInput)nameInput.parentElement!.hidden=true
    if(!prepared.prior){
     const profile=prepared.header.profile as Record<string,unknown>
     if(profile.hardware)notice.textContent+=' '+t('측정 때 기록한 시스템 정보도 공개합니다. CPU, RAM, GPU 메모리와 드라이버 정보가 포함될 수 있습니다.','The recorded system details may include CPU, RAM, GPU memory and driver information.')
     if(['kv','draft','context','slots','cuda'].some(k=>profile[k]!=null))notice.textContent+=' '+t('기록된 엔진 설정도 공개합니다.','Recorded engine settings will also be public.')
     const summary=document.createElement('small')
     summary.className='rankPreview'
     summary.textContent=t('공개할 주요 환경 · ','Environment summary · ')+environmentPreview(profile,t)
     notice.after(summary)
    }
    if(attachment){
     const detail=document.createElement('details'),summary=document.createElement('summary')
     summary.textContent=t('공개할 답변 확인','Review answers')+' ('+attachment.count+')'
     detail.append(summary)
     for(const [i,text] of attachment.entries as [number,string][])detail.append('\n#'+(i+1)+'\n'+text+'\n')
     notice.after(detail)
    }
   }
   status.textContent=''
   yes.disabled=false
  }catch(e){fail(e);yes.disabled=!!login;if(!login)yes.textContent=t('GitHub 연동하기','Connect GitHub')}
 }
 yes.onclick=async()=>{
  if(yes.disabled||!live())return
  if(!login){void prepare(true);return}
  if(!manage&&!prepared){void prepare();return}
  if(prepared&&!prepared.prior&&nameInput){
   try{
    const value=nameInput.value.trim()||initialName
    const name=value===initialName&&initialName?initialName:publicModelName(value)
    prepared.model=name
    Object.assign(prepared.header.profile,{name})
    nameInput.value=name
    nameInput.disabled=true
   }catch(e){fail(e);nameInput.focus();return}
  }
  const toggle=root.querySelector<HTMLInputElement>('input[type=checkbox]')
  if(toggle)toggle.disabled=true
  yes.disabled=no.disabled=close.disabled=true
  status.textContent=withdraw?t('내리는 중…','Withdrawing…'):t('등록 중…','Publishing…')
  try{
   if(manage&&ref)await changeVisibility(r,ref,ref.closed)
   else if(prepared)await publishSaved(r,prepared)
   else throw Error('Missing submission')
   toast(withdraw?t('내리기 완료 · 다음 집계에 반영됩니다.','Withdrawn. Rankings will refresh shortly.'):t('등록 완료 · 다음 집계에 반영됩니다.','Submitted. Rankings will refresh shortly.'))
   done()
  }catch(e){
   fail(e)
   if(toggle)toggle.disabled=!!prepared?.gist
   if(nameInput)nameInput.disabled=!!prepared?.gist
   yes.disabled=no.disabled=close.disabled=false
  }
 }
 void prepare()
}

// Remove environment fields before the session header is pinned on GitHub.
function rankingProfile(p:Record<string,any>,hide:boolean){
 if(!hide)return p
 const out:any=modelProfile(p)
 if(p.params!=null)out.params=p.params
 out.capture='private'
 out.engine='—'
 return out
}
function visibleProfile(p:Record<string,any>){
 const out:any=modelProfile(p)
 for(const key of ['engine','version','commit','cuda','kv','draft','context','binary','hardware','capture','slots','effortDefault','thinkingDefault'])if(p[key]!=null)out[key]=p[key]
 return out
}
const noOffers='truth:world:no-offers'
const shown=new Set<string>()
const ready=(r:Run)=>packLength(r.pack)>0&&!r.archive&&!r.imported&&!!r.settings&&r.mode.kind!=='archive'&&
 (r.settings.start??0)===0&&(r.settings.end??(packLength(r.pack)-1))===packLength(r.pack)-1&&!read(receipt+r.id)&&!read(job+r.id)
function complete(line:Line){
 return line.items.length===packLength(line.run.pack)&&line.items.every(row=>row.length===line.run.mode.count&&
   Array.from(row).every(a=>a&&['pass','fail','limit'].includes(a.status)))
}
const promptAllowed=()=>!prefs().enabled&&!localStorage.getItem(noOffers)
const cliNote=()=>t('GitHub CLI가 없으면 로그인할 때 자동으로 준비합니다.','If needed, GitHub CLI is prepared during sign-in.')
export async function signIn(button:HTMLButtonElement,out:HTMLElement){
 button.disabled=true
 out.textContent=t('GitHub 연결 확인 중…','Checking GitHub…')
 let stop:undefined|(()=>void)
 try{
  stop=await listen<string>('community-login-code',({payload})=>{
   if(!/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(payload))return
   out.textContent=t('github.com/login/device 에 입력할 코드 ','Enter at github.com/login/device ')+payload
  })
  const user=await invoke<string>('community_login')
  if(!user)throw Error(t('로그인을 확인하세요.','Check login.'))
  out.textContent=''
  button.textContent='GitHub · @'+user
  return user
 }finally{stop?.();button.disabled=false}
}
async function savePreferences(p:Preferences){
 const before=prefs()
 if(p.enabled&&!p.user)throw Error(t('먼저 GitHub에 로그인하세요.','Sign in to GitHub first.'))
 epoch++
 await update(p.enabled)
 epoch++ // Invalidate jobs that started while the native setting was changing.
 localStorage.setItem(pref,JSON.stringify(p))
 for(const k of keys(job)){
  if(!p.enabled||(p.privateSystem&&!before.privateSystem)||before.user!==p.user||before.answers&&!p.answers||(!p.challenge&&read(k)?.header?.pack!==PACK))localStorage.removeItem(k)
 }
}
export function offerAfterRun(lines:Line[]){
 if(!promptAllowed()||modal().open)return
 const runs=lines.filter(l=>ready(l.run)&&complete(l)&&!shown.has(l.run.id)).map(l=>l.run)
 if(runs.length)offer(runs)
}
let askedAtRanking=false
export async function offerOnRanking(open:()=>void){
 if(askedAtRanking||!promptAllowed()){open();return}
 askedAtRanking=true
 try{
  const [runs,counts]=await Promise.all([invoke<Run[]>('list_runs'),invoke<Record<string,{byQuestion:number[],detached?:boolean}>>('project_counts')])
  if(modal().open)return
  const available=runs.filter(r=>{
   const c=counts[r.id]
   return ready(r)&&c&&!c.detached&&c.byQuestion.length===packLength(r.pack)&&c.byQuestion.every(n=>n===r.mode.count)
  }).sort((a,b)=>b.created-a.created)
  if(available.length&&available.every(r=>shown.has(r.id))){open();return}
  offer(available,open)
 }catch{open()}
}
function offer(runs:Run[],next?:()=>void){
 const has=!!runs.length
 const title=has?t('월드 랭킹에 등록할까요?','Submit to the world rankings?'):t('월드 랭킹에 참여할까요?','Join the world rankings?')
 dialog(title,`<section class="padded stack worldInvite">
 <div class="worldBanner">${icon('Globe2',25)} TRUTH <b>WORLD RANKINGS</b></div>
 ${has?`<select id="worldPick" aria-label="${t('등록할 기록','Run to submit')}">${runs.map((r,i)=>'<option value="'+i+'">'+packName(r.pack)+' · '+esc(r.label)+' · '+esc(new Date(r.created).toLocaleString())+'</option>').join('')}</select>`:''}
 <p>${has?t('완료한 기록 하나를 선택하세요. GitHub 연결 후 공개할 내용을 확인할 수 있어요.','Choose one finished run. Connect GitHub to review it before publishing.'):t('GitHub를 연결하면 다음 전체 실행부터 결과를 자동 등록할 수 있어요.','Connect GitHub to submit future full runs automatically.')}</p>
 <label class="check"><input type="checkbox" id="worldMute">${t('다시 묻지 않기','Don’t ask again')}</label>
 <div class="flow"><button id="worldLater">${next?t('랭킹만 보기','Just view rankings'):t('나중에','Not now')}</button>
 <button class="primary" id="worldGo">${t('확인','Continue')}</button></div></section>`,'small')
 const root=$('.worldInvite')
 const mute=()=>{if($<HTMLInputElement>('#worldMute').checked)localStorage.setItem(noOffers,'1')}
 const leave=()=>{if(!root.isConnected)return;mute();modal().close();next?.()}
 $('#worldLater').onclick=leave
 $('#closeModal').onclick=leave
 modal().oncancel=e=>{e.preventDefault();leave()}
 $('#worldGo').onclick=()=>{
  mute()
  const selected=has?runs[Number($<HTMLSelectElement>('#worldPick').value)]:undefined
  joinWorld(selected,next)
 }
 runs.forEach(r=>shown.add(r.id))
}
export function joinWorld(run?:Run,next?:()=>void){
 if(run)return confirmWorldRun(run,next)
 dialog(t('월드 랭킹 등록','World rankings'),`<section class="padded stack worldJoin cm">
 <div class="worldBanner">${icon('Globe2',25)} TRUTH <b>WORLD RANKINGS</b></div>
 <button id="worldAuth" class="primary">${t('GitHub 연동하기','Connect GitHub')}</button>
 <small>${cliNote()}</small><strong id="worldStatus" role="status"></strong>
 <div id="worldReady" class="stack" hidden>
 <label class="check"><input type="checkbox" id="worldAuto" checked>${t('다음 Truth 200 전체 벤치부터 자동 등록','Automatically submit full Truth 200 runs')}</label>
 <label class="check"><input type="checkbox" id="worldAnswers" ${prefs().answers?'checked':''}>${t('최종 답변과 재생 시점 공개 · 추론 및 GPQA 답변 제외','Publish final answers and replay points · excludes reasoning and GPQA')}</label>
 <small>${scopeNote()}</small>
 <button id="worldLink">${t('월드 랭킹 연동 켜기','Enable world rankings')}</button>
 </div><button id="worldClose">${next?t('랭킹 보기','View rankings'):t('닫기','Close')}</button></section>`,'small')
 const root=$('.worldJoin'),auth=$<HTMLButtonElement>('#worldAuth'),out=$('#worldStatus')
 const done=()=>{modal().close();next?.()}
 $('#worldClose').onclick=done
 $('#closeModal').onclick=done
 modal().oncancel=e=>{e.preventDefault();done()}
 let user=''
 async function apply(){
  if(!root.isConnected||!user||!$<HTMLInputElement>('#worldAuto').checked)return
  const p=prefs()
  await savePreferences({...p,enabled:true,user,automatic:true,answers:$<HTMLInputElement>('#worldAnswers').checked})
  toast(t('다음 Truth 200 전체 벤치부터 자동 등록합니다.','Automatic submission is on for new full runs.'))
 }
 $('#worldAuto').onchange=()=>{$<HTMLButtonElement>('#worldLink').disabled=!$<HTMLInputElement>('#worldAuto').checked}
 $('#worldLink').onclick=async()=>{try{await apply();done()}catch(e){out.textContent=String(e)}}
 auth.onclick=async()=>{
  try{
   user=await signIn(auth,out)
   if(!root.isConnected||!modal().open)return
   auth.disabled=true;auth.classList.remove('primary')
   $('#worldReady').hidden=false
  }catch(e){out.textContent=String(e)}
 }
}
function scopeNote(){
 return t('Truth 200과 별도로 동의한 Challenge 150 전체 실행은 시작할 때 GitHub 계정, 모델명·용량·해시, 공개 범위에 따른 환경과 실행 설정을 공개하고 완료 시 문항별 측정값과 답변 해시를 등록합니다. 원격 장비 등 확인하지 못한 정보는 생략합니다.',
 'Full Truth 200 runs and opted-in Challenge 150 runs publish your GitHub account, model name, size, hashes, settings and any shared system information at start, then metrics and answer hashes at completion. Unavailable details are omitted.')
}

export function communitySettings(records:Run[]){
 const p=prefs()
 const models=[...new Set(records.map(r=>r.model))]
 const fields={name:t('공개 모델명','Public model name'),quant:t('주 양자화 형식','Main weight format'),bpw:'bpw',params:t('파라미터 수 · 개','Parameter count'),engine:t('엔진','Engine'),version:t('엔진 버전','Engine version'),commit:'Commit',cuda:'CUDA',kv:'KV',draft:'MTP / DFlash',context:'Context'}
 const receiptRows=keys(receipt).map(k=>read(k)).map(x=>'#'+Number(x.issue)+' · '+esc(x.name)+(x.size?' · '+Math.ceil(x.size/1024)+' KiB':''))
 dialog(t('설정','Settings'),'<section class="stack padded cm"><div class="flow"><strong>'+t('월드 랭킹','World rankings')+'</strong><button id="cs-auth">GitHub · '+esc(p.user||t('로그인','Sign in'))+'</button></div>'+
 '<small>'+cliNote()+'</small><div id="cs-login" role="status"></div>'+
 '<label class="check"><input id="cs-private-system" type="checkbox" '+(p.privateSystem?'checked':'')+'>'+t('랭킹 등록 시 시스템 정보 비공개','Hide system information in ranking submissions')+'</label>'+
 '<small>'+t('기본은 공개입니다. 체크하면 새 등록에서 GPU·CPU·RAM·OS·드라이버·엔진·KV·초안 설정을 제외합니다. 모델, 추론 설정과 결과는 공개됩니다. 기존 공개 기록은 유지되며 대기 중인 자동 등록은 취소됩니다.','Shared by default. Check to omit hardware, OS, drivers, engine, KV and draft settings from new submissions. Model, reasoning settings and results stay public. Pending automatic submissions are cancelled. Existing public records stay unchanged.')+'</small>'+
 '<label class="check"><input id="cs-enabled" type="checkbox" '+(p.enabled?'checked':'')+'>'+t('월드 랭킹 연동 · 결과 자동 등록','World rankings · auto-submit results')+'</label>'+
 '<div id="cs-sharing" class="stack"><small>'+scopeNote()+'</small>'+
 '<label class="check"><input type="checkbox" id="cs-challenge" '+(p.challenge?'checked':'')+'>'+t('Truth Challenge 150 전체 실행도 자동 등록','Also submit full Truth Challenge 150 runs')+'</label>'+
 '<label class="check"><input type="checkbox" id="cs-answer" '+(p.answers?'checked':'')+'>'+t('최종 답변과 재생 시점도 공개 · 추론 및 GPQA 답변 제외','Also publish answers and replay points · excludes reasoning and GPQA answers')+'</label>'+
 '<details><summary>'+t('자동 감지 및 공개 정보 설정','Detection and public profile overrides')+'</summary><div class="stack">'+
 '<label class="check"><input id="cs-auto" type="checkbox" '+((p.automatic??!p.enabled)?'checked':'')+'>'+t('공개 프로필이 없는 모델도 자동 감지 · 끄면 아래 프로필만 등록','Auto-detect unlisted models · turn off for listed profiles only')+'</label>'+
 '<small>'+t('자동 감지 시 서버의 모델 ID에서 공개 이름을 가져옵니다. 수동 프로필이 있으면 그 정보만 사용합니다.','Detection uses the server model ID for the public name. A matching manual profile overrides detection.')+'</small>'+
 '<select id="cs-profile"><option value="-1">'+t('새 공개 프로필','New public profile')+'</option>'+p.profiles.map((x,i)=>'<option value="'+i+'">'+esc(x.public.name+' · '+x.public.engine)+'</option>').join('')+'</select>'+
 '<div class="pair">'+field('url',t('서버 주소 · 로컬 매칭용','Base URL · private match'))+field('model',t('모델 ID · 로컬 매칭용','Model ID · private match'))+'</div><datalist id="cs-models">'+models.map(m=>'<option value="'+esc(m)+'"></option>').join('')+'</datalist>'+
 '<div class="pair cmGrid">'+Object.entries(fields).map(([k,n])=>field(k,n)).join('')+blockSelect('block')+'</div>'+
 '<div class="stack">'+['file','binary','hardware'].map((k,i)=>'<div class="flow"><button id="cs-'+k+'">'+[t('모델 파일 · 분할 선택','Model files / shards'),t('엔진 파일','Engine binary'),t('이 PC 사양 선택','Select local hardware')][i]+'</button><span id="cs-'+k+'-out"></span></div>').join('')+'</div>'+
 '<div class="flow"><button id="cs-clear">'+t('선택 정보 초기화','Clear attachments')+'</button><button id="cs-profile-save">'+t('프로필 등록·갱신','Add / update profile')+'</button></div><pre id="cs-preview"></pre></div></details></div>'+
 '<label class="check"><input type="checkbox" id="cs-mute" '+(localStorage.getItem(noOffers)?'checked':'')+'>'+t('랭킹 등록 제안 숨기기','Hide submission invitations')+'</label>'+
 '<div id="cs-msg" role="status"></div><div class="flow"><button id="cs-retry">'+t('재전송','Retry')+'</button><button class="primary" id="cs-save">'+t('설정 저장','Save settings')+'</button></div>'+
 '<details id="savedSharing"><summary>'+t('기존 기록 공개 · 답변 추가','Saved runs and answer sharing')+'</summary><section class="stack">'+
 '<select id="savedChoice" aria-label="'+t('실행 기록','Run')+'"></select>'+
 '<label class="check"><input type="checkbox" id="savedAnswers" '+(p.answers?'checked':'')+'>'+t('최종 답변도 공개 · 과학 추론 제외','Include final answers · excludes GPQA')+'</label>'+
 '<button id="savedPublish" disabled>'+t('공개하기','Publish')+'</button></section></details>'+
 '<details><summary>'+t('등록 기록','Submissions')+'</summary>'+[...receiptRows,...keys(job).map(k=>{const j=read(k);return esc(j.header.profile.name+' · '+(j.msg||(j.finished?'Queued':'In progress')))})].join('<br>')+'</details></section>')
 const input=(k:string)=>$<HTMLInputElement>('#cs-'+k),msg=(s:unknown)=>input('msg').textContent=String(s)
 const choice=$<HTMLSelectElement>('#savedChoice'),answers=$<HTMLInputElement>('#savedAnswers'),post=$<HTMLButtonElement>('#savedPublish')
 const saved=records.filter(r=>!!packLength(r.pack)&&!r.archive&&!r.imported&&r.settings)
 choice.add(new Option(t('실행 기록 선택','Choose a run'),''))
 for(const [i,r] of saved.entries())choice.add(new Option(packName(r.pack)+' · '+r.label+' · '+new Date(r.created).toLocaleString(),String(i)))
 choice.onchange=()=>{
  const r=choice.value?saved[Number(choice.value)]:undefined
  answers.checked=!!r&&!submitted(r.id)&&input('answer').checked
  post.disabled=!r
 }
 post.onclick=()=>{if(choice.value)confirmWorldRun(saved[Number(choice.value)],undefined,answers.checked)}
 const enabled=input('enabled')
 enabled.onchange=()=>{input('sharing').hidden=!enabled.checked}
 enabled.onchange(new Event('change'))
 input('model').setAttribute('list','cs-models')
 const attachments:any={}
 const refresh=()=>{
 for(const k of ['file','binary','hardware']){
 const x=attachments[k]
 input(k+'-out').textContent=x?k==='hardware'?x.gpu:((x.bytes/1e9).toFixed(2)+' GB · '+x.sha.slice(0,12)):'—'
 }
 input('preview').textContent=p.profiles.map(x=>{
  const v=rankingProfile(visibleProfile(x.public),input('private-system').checked)
  return [v.name,v.quant,v.hardware?.gpu,v.engine==='—'?'':v.engine,v.kv,v.draft].filter(Boolean).join(' · ')
 }).join('\n')
 }
 input('private-system').onchange=refresh
 refresh()
 input('profile').onchange=()=>{
 const x=p.profiles[+input('profile').value]
 input('model').value=x?.model||'';input('url').value='';input('url').placeholder=x?t('기존 주소 유지','Keep existing URL'):'http://127.0.0.1:8080/v1'
 for(const k of [...Object.keys(fields),'block'])input(k).value=x?.public[k]??''
 for(const k of ['file','binary','hardware'])attachments[k]=x?.public[k]
 refresh()
 }
 input('clear').onclick=()=>{for(const k of Object.keys(attachments))delete attachments[k];refresh()}
 const connect=async()=>{p.user=await signIn($<HTMLButtonElement>('#cs-auth'),input('login'))}
 input('auth').onclick=async()=>{try{await connect();msg('')}catch(e){input('login').textContent=String(e)}}
 for(const k of ['file','binary','hardware'])input(k).onclick=async()=>{
 try{
 input(k).disabled=true;msg(k==='hardware'?'…':'SHA-256 …')
 const x=await invoke<any>(k==='hardware'?'community_hardware':'community_file',{engine:k==='binary'})
 if(x&&k==='hardware'){
 const g=x.gpu
 if(!Array.isArray(g)||!g.length)throw Error('No GPU')
 const pick=document.createElement('select')
 pick.innerHTML='<option value="">'+t('실행 GPU 선택','Choose inference GPU')+'</option>'+g.map((v:string,i:number)=>'<option value="'+i+'">'+esc(v)+'</option>').join('')
 pick.onchange=()=>{if(pick.value){attachments.hardware={...x,gpu:g[+pick.value]};refresh();msg('')}}
 input('msg').replaceChildren(pick)
 }else{if(x)attachments[k]=x;refresh();msg('')}
 }catch(e){msg(e)}finally{input(k).disabled=false}
 }
 input('profile-save').onclick=async()=>{
 try{
 const idx=+input('profile').value,model=input('model').value.trim(),url=input('url').value.trim()
 const data:any={...attachments,block:input('block').value}
 for(const k of Object.keys(fields)){
 const v=input(k).value.trim()
 if(!clean(v))throw Error('Public fields must not contain secrets or paths')
 if(v)data[k]=(k==='params'||k==='bpw')?Number(v.replaceAll(',','')):v
 }
 if(!model||!data.name||!data.engine||(!url&&idx<0))throw Error('Base URL · Model ID · Public name · Engine')
 if(data.params!==undefined&&(!Number.isSafeInteger(data.params)||data.params<=0))throw Error('Parameter count')
 if(data.bpw!=null&&(!Number.isFinite(data.bpw)||data.bpw<=0))throw Error('Invalid bpw')
 if(!data.bpw&&data.params&&data.file)data.bpw=Number((data.file.bytes*8/data.params).toFixed(5))
 visibleProfile(data)
 const server=url?await serverKey(baseURL(url)):p.profiles[idx].server
 if(p.profiles.some((x,i)=>i!==idx&&x.model===model&&x.server===server))throw Error('Duplicate profile')
 p.profiles[idx<0?p.profiles.length:idx]={server,model,public:data}
 const select=$<HTMLSelectElement>('#cs-profile')
 if(idx<0)select.add(new Option(data.name,String(p.profiles.length-1)))
 select.value=String(idx<0?p.profiles.length-1:idx);select.selectedOptions[0].textContent=data.name
 refresh();msg(t('공개 정보를 확인하고 설정을 저장하세요.','Review and save settings.'))
 }catch(e){msg(e)}
 }
 input('save').onclick=async()=>{
 try{
 p.privateSystem=input('private-system').checked
 p.enabled=enabled.checked;p.challenge=p.enabled&&input('challenge').checked;p.answers=input('answer').checked;p.automatic=input('auto').checked
 if(p.enabled&&!p.user)await connect()
 if(!enabled.isConnected||!modal().open)return
 if(p.enabled&&!p.automatic&&!p.profiles.length)throw Error(t('자동 감지를 켜거나 공개 프로필을 등록하세요.','Enable detection or add a public profile.'))
 await savePreferences(p)
 if(input('mute').checked)localStorage.setItem(noOffers,'1')
 else localStorage.removeItem(noOffers)
 modal().close()
 }catch(e){msg(e)}
 }
 input('retry').onclick=async()=>{await retry();communitySettings(records)}
}

// Reconcile missing pre-1.5.2 receipts locally. Never match on a model label.
export type RankingRef={issue:number,gist:string,rev:string,sha:string,closed:boolean,canRestore:boolean,login:string}
export const submitted=(id:string)=>read(receipt+id)
export const submitting=(id:string)=>!!read(job+id)||active.has(id)
export function projectLookup(login:string){
 let index:Promise<any[]>|undefined
 return async(r:Run):Promise<RankingRef|null>=>{
  if(!packLength(r.pack)||r.archive||r.imported||submitting(r.id))return null
  const prior=submitted(r.id)
  if(prior?.login&&prior.login!==login)throw Error(t('등록한 GitHub 계정으로 연결하세요.','Connect the original GitHub account.'))
  let candidate=prior
  if(!prior?.gist||!prior.sha){
   index??=invoke<{records:any[]}>('community_read',{resource:'rankings'}).then(x=>x.records)
   const possible=(await index).filter(x=>x.user===login&&x.header.pack===r.pack&&(!prior||prior.issue===x.issue))
   const mismatch=t('등록 계정이나 공개 목록을 확인하세요.','Verify the submission account and public listing.')
   if(!possible.length){if(prior)throw Error(mismatch);return null}
   const attempts=await invoke<Attempt[]>('load_attempts',{id:r.id})
   const history=[]
   for(const a of attempts.sort((a,b)=>a.idx-b.idx||a.rep-b.rep)){
    const detail=await invoke<Detail>('load_detail',{id:r.id,idx:a.idx,rep:a.rep})
    const x=await sample(a,detail,false,r.pack) as Record<string,unknown>
    history.push(measurementRow(x))
   }
   const fingerprint=await digest(stable(history))
   const matched=possible.filter(x=>x.fingerprint===fingerprint)
   if(matched.length!==1){if(prior||matched.length)throw Error(mismatch);return null}
   candidate=matched[0]
  }
  const {issue,gist,sha}=candidate
  const ref=await gh('run_status',{login,issue,gist,sha})
  if(!prior?.gist||!!prior.closed!==ref.closed){
   localStorage.setItem(receipt+r.id,JSON.stringify({...prior,...ref,login,name:prior?.name??candidate.header?.profile?.name??r.label}))
  }
  return {...ref,login}
 }
}
export async function changeVisibility(r:Run,ref:RankingRef,restore=false){
 const prior=submitted(r.id)
 if(submitting(r.id)||prior&&prior.issue!==ref.issue)throw Error(t('등록 상태가 변경됐습니다.','Submission changed.'))
 const result=await gh(restore?'restore_run':'withdraw_run',ref)
 localStorage.setItem(receipt+r.id,JSON.stringify({...prior,...result,login:ref.login,sentAt:Date.now()}))
 return {...result,login:ref.login} as RankingRef
}
