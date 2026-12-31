import {unpack,validate,stable,aggregate} from './check.mjs'
const esc=s=>String(s??'—').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const fmt=(n,d=1)=>Number.isFinite(n)?n.toLocaleString('en-US',{maximumFractionDigits:d}):'—'
const pct=n=>Number.isFinite(n)?n.toFixed(1)+'%':'—'
const value=(r,k)=>k==='size'?r.size:k==='duration'&&r.duration!=null?r.duration/60000:r[k]
const size=p=>(p.file?.bytes??p.sizeBytes)/1e9
const icon=path=>'<svg width="17" height="17" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="'+path+'"/></svg>'
const fold=icon('M9 5l7 7-7 7')
const norm=x=>String(x||'').normalize('NFKC').trim().toLowerCase()

// These fields are a view of a public profile. Keep the submitted header intact for
// replay validation. Match only trailing format labels, leaving model derivatives alone.
const profileLabels=new WeakMap()
const modelKey=s=>norm(s).replace(/[\s_:–—-]+/g,'-').replace(/^([a-z]+)-(?=\d)/,'$1')
const searchKey=s=>norm(s).replace(/[\s_·:()–—-]+/g,'')
const formatName=q=>q.toUpperCase().replace(/[-\s]+/g,'_').replace(/^FP(16|32)$/,'F$1')
const formatSuffix=/[\s_.:·(+-]+((?:I|T)?Q[1-8](?:[_-](?:K(?:[_-](?:XXS|XS|S|M|L|XL))?|[01]|XXS|XS|S|M|L|NL))?|(?:NV|MX)?FP[48]|BF16|FP?(?:16|32)|INT[48]|NF4|(?:AWQ|GPTQ)(?:[-_](?:INT)?[248](?:BIT)?)?|EXL2|[248]BIT)\)?$/i
const packSuffix=/[\s_.:·(-]+(QB\d+(?:[\s_-]+R\d+)?|GSQ(?:[\s_-]+RCO)?|UD)\)?$/i
const bpwSuffix=/[\s_:·(-]+(\d{1,3}(?:\.\d+)?)\s*bpw\)?$/i
const ggufSuffix=/(?:-\d{5}-of-\d{5})?[\s_.:-]+GGUF$/i
export function displayModelName(p){
 return norm(p.name)==='unnamed model'&&p.file?.sha==='09bc931b1a7b8e2544fcc2b9d8c567f72e778fd4b4cbad0d7c21f7a74e3d07c0'?'Qwen4-35B-A3B':p.name
}
// Only group known edition markers. A missing size never inherits one from a sibling.
function lineage(title){
 const editions=[]
 let base=title.replace(/(?:^|[\s_.:·-]+)(Swift|Unbound|Uncensored|Heretic|Abliterated)(?=$|[\s_.:·-])/gi,(_,v)=>{
  editions.push(v[0].toUpperCase()+v.slice(1).toLowerCase())
  return '-'
 }).replace(/^[\s_.:·-]+|[\s_.:·-]+$/g,'').replace(/[-_\s]+/g,'-')
 if(!base)return {base:title,family:title,series:'',edition:''}
 base=base.replace(/^qwen-?(\d+(?:\.\d+)*)/i,'Qwen$1').replace(/^mistral-?5-nano(?:-95b-a7b)?(?=-|$)/i,'Mistral 5 Nano')
  .replace(/^muse-glimmer-1\.5-30b$/i,'Muse-Glimmer-1.5-30B')
  .replace(/-flash-next$/i,'-Flash-Next').replace(/-(\d+b(?:-a\d+b)?)$/i,v=>v.toUpperCase())
 base=base.replace(/^muse-glimmer-(?:15|1\.5)(?=-|$)/i,'Muse-Glimmer-1.5')
 const family=base.split(/[\s_–—:-]+/)[0].replace(/^([a-z]+)\d+(?:\.\d+)*$/i,'$1')||base
 const series=base.match(/^Muse-Glimmer-1\.5(?=-|$)|^Mistral 5 Nano(?=-|$)/i)?.[0]||base.match(/^[a-z]+-?\d+(?:\.\d+)*(?=-)/i)?.[0]||''
 return {base,family,series,edition:editions.join(' ')}
}
function modelParts(p){
 if(profileLabels.has(p))return profileLabels.get(p)
 const raw=displayModelName(p).normalize('NFKC').trim().replace(/[–—]/g,'-')
 const slash=raw.lastIndexOf('/')
 let name=raw.slice(slash+1).trim()||raw,format='',pack='',bits
 // Editions can follow the format tag. Extract them before peeling the trailing pack.
 const suffix=name.match(/[-_ ]+(Swift|Unbound|Uncensored|Heretic|Abliterated)$/i)
 if(suffix)name=name.slice(0,suffix.index)
 for(;;){
  const clean=name.replace(/(?:\.basalt|[\s_·-]+(?:Ogre|Ampere|Basalt|DF2|DFlash2|RiT-MTP))$/i,'').trim()
  if(clean&&clean!==name){name=clean;continue}
  const m=ggufSuffix.exec(name)||bpwSuffix.exec(name)||formatSuffix.exec(name)||packSuffix.exec(name)
  if(!m||!m.index)break
  if(m[1]){
   if(bpwSuffix.test(m[0]))bits??=Number(m[1])
   else if(packSuffix.test(m[0]))pack||=m[1].toUpperCase().replace(/[\s_]+/g,'-')
   else format||=formatName(m[1])
  }
  name=name.slice(0,m.index).trim()
 }
 name=name.replace(/^meta[-_ ]+llama(?=[\s_.:-]|$)/i,'Llama').replace(/^deep[\s_-]*seek(?=[\s_.:-]|$)/i,'DeepSeek')
 const {base,family,series,edition}=lineage(name+(suffix?'-'+suffix[1]:''))
 name=edition?base+' · '+edition:base
 const quant=p.quant?formatName(p.quant):format
 const bpw=p.bpw??(bits||null)
 // A GGUF pack label such as Q4_K_M may be more specific than the primary
 // tensor type Q4_K. Keep the variant visible without printing both names.
 const variant=/^Q[2-8]_K$/.test(quant)&&format.startsWith(quant+'_')?format:quant
 const tag=[pack,variant].filter(Boolean).join(' · ')
 const bitsLabel=Number.isFinite(bpw)?bpw.toFixed(2)+' bpw':''
 const path=[family,series,series===base?null:base!==family?base:null,edition||'Original',tag,bitsLabel].filter(Boolean)
 const full=[name,tag,bitsLabel].filter(Boolean).join(' · ')
 const parts={family,base,main:series||base,edition,quant,name,tag,bitsLabel,path,full}
 profileLabels.set(p,parts)
 return parts
}
const model=p=>modelParts(p).full
const efforts=['none','minimal','low','medium','high','xhigh','max']
function choice(v,t){
 if(v==='unsupported')return t('미지원','Unsupported')
 if(v==='none')return t('꺼짐 (none)','Off (none)')
 if(v==='on'||v===true)return t('켜짐','On')
 if(v==='off'||v===false)return t('꺼짐','Off')
 return v
}
function requested(value,def,p,t){
 if(value!=null)return choice(value,t)
 if(!p?.capture)return t('미기록','Not recorded')
 if(def==='unsupported')return choice(def,t)
 return t('서버 기본','Server default')+(def?' · '+choice(def,t):'')
}
export function reasoningLabel(settings,t,p){
 const x=settings?.extra, flag=x?.chat_template_kwargs?.enable_thinking
 if(x?.reasoning_effort==null&&flag!=null)return t('생각 ','Thinking ')+choice(flag,t)
 return requested(x?.reasoning_effort,p?.effortDefault,p,t)
}
export function inferenceFields(s,p,t,record={}){
 const x=s?.extra
 const rows=[
  [t('추론 강도 요청','Requested effort'),requested(x?.reasoning_effort,p?.effortDefault,p,t)],
  [t('생각 모드 요청','Requested thinking'),requested(x?.chat_template_kwargs?.enable_thinking,p?.thinkingDefault,p,t)]]
 for(const [key,title] of [['applied_effort',t('서버 적용 강도','Effective effort')],['applied_thinking',t('서버 적용 생각 모드','Effective thinking')]]){
  const obs=record[key]
  if(obs?.values?.length)rows.push([title,obs.values.map(v=>choice(key==='applied_effort'?efforts[v]:!!v,t)).join(', ')+' ('+obs.count+'/'+obs.total+')'])
 }
 if(p?.capture&&!record.applied_effort&&!record.applied_thinking)rows.push([t('서버 적용값','Effective settings'),t('서버 보고 없음','Not reported')])
 return rows
}
export function environmentFields(p,t){
 const hw=p?.hardware||{},missing=t('미기록','Not recorded')
 if(p?.capture==='private')return [[t('시스템 정보','System'),t('비공개','Private')]]
 if(p?.capture==='mixed')return [[t('시스템 정보','System'),t('재개 시 환경 변경','Changed on resume')]]
 return [
  [t('확인 방법','Source'),({local:t('로컬 서버 대조','Matched local server'),server:t('서버 API','Server API'),manual:t('지정 프로필','User profile')})[p?.capture]],
  ['GPU',hw.gpu||missing],[t('엔진','Engine'),p.engine&&p.engine!=='Unknown'?[p.engine,p.version].filter(Boolean).join(' '):missing],
  ['KV',p.kv||missing],[t('초안','Draft'),p.draft],[t('문맥 길이','Context'),p.context],[t('슬롯','Slots'),p.slots],
  ['CUDA',p.cuda],['CPU',hw.cpu||missing],['RAM',[hw.ram?fmt(hw.ram/2**30)+' GiB':null,hw.speed?hw.speed+' MT/s':null].filter(Boolean).join(' · ')||missing],['OS',hw.os||missing]]
}
// The signed report keeps its original strings. Derive the same comparison
// labels for saved runs, public profiles and flat Performance submissions.
function known(value){
 const s=String(value??'').normalize('NFKC').trim().replace(/\s+/g,' ')
 return /^(unknown|—|n\/a)$/i.test(s)?'':s
}
function gpuLabels(raw){
 const models=new Map(),memory=new Map()
 let memoryKnown=true
 for(const device of raw.split(/\s+\+\s+/)){
  // Split devices before stripping each device's memory and driver fields.
  const csv=device.match(/,\s*(\d+)\s*,\s*[\d.]+(?:\s*,.*)?$/)
  const vram=device.match(/(\d+(?:\.\d+)?)\s*(MiB|GiB|GB)\b/i)
  const text=device.split(/\s*[·•]|\s+\d+(?:\.\d+)?\s*(?:MiB|GiB|GB)\b/i)[0].replace(/,\s*\d+\s*,\s*[\d.]+(?:\s*,.*)?$/,'').trim()
  const prefix=text.match(/^(\d+)\s*[×x]\s*/i),suffix=text.match(/\s+[×x]\s*(\d+)$/i)
  const count=Number(prefix?.[1]||suffix?.[1]||1)
  const name=known(text.replace(/^\d+\s*[×x]\s*|\s+[×x]\s*\d+$/gi,'').replace(/^(?:NVIDIA\s+)?GeForce\s+|^NVIDIA\s+/i,''))
  if(!name)continue
  const id=norm(name),unit=models.get(id)??{name,count:0}
  unit.count+=count
  models.set(id,unit)
  const gb=vram?Math.round(Number(vram[1])/(vram[2].toLowerCase()==='mib'?1024:1)):csv?Math.round(Number(csv[1])/1024):0
  // Unified memory belongs to the system, not a dedicated VRAM tier.
  if(!gb||/^(?:Apple\s+)?M\d+\b/i.test(name))memoryKnown=false
  else memory.set(gb,(memory.get(gb)||0)+count)
 }
 return {
  GPU:[...models.values()].map(({name,count})=>name+(count>1?' ×'+count:'')).join(' + '),
  VRAM:memoryKnown?[...memory].map(([gb,count])=>gb+' GB'+(count>1?' ×'+count:'')).join(' + '):''
 }
}
const engineNames=new Map([['basalt','Basalt'],['basalt ogre','Basalt Ogre'],['strata','Strata'],['llama.cpp','llama.cpp'],['qalt','QALT']])
export function rankingEnvironment(p){
 const hw=p.hardware||p,hidden=p.capture==='private'||p.capture==='mixed'
 const os=hidden?'':known(hw.os),raw=hidden?'':known(p.engine)
 const version=raw.match(/\s+(v?\d+\.\d+\S*|K\d+(?:\.\d+)*)(?:\s.*)?$/i)
 const engine=known(version?raw.slice(0,version.index):raw)
 const ram=typeof hw.ram==='number'?Math.round(hw.ram/2**30):parseInt(hw.ram,10)
 return {
  OS:/\bwsl\d?\b|microsoft-standard-wsl/i.test(os)?'WSL':/windows/i.test(os)?'Windows':/ubuntu|debian|linux|fedora|arch |mint|centos/i.test(os)?'Linux':/mac\s?os|darwin/i.test(os)?'macOS':os,
  ...gpuLabels(hidden?'':known(hw.gpu)),
  Engine:engineNames.get(norm(engine))||engine,Version:hidden?'':known(p.version)||known(version?.[1]).replace(/^v/i,''),
  CPU:hidden?'':known(hw.cpu),RAM:!hidden&&ram?ram+' GB':'',KV:hidden?'':known(p.kv),Draft:hidden?'':known(p.draft),
  Quant:known(p.quant)?formatName(known(p.quant)):''
 }
}
function absence(p,t){
 return p.capture==='private'?t('비공개','Private'):p.capture==='mixed'?t('재개 시 환경 변경','Changed on resume'):t('미기록','Not recorded')
}
const environmentKeys=['OS','GPU','Engine']
function environmentText(fields,p,t){
 const engine=[fields.Engine,fields.Engine&&fields.Version].filter(Boolean).join(' ')
 return [fields.OS,fields.GPU,engine].filter(Boolean).join(' · ')||t('환경 ','Environment ')+absence(p,t)
}
export function environmentPreview(p,t){
 const fields=rankingEnvironment(p)
 if(p.capture==='private'||p.capture==='mixed')return t('시스템 정보 ','System information ')+absence(p,t)
 const source=environmentFields(p,t)[0][1]
 const missing=absence(p,t)
 return [source,'OS · '+(fields.OS||missing),'GPU · '+(fields.GPU||missing),t('엔진 · ','Engine · ')+([fields.Engine,fields.Version].filter(Boolean).join(' ')||missing)].filter(Boolean).join('   /   ')
}
export function rankingIdentity(record,t){
 const {profile,settings}=record.header
 const {base,edition,tag,bitsLabel}=modelParts(profile)
 const variant=[edition,tag||t('양자화 미기록','Format not recorded'),bitsLabel].filter(Boolean).join(' · ')
 const who='#'+record.issue+' @'+record.user
 const reasoning=reasoningLabel(settings,t,profile)
 const short='#'+record.issue+' · '+reasoning
 const label=[who,t('추론 ','Reasoning ')+reasoning,base,variant].join(' · ')
 return {base,variant,who,reasoning,short,label}
}

// Tied scores keep their shared place. Missing measurements have no rank.
function cardTier(place){
 if(!place||place>10)return 'line'
 return place<=3?String(place):'medium'
}
const emblems=[
 'M12 3l10 18-10-6-10 6zM8 13l4-7 4 7',
 'M2 12c0-9 10-9 14-3l3 5M22 12c0 9-10 9-14 3l-3-5M2 12c0 8 6 7 10 0s10-8 10 0',
 'M12 2C11 9 9 11 2 12c7 1 9 3 10 10 1-7 3-9 10-10-7-1-9-3-10-10Z',
 'M3 12 12 2l9 10-9 10ZM3 12h18M12 2v20',
 'M2 8l10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5',
 'M3 18C3 7 12 7 21 3c0 13-4 17-18 15Zm0 3L16 10',
 'M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10',
 'M4 2c0 10 16 10 16 20M20 2C20 12 4 12 4 22M6 5h12M6 19h12'
].map(icon)
function emblem(p){
 const {name,family}=modelParts(p)
 if(/^mistral\b/i.test(name))return '<svg viewBox="0 0 10 10"><path fill="#ffc033" d="M0 0h2v2H0zm8 0h2v2H8z"/><path fill="#ff9015" d="M0 2h4v2H0zm6 0h4v2H6z"/><path fill="#ff5e0a" d="M0 4h10v2H0zM0 6h2v4H0zm4 0h2v2H4zm4 0h2v4H8z"/></svg>'
 // A stable decorative glyph per family, independent of place and sort order.
 let index=0
 for(const char of norm(family))index=(index*31+char.codePointAt(0))>>>0
 return emblems[index%emblems.length]
}
function treeOf(rows,equipment){
 const root={children:new Map(),rows:[],path:[]}
 for(const r of rows){
  let node=root
  node.rows.push(r)
  const path=[...modelParts(r.header.profile).path]
  const p=r.header.profile
  const {OS,GPU,Engine,Version,Draft}=equipment.get(r)
  const hardware=[OS,GPU,Engine,Version,Draft].filter(Boolean).join(' · ')
  if(hardware)path.push(hardware)
  for(const name of path){
   const key=modelKey(name)
   if(!node.children.has(key))node.children.set(key,{name,path:[...node.path,name],children:new Map(),rows:[]})
   node=node.children.get(key)
   node.rows.push(r)
  }
 }
 return root
}
// Simultaneous requests or independent runs, separate from repetitions per question.
function scheduleKey(s){
 const {execution,concurrency:n,lanes}=s||{}
 if(execution==='independent')return Number.isSafeInteger(lanes)&&lanes>0?'independent:'+lanes:'unknown'
 if(execution==='parallel'&&Number.isSafeInteger(n)&&n>1)return 'parallel:'+n
 if((execution==='serial'||execution==='parallel')&&n===1)return 'serial'
 return 'unknown'
}
export function scheduleLabel(s,t){
 const [kind,n]=scheduleKey(s).split(':')
 if(kind==='independent')return t('독립','Independent')+' ×'+n
 if(kind==='parallel')return t('다중','Parallel')+' ×'+n
 if(kind==='serial')return t('단일 요청','Single')
 return t('방식 미기록','Not recorded')
}
// Width describes primary weights, never the file's effective bits per weight.
export function primaryBits(p){
 const f=modelParts(p).quant
 const match=/^(?:(?:I|T)?Q([1-8])(?:_|$)|(?:BF|F|NVFP|MXFP|FP|INT|UINT|NF)(32|16|8|6|4|3|2)$|(?:GPTQ|AWQ)_(?:INT)?([248])(?:BIT)?$|([248])BIT$)/.exec(f)
 return match?Number(match.slice(1).find(Boolean)):null
}
export const baseId=p=>modelKey(modelParts(p).name)
const familyId=r=>{
 const p=r.header.profile,key=modelKey(modelParts(p).main)
 return key==='unnamed-model'||/^qb\d+(-r\d+)?$/.test(key)?key+':'+(p.file?.sha||r.issue):key
}
// Rank and select representatives in the metric's natural direction. Reversing
// a table moves already ranked rows, never a different run into first place.
const higherWins=key=>!['tokens','perCorrect','tts','ttft','duration','size'].includes(key)
// Secondary measurements select the displayed run without breaking shared places.
function placed(rows,key){
 let place=0
 return rows.map((run,i)=>{
  if(!i||value(run,key)!==value(rows[i-1],key))place=i+1
  return {run,place}
 })
}
const measured=(r,k)=>k&&!r.failures?.[k]&&Number.isFinite(value(r,k))
export function rankedRuns(rows,key,secondary=null){
 const descending=higherWins(key)
 const ordered=rows.filter(r=>measured(r,key)).sort((a,b)=>{
  const delta=(value(a,key)-value(b,key))*(descending?-1:1)
  if(delta)return delta
  const x=measured(a,secondary)?value(a,secondary):-Infinity
  const y=measured(b,secondary)?value(b,secondary):-Infinity
  return y-x||a.issue-b.issue
 })
 const groups=Map.groupBy(ordered,familyId)
 const leaders=placed([...groups.values()].map(list=>list[0]),key)
 return {ordered,groups,leaders}
}
export function modelPlaces(rows,key,secondary){
 const {groups,leaders}=rankedRuns(rows,key,secondary)
 const result=new Map()
 for(const {run,place} of leaders){
  for(const item of placed(groups.get(familyId(run)),key)){
   result.set(item.run.issue,{world:item.run===run?place:0,local:item.place})
  }
 }
 return result
}
export function benchmarkRuns(rows){
 return rows.map(r=>{
  const total=r.sectionCount??200
  return {...r,total,accuracy:100*r.correct/total,size:size(r.header.profile)}
 })
}
function highestBitAverage(rows){
 const bits=Math.max(0,...rows.map(r=>primaryBits(r.header.profile)||0))
 if(!bits)return null
 const top=rows.filter(r=>primaryBits(r.header.profile)===bits)
 return {bits,accuracy:100*top.reduce((sum,r)=>sum+r.correct,0)/top.reduce((sum,r)=>sum+r.total,0)}
}
export function leaderTabs(leaders,activeSection,t){
 return `<div class="rkOrder rkLeaders" role="group" aria-label="${t('영역별 정답률 순위','Accuracy leaders by section')}">
  ${leaders.map((label,i)=>'<button data-leader="'+(i-1)+'" aria-pressed="'+(activeSection===i-1)+'">'+esc(label)+'</button>').join('')}
 </div>`
}
export function bindLeaders(host,onLeader){
 host.querySelector('.rkLeaders').onclick=e=>{
  const button=e.target.closest('[data-leader]')
  if(button)onLeader(Number(button.dataset.leader))
 }
}
const rankingState=new Map()
export async function rankings(host,read,actions={}){
 const t=actions.t||((ko,en)=>en)
 const speed=actions.performance
 const col=speed?.cols??{accuracy:t('정답률','Accuracy'),outputRate:t('합산 출력','Total output'),inputRate:t('합산 입력','Total input'),decode:t('요청당 디코드','Decode / req'),prefill:t('요청당 프리필','Prefill / req'),tokens:t('생성 토큰','Tokens'),perCorrect:t('정답당 토큰','Tokens / correct'),tts:t('응답 시간','Response time'),ttft:t('첫 토큰','First token'),duration:t('전체 시간','Duration'),size:t('용량','Size')}
 if(actions.section)for(const key of Object.keys(col))if(!['accuracy','size'].includes(key))delete col[key]
 const units=speed?.units??{outputRate:'tok/s',inputRate:'tok/s',decode:'tok/s',prefill:'tok/s',tts:t('초','s'),ttft:'ms',duration:t('분','min'),size:'GB'}
 const modes={quick:t('빠른 평가','Quick'),standard:t('표준 평가','Standard'),custom:t('사용자 지정','Custom')}
 const mode=h=>speed?h.profile.draft:modes[h.mode.kind]+(h.mode.kind==='custom'?' '+h.mode.need+'/'+h.mode.count:'')
 const legacy=h=>h.legacy?t('이전 기록','Legacy')+' · v'+h.app:''
 const levels={Community:t('일반 등록','Community'),Checked:t('검증 완료','Checked'),'Cross-reported':t('교차 확인','Cross-reported'),Legacy:t('이전 기록','Legacy'),review:t('검토 중','Under review')}
 const option=([v,label])=>'<option value="'+esc(v)+'">'+esc(label)+'</option>'
 const options=arr=>arr.map(x=>option([x,x])).join('')
 const el=s=>host.querySelector(s)
 host.classList.add('tbRanks')
 host.textContent=t('랭킹을 불러오는 중…','Loading rankings…')
 try{
 const {records:input,updated}=await read('rankings')
 const records=speed?input:benchmarkRuns(input)
 if(!Array.isArray(records))throw Error('Invalid rankings')
 const ok=records.filter(x=>!x.flags.length)
 const badges=speed?new Map(records.map(r=>[r.key,r.source])):new Map(aggregate(ok).map(r=>[r.key,r.level]))
 const all=t('전체 모델','All models')
 const search=t('모델명, 양자화, 기여자 검색','Search model, format or contributor')
 const unique=f=>options([...new Set(records.map(f).filter(Boolean))].sort())
 const filter=(id,title,items)=>'<select id="'+id+'" aria-label="'+title+'">'+option(['',title])+items+'</select>'
 // Keep a consistent display spelling without combining different engines.
 const spellings=new Map()
 const canonical=(k,v)=>{
  const id=k+':'+norm(v)
  if(!spellings.has(id))spellings.set(id,v)
  return spellings.get(id)
 }
 const equipment=new Map(records.map(r=>{
  const fields=rankingEnvironment(r.header.profile)
  for(const k of environmentKeys)fields[k]=canonical(k,fields[k])
  if(!fields.Quant&&!r.header.profile.quant)fields.Quant=modelParts(r.header.profile).quant
  if(!speed)fields.Effort=reasoningLabel(r.header.settings,t,r.header.profile)
  for(const [key,value] of Object.entries(r.conditions||{}))fields[key]=value==null?'':String(value)
  return [r,fields]
 }))
 const root=treeOf(records,equipment)
 const specs={OS:'OS',Engine:t('엔진','Engine'),Version:t('엔진 버전','Engine version'),GPU:'GPU',VRAM:'VRAM',CPU:'CPU',RAM:'RAM',KV:'KV',Draft:t('초안','Draft'),Quant:t('양자화','Quantization'),Effort:t('추론 강도','Reasoning effort')}
 if(speed){delete specs.KV;delete specs.Draft;Object.assign(specs,{Preset:t('측정 설정','Preset'),Effort:t('추론 요청','Reasoning effort'),Thinking:t('생각 모드','Thinking'),Temp:t('온도','Temperature'),TopP:'Top-P',TopK:'Top-K',MinP:'Min-P',MaxTokens:'Max tokens',Seed:'Seed'})}
 const specKeys=Object.keys(specs)
 const systemKeys=['OS','GPU','Engine','Version','CPU','RAM','VRAM','KV','Draft']
 function facet(r,k){
  const v=equipment.get(r)[k]
  if(v)return v
  const capture=r.header.profile.capture
  return systemKeys.includes(k)&&capture==='private'?'__private':systemKeys.includes(k)&&capture==='mixed'?'__mixed':'__missing'
 }
 const unavailable=[['__missing',t('미기록','Not recorded')],['__private',t('비공개','Private')],['__mixed',t('재개 시 환경 변경','Changed on resume')]]
 function hardwareFilter(k){
  const values=new Set(records.map(r=>facet(r,k)))
  const list=[...values].filter(v=>!unavailable.some(([key])=>key===v)).sort((a,b)=>a.localeCompare(b,'en',{numeric:true}))
  const choices=list.map(v=>option([v,specs[k]+' · '+v]))
  for(const [key,label] of unavailable)if(values.has(key))choices.push(option([key,specs[k]+' · '+label]))
  return filter('filter'+k,t('전체 ','All ')+specs[k],choices.join(''))
 }
 const hardwareFilters=specKeys.filter(k=>!environmentKeys.includes(k)).map(hardwareFilter).join('')
 function setEnvironment(control,key,v){
  v=canonical(key,v)
  if(v&&![...control.options].some(o=>o.value===v))control.add(new Option(specs[key]+' · '+v,v))
  control.value=v
 }
 const sliders=icon('M3 7h5m4 0h9M3 17h10m4 0h4M8 5h4v4H8zM13 15h4v4h-4z')
 const down=icon('M5 9l7 7 7-7'),person=icon('M3 21a9 8 0 0 1 18 0ZM12 2a4.5 4.5 0 1 0 .01 0')
 const compareIcon=icon('M3 3h13v13H3zM8 16v5h13V8h-5')
 const bench=t('벤치 보기','View bench')+' '+icon('M5 19 18 6M7 6h11v11')
 const settingsLabel=t('실행 설정','Settings')
 const schedule=s=>speed?s.kv:scheduleLabel(s,t)
 const scheduleTag=s=>{
  const kind=scheduleKey(s).split(':')[0]
  const label=schedule(s)
  const title=kind==='independent'?t('동시 실행한 독립 벤치 수','Independent runs in parallel'):kind==='parallel'?t('동시 문항 수 설정','Concurrent question setting'):t('요청 방식','Request schedule')
  return '<span class="rkSchedule" data-exec="'+kind+'" title="'+esc(title+' · '+label)+'">'+esc(label)+'</span>'
 }
 const pick=t('모델 선택','Models')
 const scope=speed?'performance':'bench:'+actions.scope
 const saved=rankingState.get(scope)||{}
 const leaders=actions.leaders
 const activeSection=actions.section?.index??-1
 const modesView=speed?[t('디코드','Decode'),t('디코드 + 프리필','Decode + Prefill'),t('프리필','Prefill')]:[t('정답률','Accuracy'),t('정답률 + 디코드','Accuracy + Decode'),t('디코드','Decode')]
 const drop=(id,label,entries)=>'<select id="'+id+'" aria-label="'+label+'" title="'+label+'">'+entries.map(option).join('')+'</select>'
 const dec=speed?['avg','peak','conv','struct','prose','chat']:['decode','outputRate']
 const pre=[4,8,16,32,64,128].map(n=>'p'+n)
 const field=(id,label,keys)=>drop(id,label,keys.map(k=>[k,col[k]]))
 const parallel=t('동시 요청','Concurrency')
 const nick=t('기여자','Contributor')
 const users=[...new Set(records.map(r=>norm(r.user)).filter(v=>v&&v!=='—'))].sort()
 host.innerHTML=`<section class="rkContent">
 <div class="rkTop">
 <div class="rkActions">
 <button id="rkModels" aria-expanded="false" aria-controls="rkTree">${icon('M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5')}<span>${pick}</span>${down}</button>
 ${filter('rkUser',nick,users.map(v=>option([v,'@'+records.find(r=>norm(r.user)===v).user])).join(''))}
 <label class="rkSearch">${icon('M17 17l4 4M10.5 3a7.5 7.5 0 1 0 .01 0')}<input type="search" placeholder="${search}" aria-label="${search}"></label>
 <button id="rkReset" title="${t('비교 선택, 검색, 필터, 정렬 초기화','Reset selections, search, filters and sorting')}">${icon('M3 4v6h6M3.5 10a9 9 0 1 1 .5 6')}${t('초기화','Reset')}</button>
 <button id="rkToggle" aria-expanded="false" aria-controls="rkFilters">${sliders}<span>${t('상세 필터','More filters')}</span></button>
 </div>
 <div class="rkEnvironment" role="group" aria-label="${t('측정 환경','Run environment')}">
  <div class="rkPresets"><button id="rkAny">${t('전체 환경','All environments')}</button><button id="rkMine">${t('내 환경','My environment')}</button></div>
  ${environmentKeys.map(hardwareFilter).join('')}
  <button id="rkSave" hidden>${t('내 환경으로 저장','Save as mine')}</button>
 </div>
 <div class="rkEnvNotice" role="status" hidden></div>
 <div class="rkViews">
 ${leaders?leaderTabs(leaders,activeSection,t):''}
 <div class="rkOrder rkMetrics" ${leaders&&actions.section?'hidden':''}>${modesView.slice(0,actions.section?1:3).map((v,i)=>'<button data-view="'+i+'">'+v+'</button>').join('')}</div>
 ${actions.section?'':field('rkDecode',t('디코드 기준','Decode metric'),dec)}
 ${speed?field('rkPrefill',t('프리필 길이','Prefill length'),pre)+drop('rkParallel',parallel,[['',parallel],...[1,2,4,8,16].map(n=>['c'+n,parallel+' ×'+n])]):''}
 <div class="rkSort"><select id="sortBy" aria-label="${t('순위 기준','Rank by')}"></select><button id="reverse"></button></div>
 </div></div>
 <div class="rkSummary"><button id="rkGroup" aria-pressed="true"></button><span class="rkScope"></span><span class="rkBasis"></span><span class="rkCoverage"></span><button id="rkStatsUser" hidden></button></div>
 <nav id="rkTree" hidden aria-label="${pick}"></nav>
 <div id="rkFilters" hidden>
 <div class="rkTools">
 ${filter('filterMode',speed?t('전체 초안 방식','All draft methods'):t('전체 평가 모드','All modes'),unique(r=>mode(r.header)))}
 ${filter('filterSchedule',speed?t('전체 KV 캐시','All KV formats'):t('전체 요청 방식','All schedules'),unique(r=>schedule(r.header.settings)))}
 ${hardwareFilters}
 ${filter('filterLevel',t('전체 등록 유형','All ranked'),speed?unique(r=>r.source):Object.entries(levels).map(option).join(''))}
 </div>\n <div class="rkBounds"><b>${t('모델 용량','Model size')}</b>
 ${['min','max'].map((k,i)=>'<label><input type="number" step="any" min="0" id="gb'+k+'" placeholder="'+(i?t('최대','Max'):t('최소','Min'))+'" aria-label="'+(i?t('최대 용량 GB','Maximum GB'):t('최소 용량 GB','Minimum GB'))+'"> GB '+(i?t('이하','max'):t('이상','min'))+'</label>').join('')}
 <button id="clearSize">${t('제한 없음','Any size')}</button></div></div>
 <div class="rkCompareBar">
 <button id="rkSelect" aria-expanded="false" aria-controls="rkPicker"></button>
 <div id="rkChosen"></div><button id="watch"></button>
 <div id="rkPicker" hidden><div class="rkDetailHead"><strong>${t('비교할 기록을 두 개 이상 선택하세요','Select at least two runs')}</strong><button aria-label="${t('닫기','Close')}">×</button></div><div class="rkChoices"></div></div>
 </div><div id="rkPanel" role="status"></div><div id="rkList"></div>
 <div class="rkStamp">${speed?t('최근 측정','Latest measurement'):t('갱신','Updated')} ${updated?esc(new Date(updated).toLocaleString(t('ko-KR','en-US'))):'—'}</div></section>`
 let selected=root,serial=0,comparison=new Map(),current=[],descending=true,busy=false
 const panel=el('#rkPanel'),watch=el('#watch'),filters=el('#rkFilters'),query=el('.rkSearch input')
 const user=el('#rkUser'),picker=el('#rkPicker'),select=el('#rkSelect')
 const envControls=environmentKeys.map(k=>el('#filter'+k))
 const allFilters=[...envControls,...filters.querySelectorAll('select,input')]
 // A saved selection is a local view preference. Never put it in a report.
 const preference='truth:ranking:environment:1'
 const mine=el('#rkMine'),save=el('#rkSave'),any=el('#rkAny')
 const note=el('.rkEnvNotice')
 let localChoice=null,presetSerial=0
 function message(text){
  presetSerial++
  mine.disabled=false
  note.hidden=!text;note.textContent=text
 }
 function remembered(){
  try{
   const value=JSON.parse(localStorage.getItem(preference)||'null')
   if(environmentKeys.some(k=>value?.[k])&&environmentKeys.every(k=>typeof value?.[k]==='string'))return value
  }catch{}
  return localChoice
 }
 const chosen=()=>Object.fromEntries(environmentKeys.map((k,i)=>[k,envControls[i].value]))
 function updatePresets(){
  const current=chosen(),preset=remembered()
  const clear=envControls.every(s=>!s.value)
  for(const control of envControls){
   control.dataset.active=String(!!control.value)
   control.title=control.selectedOptions[0]?.text||''
  }
  const active=!!preset&&environmentKeys.every(k=>norm(current[k])===norm(preset[k]))
  any.setAttribute('aria-pressed',String(clear))
  mine.setAttribute('aria-pressed',String(active))
  mine.title=preset?environmentKeys.map(k=>preset[k]).filter(Boolean).join(' · '):t('내 환경 선택','Choose my environment')
  save.hidden=clear||active||envControls.some(s=>unavailable.some(([key])=>key===s.value))
 }
 any.onclick=()=>{
  message('')
  for(const sel of envControls)sel.value=''
  show()
 }
 save.onclick=()=>{
  const preset=chosen()
  try{
   localStorage.setItem(preference,JSON.stringify(preset))
   message(t('이 기기에만 저장했습니다.','Saved on this device only.'))
  }catch{message(t('이 기기에 환경을 저장할 수 없습니다.','Cannot save this preference on this device.'))}
  updatePresets()
 }
 mine.onclick=async()=>{
  const ticket=++presetSerial
  let preset=remembered()
  if(!preset&&actions.lastEnvironment){
   mine.disabled=true
   try{
    const profile=await actions.lastEnvironment()
    if(ticket!==presetSerial||!host.isConnected)return
    if(profile){
     const {OS,GPU}=rankingEnvironment(profile)
     if(OS||GPU)preset=localChoice={OS,GPU,Engine:''}
    }
   }catch{
    if(ticket!==presetSerial)return
    message(t('측정 이력을 읽지 못했습니다. 조건을 직접 선택하세요.','Could not read local runs. Select your environment manually.'))
    return
   }finally{if(ticket===presetSerial)mine.disabled=false}
  }
  if(!preset){
   message(t('OS, GPU, 엔진 중 원하는 항목을 고른 다음 ‘내 환경으로 저장’을 누르세요.','Pick an OS, GPU or engine, then select “Save as mine”.'))
   envControls[0].focus({preventScroll:true})
   return
  }
  // A missing option must yield zero matches, never a broader ranking.
  for(const [i,key] of environmentKeys.entries()){
   setEnvironment(envControls[i],key,preset[key])
  }
  message(preset===localChoice?t('최근 로컬 측정 환경을 적용했습니다.','Using the latest local measurement.'):t('이 기기에 저장한 환경을 적용했습니다.','Using your saved environment.'))
  show()
 }
 const runId=r=>speed?(r.id||r.original||stable([r.model,r.quant,r.date,r.gpu,r.draft,r.avg,r.tokens])):r.issue
 const available=new Map(records.map(r=>[runId(r),r]))
 for(const id of saved.ids||[]){
  const r=available.get(id)
  if(r)comparison.set(r.issue,r)
 }
 let candidates=[],companionKey=null
 const expanded=new Map()
 const display=list=>descending===higherWins(order.value)?list:[...list].reverse()
 let overall=null
 const scoreText=(r,k)=>k==='accuracy'?pct(r.accuracy):metric(r,k)||'—'
 function pickerOpen(on){
  picker.hidden=!on
  select.setAttribute('aria-expanded',String(on))
  if(on)choices()
 }
 function choices(){
  const list=new Set([...candidates,...comparison.values()])
  el('.rkChoices').innerHTML=[...list].map(r=>'<button data-add="'+r.issue+'" aria-pressed="'+comparison.has(r.issue)+'"><b>'+(comparison.has(r.issue)?'✓':'＋')+'</b><span>'+esc(model(r.header.profile))+'<small>'+esc(['@'+r.user,speed?r.draft:t('추론 ','Reasoning ')+reasoningLabel(r.header.settings,t,r.header.profile),r.header.profile.hardware?.gpu,r.header.profile.engine,speed&&!r.original?r.date:'#'+(r.original||r.issue)].filter(Boolean).join(' · '))+'</small><strong>'+esc(scoreText(r,order.value))+'</strong></button>').join('')||t('조건에 맞는 기록이 없습니다.','No matching runs.')
 }
 select.onclick=()=>pickerOpen(picker.hidden)
 picker.onclick=e=>{
  const b=e.target.closest('button')
  if(b?.dataset.add)toggleRun(byIssue.get(+b.dataset.add))
  else if(b)pickerOpen(false)
 }
 const nodes=[],closed=new Set(),menu=el('#rkTree'),modelButton=el('#rkModels')
 function menuOpen(open){
  menu.hidden=!open
  modelButton.setAttribute('aria-expanded',String(open))
 }
 modelButton.onclick=()=>menuOpen(menu.hidden)
 host.onkeydown=e=>{
  if(e.key==='Escape'&&!picker.hidden){e.preventDefault();pickerOpen(false);select.focus();return}
  if(e.key==='Escape'&&!menu.hidden){e.preventDefault();menuOpen(false);modelButton.focus()}
 }
 host.addEventListener('click',e=>{
  if(!picker.hidden&&!e.composedPath().includes(el('.rkCompareBar')))pickerOpen(false)
  if(!menu.hidden&&!e.composedPath().includes(menu)&&!modelButton.contains(e.target))menuOpen(false)
 })
 host.addEventListener('focusin',e=>{if(!menu.contains(e.target)&&!modelButton.contains(e.target))menuOpen(false)})
 function tree(){
  nodes.length=0
  function item(n,depth){
   const id=nodes.push(n)-1,has=n!==root&&n.children.size>0
   if((depth===1||depth===3)&&!n.visited){closed.add(n);n.visited=true}
   const open=!closed.has(n)
   return '<div class="rkBranch"><div class="rkNode '+(n===selected?'active':'')+'">'+
    (has?'<button class="rkFold" data-fold="'+id+'" aria-label="'+esc(n.name)+'" aria-expanded="'+open+'">'+fold+'</button>':'')+
    '<button data-node="'+id+'" aria-pressed="'+(n===selected)+'">'+(n===root?icon('M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'):has?'':'<i></i>')+esc(n.name||all)+'<small>'+n.rows.length+'</small></button></div>'+
    (open&&n.children.size?'<div class="rkKids">'+[...n.children.values()].sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true})).map(k=>item(k,depth+1)).join('')+'</div>':'')+'</div>'
  }
  el('#rkTree').innerHTML=item(root,0)
 }
 el('#rkTree').onclick=e=>{
  const btn=e.target.closest('button');if(!btn)return
  if(btn.hasAttribute('data-fold')){
   const n=nodes[+btn.dataset.fold];closed.has(n)?closed.delete(n):closed.add(n)
  }else{
   selected=nodes[+btn.dataset.node];closed.delete(selected);query.value='';menuOpen(false);modelButton.focus();show()
  }
  tree()
 }
 const comparisonLabel=()=>{
  watch.innerHTML=compareIcon+t('비교하기','Compare')+' ('+comparison.size+')'
  watch.disabled=busy
  select.innerHTML=t('기록 선택','Select runs')+' ('+comparison.size+') '+down
  saved.ids=[...comparison.values()].map(runId)
  rankingState.set(scope,saved)
  if(!picker.hidden)choices()
  el('#rkChosen').innerHTML=[...comparison.values()].map(r=>{
   const identity=speed?null:rankingIdentity(r,t)
   const title=speed?[r.original?'#'+r.original:r.date,'@'+r.user,model(r.header.profile),r.draft].filter(Boolean).join(' · '):identity.label
   const badge=speed?(r.original?'#'+r.original:r.date||r.draft):identity.short
   return `<button data-remove="${r.issue}" title="${esc(title)}"><b>${esc(badge)}</b><span>${esc(model(r.header.profile))}</span> ×</button>`
  }).join('')
 }
 const counts=r=>speed?r.header.profile.draft:fmt(r.correct,0)+' / '+fmt(r.total,0)
 const gear=icon('M10 2h4l.7 2.6 2 .9L19 4.2l2.8 3-1.3 2.3.8 1.6 1.7.4v3.1l-2.5.9-.9 1.8 1.2 2.2-2.8 2.4-2.5-1.4-1.4.5-.6 2H10l-.7-2.3-1.8-.8-2.2 1.2-2.8-2.9 1.3-2.3-.7-1.8L1 13.4v-3.2l2.5-.9.8-1.7L3.2 5.5l2.6-2.2 2.3 1.5L10 4zM12 8a4 4 0 1 0 .01 0')
 function pickButton(issue,line){
  const on=comparison.has(issue)
  const label=on?t('비교 선택됨','Selected'):t('비교에 추가','Compare')
  return `<button class="rkPick" data-pick="${issue}" aria-pressed="${on}" aria-label="${label}" title="${label}">${icon(on?'M4 12l5 5L20 6':'M4 12h16M12 4v16')}${line?'':label}</button>`
 }
 function metric(r,k){
  const n=value(r,k)
  return Number.isFinite(n)?fmt(n,k==='size'?2:k==='tokens'?0:1)+' '+(k==='tokens'?t('토큰','tokens'):units[k]||''):''
 }
 const groupToggle=el('#rkGroup'),order=el('#sortBy'),min=el('#gbmin'),max=el('#gbmax')
 const decode=el('#rkDecode'),prefill=el('#rkPrefill'),parallelism=el('#rkParallel')
 let combined=true,view=actions.section||leaders?0:saved.view??1
 if(leaders){
  bindLeaders(host,actions.onLeader)
 }
 if(saved.filters){
   const state=saved.filters
   query.value=state.search
   combined=state.combined
   for(const [id,val] of state.values){
    const control=el('#'+id)
    if(!control)continue
    const key=environmentKeys[envControls.indexOf(control)]
    if(key)setEnvironment(control,key,val)
    else control.value=val
    if(control.selectedIndex===-1)control.selectedIndex=0
   }
   for(const part of state.path){
    const next=selected.children.get(modelKey(part))
    if(!next)break
    selected=next
   }
 }
 if(decode)decode.value=saved.dec||dec[0]
 if(speed){prefill.value=saved.pre||'p16';parallelism.value=saved.cc||''}
 const primary=()=>speed?decode.value:'accuracy'
 const secondary=()=>speed?prefill.value:decode?.value
 function sorts(preferred){
  const c=parallelism?.value
  const keys=c?[c,'each'+c.slice(1)]:[...(view!==2?[primary()]:[]),...(view!==0?[secondary()]:[]),...(speed?['ttft']:Object.keys(col).filter(k=>!['accuracy',...dec].includes(k)))]
  order.innerHTML=keys.map(k=>option([k,t('정렬 · ','Sort · ')+col[k]])).join('')
  if(keys.includes(preferred))order.value=preferred
  descending=higherWins(order.value)
 }
 sorts(actions.section||leaders?'accuracy':saved.sort)
 if(!actions.section&&!leaders&&saved.sort===order.value)descending=saved.descending
 groupToggle.onclick=()=>{combined=!combined;show()}
 el('.rkMetrics').onclick=e=>{
  const b=e.target.closest('[data-view]')
  if(!b)return
  if(speed)parallelism.value=''
  view=Number(b.dataset.view);sorts();show()
 }
 for(const sel of [decode,prefill,parallelism].filter(Boolean))sel.onchange=()=>{
  sorts(sel===parallelism?null:sel.value);show()
 }
 order.onchange=()=>{sorts(order.value);show()}
 function show(){
  serial++;busy=false;panel.replaceChildren()
  const raw=norm(query.value),login=raw.startsWith('@')?raw.slice(1):user.value
  const words=(raw.startsWith('@')?'':raw).split(/\s+/).map(w=>[w,searchKey(w)]),k=order.value,level=el('#filterLevel').value
  const lo=min.value===''?0:min.valueAsNumber,hi=max.value===''?Infinity:max.valueAsNumber
  const invalid=!min.validity.valid||!max.validity.valid||lo>hi
  const c=parallelism?.value
  const second=c?(k===c?'each'+c.slice(1):c):view===1?(k===primary()?secondary():k===secondary()?primary():null):null
  saved.filters={search:query.value,path:selected.path,combined,
   values:[user,...allFilters].map(control=>[control.id,control.value])}
  if(!actions.section)Object.assign(saved,{view,dec:decode.value,pre:prefill?.value,cc:c,sort:k,descending})
  if(decode)decode.hidden=!!c||view===(speed?2:0)
  if(prefill)prefill.hidden=!!c||view===0
  el('#reverse').textContent=descending?'↓':'↑'
  el('#reverse').title=descending?t('내림차순','Descending'):t('오름차순','Ascending')
  for(const b of host.querySelectorAll('[data-view]'))b.setAttribute('aria-pressed',String(!c&&Number(b.dataset.view)===view))
  el('.rkBasis').textContent=leaders&&k==='accuracy'&&records.length
   ?t('정답 수 / ','Correct / ')+records[0].total+t('문항',' questions')
   :c?col[k]:[k,second].includes('outputRate')?t('합산 출력은 동시 요청 포함','Total output includes concurrent requests'):''
  const match=(sel,v)=>!el(sel).value||el(sel).value===v
  const activeEnv=environmentKeys.filter((_,i)=>envControls[i].value)
  const advanced=specKeys.filter(key=>!environmentKeys.includes(key)&&el('#filter'+key).value)
  const pool=selected.rows.filter(r=>{
   const p=r.header.profile
   const gb=Number(size(p).toFixed(2))
   if(login&&norm(r.user)!==login)return false
   if(invalid||((min.value||max.value)&&!(gb>=lo&&gb<=hi)))return false
   const text=norm([model(p),p.name,modelParts(p).family,p.draft,p.engine,p.hardware?.gpu,...Object.values(equipment.get(r)),p.hardware?.os,p.file?.sha,r.user,schedule(r.header.settings)].join(' '))
   const compact=searchKey(text)
   return (level==='review'?r.flags.length:!r.flags.length&&(!level||badges.get(r.key)===level))&&words.every(([w,q])=>text.includes(w)||(q&&compact.includes(q)))&&match('#filterMode',mode(r.header))&&match('#filterSchedule',schedule(r.header.settings))&&advanced.every(key=>match('#filter'+key,facet(r,key)))
  })
  const rows=pool.filter(r=>activeEnv.every(key=>match('#filter'+key,facet(r,key))))
  const upper=selected===root||rows.length>1
  groupToggle.hidden=!upper
  groupToggle.setAttribute('aria-pressed',String(combined))
  groupToggle.textContent=combined?t('모델별 1위','Model leaders'):t('개별 기록','Individual runs')
  const combine=combined&&upper
  companionKey=second
  const tieKey=second||(k==='accuracy'?decode?.value:k==='avg'?'p16':null)
  const {ordered,groups:variants,leaders:topRuns}=rankedRuns(rows,k,tieKey)
  updatePresets()
  candidates=display(ordered)
  current=display(combine?topRuns:placed(ordered,k)).map(({run,place})=>({
   ...run,place,children:combine?variants.get(familyId(run)):[run]
  }))
  const narrowed=!!(raw||login||selected!==root||allFilters.some(control=>control.value))
  const scopeLabel=narrowed?t('조건 내 순위','Filtered rank'):t('전체 순위','Overall rank')
  if(narrowed&&level!=='review'&&(overall?.metric!==k||overall.secondary!==tieKey)){
   overall={metric:k,secondary:tieKey,places:modelPlaces(ok,k,tieKey)}
  }
  const missingKeys=activeEnv.filter(key=>!unavailable.some(([v])=>v===el('#filter'+key).value))
  const forCoverage=activeEnv.length?missingKeys:environmentKeys
  const eligible=pool.filter(r=>measured(r,k))
  const missing=eligible.filter(r=>forCoverage.some(key=>!equipment.get(r)[key])).length
  el('.rkScope').textContent=scopeLabel+' · '+col[k]+' · '+(ordered.length===1?t('단독 기록','Only run'):t('기록 '+ordered.length+'건',ordered.length+' runs'))
  el('.rkCoverage').textContent=missing?t('환경 선택 전 정보 부족 '+missing+' / '+eligible.length,'Incomplete before filtering '+missing+' / '+eligible.length):''
  el('.rkCoverage').title=t('환경 선택 전, 해당 정보가 없는 측정 기록 수','Runs missing these fields before environment filtering')+' · '+forCoverage.map(key=>specs[key]).join(', ')
  const stats=el('#rkStatsUser')
  stats.hidden=!login
  if(login){
   const gpus=new Set(ordered.map(r=>equipment.get(r).GPU).filter(Boolean))
   stats.textContent='@'+login+' · '+t('기록 ','Runs ')+ordered.length+' · '+t('모델 ','Models ')+variants.size+' · GPU '+gpus.size+' ×'
   stats.title=[...gpus].join(' / ')
  }
  el('#rkModels span').textContent=selected.name||pick
  modelButton.title=selected.path.join(' / ')||all
  const peak=current.reduce((max,r)=>Math.max(max,value(r,k)||0),0)
  const body=current.map((r,i)=>{
   const p=r.header.profile,v=value(r,k),place=r.place
   const tier=narrowed&&ordered.length===1?'medium':cardTier(place),line=tier==='line'
   const owner='@'+r.user
   const {name:variantName,main,tag,bitsLabel}=modelParts(p)
   const name=combine?main:variantName
   const expandable=r.children.length>1
   const branch=t('기록 ','Runs ')+r.children.length+t('건','')
   const loopLabel=r.loops?t('반복 실패 ','Loops ')+r.loops:''
   const fields=equipment.get(r.children[0])
   const original=narrowed&&level!=='review'&&overall?.places.get(r.issue)
   const reference=original?(original.world?t('전체 #','Overall #')+original.world:t('전체 기준 모델 내 #','Series across all runs #')+original.local):''
   const info=speed?[tag,r.configLabel,fields.Draft]:[tag,mode(r.header),loopLabel,k==='size'?null:metric(r,'size'),k==='tokens'?null:metric(r,'tokens')]
   if(!speed&&(p.capture||r.header.settings?.extra?.reasoning_effort||r.header.settings?.extra?.chat_template_kwargs))info.splice(1,0,t('추론 ','Reasoning ')+reasoningLabel(r.header.settings,t,r.header.profile))
   if(name!==variantName)info.unshift(variantName.startsWith(name)?variantName.slice(name.length).replace(/^[- ·]+/,''):variantName)
   const companion=second?col[second]+' '+scoreText(r,second):''
   const caption=companion||(k==='accuracy'?counts(r):col[k])
   if(companion&&k==='accuracy')info.push(counts(r))
   const score=scoreText(r,k)
   const fraction=k==='accuracy'?v:peak?v/peak*100:0
   const small=k!=='accuracy'
   return `<article class="rkEntry" data-row="${i}" data-tier="${tier}">
    <div class="rkRow" data-branch="${expandable}">
    <b class="rkPlace" aria-label="${esc(scopeLabel+' #'+place)}" data-length="${String(place).length}">${place?'#'+place:'—'}</b>
    <div class="rkShield" aria-hidden="true">${emblem(p)}</div>
    <div class="rkName"><div class="rkTitle" data-long="${name.length>30}"><strong title="${esc(model(p))}">${esc(name)}</strong>${!line&&bitsLabel?'<b>'+esc(bitsLabel)+'</b>':''}</div>
    <div class="${line?'rkInline':'rkStats'}">${speed||line?'':scheduleTag(r.header.settings)}${info.filter(Boolean).map(x=>'<span>'+esc(x)+'</span>').join('')}</div>
    <div class="rkEnvironmentLine">${reference?'<b>'+esc(reference)+'</b> ':''}${esc(environmentText(fields,p,t))}</div>
    ${line?'':`<div class="rkGauge"><i style="width:${fraction||0}%"></i></div>`}</div>
    <div class="rkAccuracy${small?' compact':''}" aria-label="${esc(col[k]+' '+score)}" title="${esc(col[k]+' · '+score+' · '+counts(r))}"><b>${esc(score)}</b>${line&&!companion&&!leaders?'':'<span>'+esc(caption)+'</span>'}</div>
    <div class="rkGo">
     <button class="rkOwner" data-user="${esc(norm(r.user))}" title="${esc(t('기여자별 기록','Contributor runs')+' · '+owner)}">${person}<span>${esc(owner)}</span></button>
     <button class="rkSettings" aria-expanded="false" title="${settingsLabel}" aria-label="${settingsLabel}">${line?gear:sliders+settingsLabel+down}</button>
     ${expandable?`<button class="rkVariants" aria-expanded="false">${branch}${down}</button>`:pickButton(r.issue,line)+'<button class="rkBench">'+bench+'</button>'}
    </div></div>
    <section class="rkDetails" hidden></section></article>`
  }).join('')
  el('#rkList').innerHTML=body||'<p class="rkEmpty">'+(invalid?t('최소·최대 용량을 확인하세요.','Check the size range.'):records.length?t('조건에 맞는 모델이 없습니다.','No matching models.'):t('등록된 모델이 없습니다.','No models yet.'))+'</p>'
  if(combine)for(const row of host.querySelectorAll('[data-row]')){
   const item=current[+row.dataset.row]
   if(item.children.length>1&&expanded.has(familyId(item)))details(row,row.querySelector('.rkVariants'),item.children)
  }
  const num=[...filters.querySelectorAll('select:not(#sortBy),input')].filter(s=>s.value).length
  el('#rkToggle span').textContent=t('상세 필터','More filters')+(num?' · '+num:'')
  comparisonLabel()
 }

 const cache=new Map()
 async function load(r){
  if(cache.has(r.issue))return cache.get(r.issue)
  const g=await read(r.gist+'/'+r.rev),run=await unpack(g.files,r.sha)
  const checked=await validate(run)
  if(checked.fingerprint!==r.fingerprint||stable(run.header)!==stable(r.header)||checked.correct!==(r.full??r).correct||checked.tokens!==(r.full??r).tokens||(actions.section&&checked.areas[actions.section.index]!==r.correct))
   throw Error(t('랭킹과 기록이 일치하지 않습니다.','Result does not match ranking.'))
  const entry={record:r.full??r,run}
  cache.set(r.issue,entry)
  return entry
 }
 async function open(chosen){
  if(speed){
   panel.innerHTML='<div class="rkDetailHead"><strong>'+t('성능 결과','Performance results')+'</strong><button type="button">×</button></div>'+speed.view(chosen)
   panel.querySelector('button').onclick=()=>panel.replaceChildren()
   panel.scrollIntoView({block:'nearest'})
   return
  }
  if(busy)return
  const id=++serial
  busy=true;comparisonLabel()
  panel.textContent=t('문항별 기록을 확인하고 있습니다…','Checking question results…')
  try{
   const entries=[]
   for(const r of chosen){
    entries.push(await load(r))
    if(id!==serial||!host.isConnected||(host.closest('dialog')&&!host.closest('dialog').open))return
   }
   await actions.openBoard(entries,()=>id===serial&&(!host.closest('dialog')||host.closest('dialog').open))
   panel.textContent=''
  }catch(e){
   if(id===serial)panel.textContent=t('기록을 열지 못했습니다. ','Could not open the run. ')+String(e)
  }finally{if(id===serial){busy=false;comparisonLabel()}}
 }
 const byIssue=new Map(records.map(r=>[r.issue,r]))

 function publicSettings(r){
  if(speed)return speed.settings(r)
  const {header:h}=r,p=h.profile,s=h.settings||{},x=s.extra||{}
  const yes=b=>b==null?null:b?t('켜짐','On'):t('꺼짐','Off')
  const block=(name,pairs)=>'<section><h4>'+name+'</h4><dl>'+pairs.filter(([,v])=>v!=null&&v!=='').map(([label,v])=>'<div><dt>'+esc(label)+'</dt><dd>'+esc(v)+'</dd></div>').join('')+'</dl></section>'
  return '<div class="rkFacts">'+
   block(t('벤치마크','Benchmark'),[
    [t('평가 모드','Mode'),mode(h)],[t('앱 버전','Version'),legacy(h)||'v'+h.app],
    [t('요청 방식','Request schedule'),schedule(s)],
    ...['outputRate','decode','inputRate','prefill'].map(key=>[col[key],metric(r,key)||'—']),
    [t('토큰 한도','Max tokens'),fmt(x.max_completion_tokens??s.max_tokens,0)],
    [t('시작 시드','Base seed'),x.seed===false||x.seed===null?t('미전송','Not sent'):s.seed]
   ])+block(t('샘플링','Sampling'),[
    [t('온도','Temperature'),s.temperature],['Top P',s.top_p],['Top K',x.top_k],['Min P',x.min_p],
    ...inferenceFields(s,p,t,r),
    [t('반복 페널티','Repeat penalty'),x.repetition_penalty??x.repeat_penalty],
    [t('빈도 페널티','Frequency penalty'),x.frequency_penalty],[t('존재 페널티','Presence penalty'),x.presence_penalty],
    [t('스트리밍','Streaming'),yes(x.stream)]
   ])+block(t('실행 환경','Environment'),environmentFields(p,t))
 }
 function runLine(r,place,only){
  const p=r.header.profile,k=order.value
  const badge=!only&&place<=3?place:'line'
  const issue=speed?r.original:r.issue
  const fields=equipment.get(r)
  const meta=speed?[r.configLabel,fields.Draft,r.date]:[mode(r.header)]
  meta.push(environmentText(fields,p,t))
  if(!speed)meta.unshift(t('추론 ','Reasoning ')+reasoningLabel(r.header.settings,t,r.header.profile))
  if(issue)meta.unshift(t('제출 #','Submission #')+issue)
  const caption=companionKey?col[companionKey]+' '+scoreText(r,companionKey):k==='accuracy'?counts(r):col[k]
  return `<div class="rkRun" data-issue="${r.issue}" data-medal="${badge}">
   <div class="rkRunHead">
    <b class="rkPosition">#${place}</b>
    <div class="rkRunName"><strong>${esc(model(p))}</strong>
     <small><button data-user="${esc(norm(r.user))}">@${esc(r.user)}</button> ${speed?'':scheduleTag(r.header.settings)} ${meta.filter(Boolean).map(x=>'<span>'+esc(x)+'</span>').join(' · ')}</small>
    </div>
    <div class="rkRunScore"><strong>${esc(scoreText(r,k))}</strong><small>${esc(caption)}</small></div>
    <button class="rkConfig" aria-expanded="false">${settingsLabel}${down}</button>
    ${pickButton(r.issue,false)}<button class="rkBench">${bench}</button>
   </div><div class="rkConfigBox" hidden></div></div>`
 }
 function standings(box,group,axis=''){
  const id=familyId(group[0]),k=order.value
  const axes=[['',t('전체 기록','All runs')],['model',t('모델별','Variants')],['OS',t('OS별','OS')],['GPU',t('GPU별','GPU')],['Engine',t('엔진별','Engines')],['Quant',t('양자화별','Quantization')]]
  if(!axes.some(([key])=>key===axis))axis=''
  expanded.set(id,axis)
  const tabs=axes.map(([key,label])=>'<button data-axis="'+key+'" aria-pressed="'+(key===axis)+'">'+label+'</button>').join('')
  const branches=Map.groupBy(group,r=>baseId(r.header.profile))
  const sameBase=new Set(group.map(r=>modelKey(modelParts(r.header.profile).base))).size===1
  const variant=list=>{
   const {name,edition,base,main}=modelParts(list[0].header.profile)
   const detail=sameBase?'':base===main?t('크기 미표기','Size unspecified'):base.startsWith(main)?base.slice(main.length).replace(/^[- ·]+/,''):base
   return [detail,edition||t('원본','Original')].filter(Boolean).join(' · ')||name
  }
  const averages=speed?[]:[...branches.values()].flatMap(list=>{
   const avg=highestBitAverage(list)
   return avg?[esc(variant(list))+' · '+avg.bits+t('비트 ','-bit ')+pct(avg.accuracy)]:[]
  })
  const lines=list=>display(placed(list,k)).map(({run,place})=>runLine(run,place,list.length===1)).join('')
  let content
  if(!axis)content=lines(group)
  else{
   const groups=axis==='model'?branches:Map.groupBy(group,r=>facet(r,axis))
   content=display([...groups]).map(([key,list])=>{
    const best=list[0],p=best.header.profile,fields=equipment.get(best)
    const title=axis==='model'?variant(list):unavailable.find(([v])=>v===key)?.[1]||key
    const summary=[axis==='model'?'':modelParts(p).name,axis==='Quant'?'':fields.Quant,
     environmentText(fields,p,t),speed?best.configLabel:mode(best.header)].filter(Boolean).join(' · ')
    const count=list.length===1?t('단독 기록','Only run'):t(list.length+'건',list.length+' runs')
    return `<details class="rkBucket"><summary>
     <span><strong>${esc(title)}</strong> <small>${count}</small></span>
     <span class="rkBest">${t('최고','Best')} <b>${esc(scoreText(best,k))}</b>${down}</span>
     <span class="rkWinner">${esc(summary)}</span></summary>
     <div class="rkBucketRuns">${lines(list)}</div></details>`
   }).join('')
  }
  box.innerHTML=`<div class="rkDetailHead"><strong>${esc(modelParts(group[0].header.profile).main)} · ${t('모델 내 순위','Series rank')} <small>${esc(col[k])} ${descending?'↓':'↑'} · ${t(group.length+'건',group.length+' runs')}</small></strong><button class="rkDismiss" aria-label="${t('닫기','Close')}">×</button></div>
   <div class="rkSubNav" role="group" aria-label="${t('기록 분류','Group runs by')}">${tabs}</div>
   <div class="rkStandings">${content}</div>
   ${!axis&&averages.length?'<div class="rkAverages">'+t('최고 비트 평균 정답률','Highest-bit mean accuracy')+'　'+averages.join('　 /　')+'</div>':''}`
 }
 function details(row,button,group){
  const box=row.querySelector('.rkDetails'),id=familyId(group[0])
  const close=button.getAttribute('aria-expanded')==='true'
  for(const btn of row.querySelectorAll('.rkGo [aria-expanded]'))btn.setAttribute('aria-expanded',String(btn===button&&!close))
  box.hidden=close;box.replaceChildren()
  if(close||button.matches('.rkSettings'))expanded.delete(id)
  if(close)return
  if(button.matches('.rkVariants'))standings(box,group,expanded.get(id))
  else box.innerHTML='<div class="rkDetailHead"><strong>'+settingsLabel+' · '+esc(model(group[0].header.profile))+'</strong><button class="rkDismiss" aria-label="'+t('닫기','Close')+'">×</button></div>'+publicSettings(group[0])
 }
 function toggleRun(record){
  if(!record||busy)return
  const id=record.issue
  if(comparison.has(id))comparison.delete(id)
  else comparison.set(id,record)
  for(const btn of host.querySelectorAll('[data-pick="'+id+'"]')){
   const focused=btn===document.activeElement
   const parent=btn.parentElement
   btn.outerHTML=pickButton(id,!!btn.closest('[data-tier="line"] .rkGo'))
   if(focused)parent.querySelector('.rkPick').focus({preventScroll:true})
  }
  comparisonLabel()
 }
 el('#rkChosen').onclick=e=>{
  const btn=e.target.closest('[data-remove]')
  if(btn)toggleRun(byIssue.get(+btn.dataset.remove))
 }
 el('#rkList').onclick=e=>{
  const btn=e.target.closest('button')||e.target.closest('.rkRow')?.querySelector('.rkVariants')
  if(!btn)return
  const row=btn.closest('[data-row]'),r=current[+row.dataset.row]
  const run=btn.closest('.rkRun'),record=run&&byIssue.get(Number(run.dataset.issue))
  if(btn.hasAttribute('data-axis')){
   const box=row.querySelector('.rkDetails')
   standings(box,r.children,btn.dataset.axis)
   box.querySelector('[aria-pressed=true][data-axis]')?.focus({preventScroll:true})
  }else if(btn.dataset.user){
   user.value=btn.dataset.user;query.value='';show()
   el('.rkSummary').scrollIntoView({block:'nearest'})
  }else if(btn.matches('.rkBench'))void open([record||r.children[0]])
  else if(btn.matches('.rkVariants'))details(row,btn,r.children)
  else if(btn.matches('.rkPick')){
   toggleRun(byIssue.get(+btn.dataset.pick))
  }else if(btn.matches('.rkSettings'))details(row,btn,r.children)
  else if(btn.matches('.rkDismiss')){
   const trigger=row.querySelector('.rkGo [aria-expanded=true]')
   details(row,trigger,r.children);trigger.focus()
  }else if(btn.matches('.rkConfig')){
   const box=run.querySelector('.rkConfigBox')
   if(box.hidden&&!box.hasChildNodes())box.innerHTML=publicSettings(record)
   box.hidden=!box.hidden
   btn.setAttribute('aria-expanded',String(!box.hidden))
  }
 }
 watch.onclick=()=>{
  if(comparison.size<2){pickerOpen(true);return}
  pickerOpen(false);void open([...comparison.values()])
 }
 el('#rkStatsUser').onclick=()=>{user.value=query.value='';show()}
 user.onchange=()=>{if(query.value.trim().startsWith('@'))query.value='';show()}
 el('#rkToggle').onclick=()=>{filters.hidden=!filters.hidden;el('#rkToggle').setAttribute('aria-expanded',String(!filters.hidden))}
 el('#reverse').onclick=()=>{descending=!descending;show()}
 el('#clearSize').onclick=()=>{min.value=max.value='';show()}
 el('#rkReset').onclick=()=>{
  comparison.clear();expanded.clear()
  allFilters.forEach(s=>s.value='')
  message('')
  query.value=min.value=max.value=''
  pickerOpen(false)
  user.value=''
  view=actions.section||leaders?0:1
  if(decode)decode.value=dec[0]
  if(speed){prefill.value='p16';parallelism.value=''}
  sorts()
  descending=true
  combined=true
  selected=root
  closed.clear()
  for(const node of root.children.values())delete node.visited
  menuOpen(false)
  menu.scrollTop=0
  filters.hidden=true
  el('#rkToggle').setAttribute('aria-expanded','false')
  tree()
  show()
 }
 for(const control of [query,...allFilters])control.oninput=()=>{if(envControls.includes(control))message('');show()}
 tree();show()
 }catch(e){host.textContent=t('랭킹을 불러오지 못했습니다.','Could not load rankings.')+' '+String(e)}
}

export {cardTier,emblem,icon}
