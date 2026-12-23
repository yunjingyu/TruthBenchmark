import {invoke} from '@tauri-apps/api/core'
import type {Run} from './domain'
import {esc,icon,t} from './ui'
import {submitted,submitting} from './community'
import {packLength,scopeRecords} from './community/format.mjs'
import {baseId,summarize,representatives} from './community/rank.mjs'

type Place={pack:string,rank:number,review:boolean,individual:boolean,modelOnly:boolean,gist:string,sha:string}
export function worldPlaces(data:{records:any[]}){
 const places=new Map<number,Place>()
 for(const hash of new Set(data.records.map(r=>r.header.pack))){
  if(!packLength(hash))continue
  const {records}=scopeRecords(data,hash)
  const ok=records.filter((r:any)=>!r.flags.length)
  const scores=representatives(summarize(ok,false,true,ok).sort((a,b)=>b.accuracy-a.accuracy))
  const individual=new Map<number,number>()
  const singles=summarize(ok,true).sort((a,b)=>b.accuracy-a.accuracy)
  singles.forEach((run,i)=>individual.set(run.issue,i&&singles[i-1].accuracy===run.accuracy?individual.get(singles[i-1].issue)!:i+1))
  const byModel=new Map<string,number>(),byIssue=new Map<number,number>()
  let rank=0
  scores.forEach((s,i)=>{
   if(!i||scores[i-1].accuracy!==s.accuracy)rank=i+1
   if(s.topBits)byModel.set(baseId(s.header.profile),rank)
   for(const run of s.group)byIssue.set(run.issue,rank)
  })
  for(const r of records){
   const direct=byIssue.get(r.issue)
   const grouped=direct??byModel.get(baseId(r.header.profile))
   places.set(r.issue,{pack:hash,individual:!grouped,rank:grouped??individual.get(r.issue)??0,review:!!r.flags.length,
    modelOnly:!!grouped&&!direct,gist:r.gist,sha:r.sha})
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
   else if(place.rank){
    state='ranked'
    label=(place.individual?t('개별 ','Individual '):place.modelOnly?t('모델 ','Model '):t('월드 ','World '))+'#'+place.rank
    hint+=' · '+t('문제집별 월드 정답률 순위','World accuracy rank for this pack')
    if(place.modelOnly)hint+=' · '+t('최고 비트 평균에 이 기록은 포함되지 않습니다.','This run is excluded from the highest-bit average.')
   }else label=t('순위 미확인','Unavailable')
  }else if(submitting(run.id))label=t('등록 대기','Pending')
  else if(canPost){state='post';label=t('랭킹 등록','Publish')}
  return `<button type="button" data-world="${index}" class="runRank ${state}" title="${esc(hint)}" aria-label="${esc(run.label+' · '+label)}" ${state==='wait'?'disabled':''}>${many?'<small>'+(index+1)+'</small>':icon(state==='post'?'Upload':'ChartNoAxesCombined',15)}${label}</button>`
 }
}
