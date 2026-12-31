import {liveView} from './live'
import type {RaceData,RankingLabel} from './race'
export type Status='pass'|'fail'|'limit'|'running'|'waiting'|'error'
export type Mode={kind:'quick'|'standard'|'custom'|'archive',count:number,need:number}
export type Settings={lanes?:number,execution?:'serial'|'parallel'|'independent',concurrency?:number,start?:number,end?:number,max_tokens:number,temperature:number,top_p:number,seed:number,extra?:Record<string,unknown>}
export type Run={publicName?:string,environment?:Record<string,any>,rankingLabel?:RankingLabel,app?:string,id:string,label:string,model:string,created:number,pack:string,mode:Mode,archive?:boolean,imported?:boolean,settings?:Settings,endpoint?:string}
export type PublishedAttempt={mode:Mode,detail:Detail|null,regrade?:()=>Promise<string>}
export type Attempt={rankingMode?:Mode,originalIndex?:number,aggregate?:boolean,published?:PublishedAttempt,idx:number,rep:number,status:Status,seed:number,tokens:number|null,note:string,note_en?:string,first_ms?:number|null,elapsed_ms?:number|null,prompt_tokens?:number|null,prefill_tps?:number|null,decode_tps?:number|null,source?:string,more?:Record<string,unknown>,finish?:string}
export type Detail={text:string,reasoning:string,points?:[number,number,number,(number|null)?][]}
export type Question={original_index?:number,recommended_tokens?:number,custom?:boolean,id:string,ko:string,en:string,category:string,source:string,source_id:string,prompt:string,seeds:number[],difficulty?:string,platform?:string,domain?:string,grader:string}
export type PackInfo={parent?:string,section?:string,hash:string,name:string,kind:'truth200'|'custom',count:number,active:boolean}
export type PackPolicy={recommended_tokens:number,multiplier:number,time_limit_seconds:number|null,reasoning_effort:string|null,final_letter:boolean}
export type Pack={policy?:PackPolicy|null,hash:string,name:string,kind:PackInfo['kind'],items:Question[]}
export type Line={readOnly?:boolean,concurrency?:number,run:Run,items:Attempt[][],current?:number,live?:boolean,error?:string}
export type View=RaceData['results'][number][number]
export const palette=['#b6e775','#62ccff','#37e0b2','#c4a1ff','#ffbd73','#ff8ab0','#94baff','#eeeb99']
export const quick:Mode={kind:'quick',count:1,need:1}
export const standard:Mode={kind:'standard',count:3,need:2}
export const archive:Mode={kind:'archive',count:4,need:2}
export const group=(run:Run,attempts:Attempt[],size=200):Line=>{
 const items:Attempt[][]=Array.from({length:size},()=>[])
 for(const a of attempts){if(!Number.isInteger(a.idx)||!items[a.idx]||!Number.isInteger(a.rep)||a.rep<0||items[a.idx][a.rep])throw Error('Invalid attempt index');items[a.idx][a.rep]=a}
 return {run,items}
}
export const counted=(a:Attempt)=>!!a&&['pass','fail','limit'].includes(a.status)
export function score(row:Attempt[],m:Mode):View{
 // A published aggregate already contains the final verdict for the question.
 if(row.length===1&&row[0]?.aggregate&&row[0].source==='published-aggregate'&&counted(row[0]))
  return {status:row[0].status,tokens:row[0].tokens}
 const published=row[0]?.published
 if(published)m=published.mode
 else if(row[0]?.rankingMode)m=row[0].rankingMode
 const a=row.slice(0,m.count).filter(Boolean),done=a.filter(counted),working=a.some(x=>x.status==='running')
 const n=m.kind==='archive'?row.length:m.count
 const samples=a.filter(x=>counted(x)||x.status==='running').map(x=>x.status==='running'?liveView(x):x)
 const tokens=samples.length&&samples.every(x=>x.tokens!=null)?samples.reduce((s,x)=>s+x.tokens!,0)/(published?1:samples.length):null
 let status:Status=working?'running':a.some(x=>x.status==='error')?'error':'waiting'
 if(n>0&&done.length===n)status=done.filter(x=>x.status==='pass').length>=m.need?'pass':done.every(x=>x.status==='limit')?'limit':'fail'
 return {tokens,status}
}
export const results=(l:Line,m:Mode)=>l.items.map(r=>score(r,m))
export const doneCount=(l:Line,m:Mode)=>results(l,m).filter(v=>['pass','fail','limit'].includes(v.status)).length
export const modeName=(m:Mode)=>m.kind==='archive'?'Original':m.kind==='custom'?'Custom '+m.need+'/'+m.count:m.kind==='quick'?'Quick':'Standard'
export const number=(n?:number|null,digits=0)=>n==null||!Number.isFinite(n)?'—':n.toLocaleString('en-US',{minimumFractionDigits:digits,maximumFractionDigits:digits})
export function questionLevel(x:Question){
 if(x.difficulty)return x.difficulty.toUpperCase()
 const n=x.recommended_tokens
 return !n?'':n<=512?'FAST':n<=1024?'STANDARD':'EXTENDED'
}
export const langSource=(x:Question,idx:number,ko:boolean)=>{
 idx=x.original_index??idx
 if(x.custom&&['SuperGPQA','BFCL v3','MuSR','google/IFEval'].includes(x.source))return [x.source,'#'+(idx+1),questionLevel(x),x.recommended_tokens?(ko?'권장 ':'Recommended ')+x.recommended_tokens.toLocaleString('en-US'):null].filter(Boolean).join(' · ')
 if(x.custom)return [x.category,x.source, x.source_id||'#'+(idx+1)].filter(Boolean).join('  ·  ')
 if(x.category==='math')return 'AIME '+x.id.slice(9,13)+'   /   #'+x.id.split('-').pop()
 if(x.category==='code')return 'LiveCodeBench   /   '+(x.difficulty||'').toUpperCase()+'   /   '+(x.platform==='atcoder'?'AtCoder '+String(x.source_id).replace('_',' ').toUpperCase():'LeetCode '+x.source_id)
 if(x.category==='reason')return 'GPQA Diamond   /   #'+(idx-99)
 return 'IFEval   /   #'+(idx-149)
}
export const color=(line:Line,i:number)=>palette[({'ref-iq3':0,'ref-official':1,'ref-r8':2} as Record<string,number>)[line.run.id]??i%palette.length]
export function runBounds(run:Run,size:number){
 const start=Math.max(0,run.settings?.start??0)
 const end=Math.min(size,(run.settings?.end??size-1)+1)
 return {start,end}
}
export function resumeCount(line:Line,mode:Mode){
 const {run,items}=line
 if(line.readOnly||mode.count!==run.mode.count||mode.need!==run.mode.need||!run.settings||run.archive||run.imported||mode.kind==='archive'||run.mode.kind==='archive')return 0
 const {start,end}=runBounds(run,items.length)
 return remaining(items,mode.count,start,end).total
}
export function remaining(items:Attempt[][],count:number,start=0,end=items.length){
 let total=0,first=-1
 for(let i=start;i<end;i++){
  const row=items[i]
  if(!row)continue
  const missing=count-row.slice(0,count).filter(counted).length
  if(missing>0&&first<0)first=i
  total+=missing
 }
 return {total,first}
}
export function loopbackEndpoint(url:string){
 return /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/v1)?\/?$/i.test(url)?url:undefined
}
