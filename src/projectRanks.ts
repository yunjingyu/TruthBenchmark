import {invoke} from '@tauri-apps/api/core'
import type {Run} from './domain'
import {esc,icon,t} from './ui'
import {submitted,submitting} from './community'
import {packLength,scopeRecords} from './community/format.mjs'
import {benchmarkRuns,modelPlaces} from './community/rank.mjs'

type Place={pack:string,world:number,local:number,review:boolean,gist:string,sha:string}
export function worldPlaces(data:{records:any[]}){
 const places=new Map<number,Place>()
 for(const hash of new Set(data.records.map(r=>r.header.pack))){
  if(!packLength(hash))continue
  const {records}=scopeRecords(data,hash)
  const ok=records.filter((r:any)=>!r.flags.length)
  const results=modelPlaces(benchmarkRuns(ok),'accuracy','decode')
  for(const r of records){
   const {world=0,local=0}=results.get(r.issue)??{}
   places.set(r.issue,{pack:hash,world,local,review:!!r.flags.length,gist:r.gist,sha:r.sha})
  }
 }
 return places
}

export class ProjectRanks {
 private places=new Map<number,Place>()
 private signature=''
 private checkAt=0
 private loading=false
 private failed=false
 private ready=false
 async refresh(runs:Run[],paint:()=>void){
  if(this.loading)return
  const states=runs.map(r=>[r.id,submitted(r.id),submitting(r.id)] as const)
  const signature=JSON.stringify(states)
  const changed=signature!==this.signature
  this.signature=signature
  if(changed)paint()
  if(!states.some(([,ref])=>ref&&!ref.closed)||!navigator.onLine||(!changed&&Date.now()<this.checkAt))return
  this.loading=true
  try{
   this.places=worldPlaces(await invoke('community_read',{resource:'rankings'}))
   this.ready=true
   this.failed=false
  }catch{this.failed=true}
  finally{this.checkAt=Date.now()+60000;this.loading=false;paint()}
 }
 cell(run:Run,done:boolean,index:number,many:boolean){
  const receipt=submitted(run.id)
  const place=receipt&&this.places.get(receipt.issue)
  const canPost=!!(done&&run.settings&&!run.archive&&!run.imported&&packLength(run.pack)&&run.mode.kind!=='archive'&&
    (run.settings.start??0)===0&&(run.settings.end??packLength(run.pack)-1)===packLength(run.pack)-1)
  let state='wait',label=t('완주 후 등록','Finish to post'),hint=run.label
  if(!packLength(run.pack)||run.archive||run.imported||run.mode.kind==='archive')label=t('개인 전용','Local only')
  else if(receipt){
   hint+=' · #'+receipt.issue
   state='linked'
   if(receipt.closed)label=receipt.canRestore?t('다시 공개','Republish'):t('내림','Withdrawn')
   else if(!navigator.onLine||this.failed)label=t('순위 미확인','Unavailable')
   else if(!this.ready)label=t('순위 확인 중','Checking')
   else if(!place||place.pack!==run.pack||receipt.gist&&receipt.gist!==place.gist||receipt.sha&&receipt.sha!==place.sha)
    label=receipt.sentAt&&Date.now()-receipt.sentAt<900000?t('집계 중','Updating'):t('등록 확인','Check entry')
   else if(place.review)label=t('검토 중','In review')
   else if(place.local){
    state='ranked'
    label=place.world?t('월드 ','World ')+'#'+place.world:t('모델 내 ','In model ')+'#'+place.local
    hint+=' · '+t('전체 환경 · 문제집 정답률 · 모델 내 ','All environments · pack accuracy · within model ')+'#'+place.local
    if(place.world)hint+=' · '+t('월드 ','World ')+'#'+place.world
   }else label=t('순위 미확인','Unavailable')
  }else if(submitting(run.id))label=t('등록 대기','Pending')
  else if(canPost){state='post';label=t('랭킹 등록','Publish')}
  return `<button type="button" data-world="${index}" class="runRank ${state}" title="${esc(hint)}" aria-label="${esc(run.label+' · '+label)}" ${state==='wait'?'disabled':''}>${many?'<small>'+(index+1)+'</small>':icon(state==='post'?'Upload':'ChartNoAxesCombined',15)}${label}</button>`
 }
}
