import {invoke} from '@tauri-apps/api/core'
import {Pack,PackInfo,Attempt,Run,Line,group,results,modeName,number as num} from './domain'
import {esc,t,opt,toast,ko} from './ui'
import {cardTier,emblem} from './community/rank.mjs'
export function sectionName(key:string){
 const labels:Record<string,string>={math:'수학',code:'코딩',reason:'과학 추론',ifeval:'지시 이행',tools:'툴 호출',situation:'상황 추론'}
 const en:Record<string,string>={math:'Math',code:'Coding',reason:'Science',ifeval:'Instruction following',tools:'Tool calls',situation:'Situations'}
 const map=ko?labels:en
 return Object.hasOwn(map,key)?map[key]:key
}
export function packOptions(packs:PackInfo[],hash:string){
 const main=packs.find(x=>x.kind==='truth200'&&!x.parent)
 const challenge=packs.find(x=>!x.parent&&x.name==='Truth Challenge 150'&&x.count===150)
 const roots=[main,challenge].filter((p):p is PackInfo=>!!p)
 if(hash&&packs.some(x=>x.hash===hash&&(x.name===challenge?.name||x.name==='Truth Challenge 200'||x.name==='Truth Challenge 160'))&&challenge)hash=challenge.hash
 const prompt=hash?'':'<option value="" disabled selected>'+t('문제집 선택','Choose a pack')+'</option>'
 return prompt+roots.map(x=>opt(x.hash,x.name,x.hash===hash)).join('')
}
export type Scope={root:Pack,section:string,indexes:number[]}
export async function sections(pack:HTMLSelectElement,part:HTMLSelectElement,selected:string,apply:(s:Scope)=>void){
 const hash=pack.value
 part.disabled=true
 part.onchange=null
 part.parentElement!.hidden=!hash
 if(!hash){part.replaceChildren();return}
 part.innerHTML=opt('',t('불러오는 중…','Loading…'))
 try{
  const root=await invoke<Pack>('get_pack',{hash})
  if(pack.value!==hash||!part.isConnected)return
  const map=new Map<string,number[]>()
  root.items.forEach((q,i)=>{if(!map.has(q.category))map.set(q.category,[]);map.get(q.category)!.push(i)})
  part.innerHTML=opt('',t('전체','All')+' · '+root.items.length)+ (map.size>1?[...map].map(([k,a])=>opt(k,sectionName(k)+' · '+a.length,k===selected)).join(''):'')
  part.disabled=map.size<=1
  const sync=()=>apply({root,section:part.value,indexes:map.get(part.value)??root.items.map((_,i)=>i)})
  part.onchange=sync;sync()
 }catch(e){if(pack.value===hash){part.innerHTML=opt('',t('불러오기 실패','Load failed'));toast(e)}}
}
export function subset(scope:Scope){
 const {root,section,indexes}=scope
 return section?{...root,name:root.name+' · '+sectionName(section),items:indexes.map(i=>({...root.items[i],original_index:i}))}:root
}
export function projectAttempts(attempts:Attempt[],indexes:number[]){
 const positions=new Map(indexes.map((n,i)=>[n,i]))
 return attempts.filter(a=>positions.has(a.idx)).map(a=>({...a,originalIndex:a.idx,idx:positions.get(a.idx)!}))
}
export async function personalRanks(host:HTMLElement,scope:Scope,packs:PackInfo[],open:(lines:Line[])=>void,
 state:{search:string,ids:Set<string>}={search:'',ids:new Set()}){
 const {root,section,indexes}=scope
 const child=section&&packs.find(p=>p.parent===root.hash&&p.section===section)?.hash
 const counts=await invoke<Record<string,{detached?:boolean}>>('project_counts')
 const runs=(await invoke<Run[]>('list_runs')).filter(r=>!counts[r.id]?.detached&&(r.pack===root.hash||r.pack===child))
 const rows:{line:Line,correct:number,tokens:number|null}[]=[]
 for(const r of runs){
  if(!host.isConnected)return
  const a=await invoke<Attempt[]>('load_attempts',{id:r.id})
  const line=group(r,r.pack===root.hash?projectAttempts(a,indexes):a,indexes.length)
  line.readOnly=true
  for(const row of line.items)if(row[0])row[0].rankingMode=r.mode
  const scores=results(line,r.mode)
  if(!scores.every(x=>['pass','fail','limit'].includes(x.status)))continue
  const correct=scores.filter(x=>x.status==='pass').length
  const tokens=scores.every(x=>x.tokens!=null)?scores.reduce((sum,x)=>sum+x.tokens!,0):null
  rows.push({line,correct,tokens})
 }
 rows.sort((a,b)=>b.correct-a.correct||b.line.run.created-a.line.run.created)
 host.classList.add('tbRanks')
 host.innerHTML='<section class="rkContent"><div class="packControls"><span>'+t('개인 순위 · 완주 기록','Personal · Completed runs')+'</span><input type="search" placeholder="'+t('모델 검색','Search models')+'"><button disabled></button></div><div id="rkList"></div></section>'
 const find=host.querySelector('input')!,compare=host.querySelector('button')!,list=host.querySelector<HTMLElement>('#rkList')!
 find.value=state.search
 const picked=new Set(rows.filter(r=>state.ids.has(r.line.run.id)).map(r=>r.line))
 function draw(){
  state.search=find.value
  state.ids=new Set([...picked].map(line=>line.run.id))
  compare.disabled=picked.size<2
  compare.textContent=t('비교하기','Compare')+' ('+picked.size+')'
  let rank=0,prior=-1
  list.innerHTML=rows.map(({line,correct,tokens},i)=>{
   const r=line.run,label=r.label||r.model
   if(correct!==prior){rank=i+1;prior=correct}
   if(!(label+' '+r.model).toLowerCase().includes(find.value.trim().toLowerCase()))return ''
   const pct=(100*correct/indexes.length).toFixed(1)
   return '<article class="rkEntry" data-tier="'+cardTier(rank)+'"><div class="rkRow"><b class="rkPlace">#'+rank+'</b><div class="rkShield">'+emblem({name:label})+'</div><div class="rkName"><div class="rkTitle"><strong>'+esc(label)+'</strong></div><div class="rkStats"><span>'+esc(modeName(r.mode))+'</span><span>'+num(tokens)+' '+t('토큰','tokens')+'</span><span>'+esc(new Date(r.created).toLocaleDateString())+'</span></div><div class="rkGauge"><i style="width:'+pct+'%"></i></div></div><div class="rkAccuracy"><b>'+pct+'%</b><span>'+correct+' / '+indexes.length+'</span></div><div class="rkGo"><button class="rkPick" data-pick="'+i+'" aria-pressed="'+picked.has(line)+'">'+(picked.has(line)?t('선택됨','Selected'):t('비교에 추가','Compare'))+'</button><button class="rkBench" data-view="'+i+'">'+t('벤치 보기','View bench')+'</button></div></div></article>'
  }).join('')||'<p class="rkEmpty">'+t('이 조건에 맞는 완주 기록이 없습니다.','No completed runs match this selection.')+'</p>'
 }
 find.oninput=draw
 list.onclick=e=>{
  const b=(e.target as Element).closest('button')
  if(!b)return
  if(b.dataset.view!=null)return open([rows[+b.dataset.view].line])
  const line=rows[Number(b.dataset.pick)].line
  if(picked.has(line))picked.delete(line)
  else if(picked.size<4)picked.add(line)
  else return toast(t('최대 4개까지 비교할 수 있습니다.','Compare up to four runs.'))
  draw()
 }
 compare.onclick=()=>open([...picked])
 draw()
}
