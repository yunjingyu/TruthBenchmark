import {lengthGauge} from './lengthGauge'
import {esc as h,icon,t,ko} from './ui'
import {rate,summary,title,mean,Result,Reply,Row,settings,tasks,isPrefill,promptProgress} from './performanceRun'
import './performance.css'

const num=(n?:number,d=1)=>n!=null&&Number.isFinite(n)?n.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}):'—'
const pct=(n:number)=>Math.min(100,Math.max(0,n*100))+'%'
const bar=(v:number)=>'<i class="pfbar"><i style="width:'+pct(v)+'"></i></i>'
const join=(items:any[])=>items.filter(x=>x!=null&&x!=='').map(h).join(' &nbsp;·&nbsp; ')
export const row=(r:Result,k:string)=>r.rows.find(x=>x.key===k)
export const engineLabel=(r:Result)=>[r.profile.engine,r.profile.version].filter(Boolean).join(' ')
export function spark(a?:Reply){
 const arr=(a?.trace||[]).filter(x=>x.speed!=null&&x.speed>0)
 if(arr.length<2)return '<div class="pfmissing">'+t('속도 표본 대기','No speed samples')+'</div>'
 const max=Math.max(...arr.map(x=>x.speed!))*1.12
 const points=arr.map(x=>[Math.round(x.ms/Math.max(1,arr.at(-1)!.ms)*600),Math.round(76-x.speed!/max*72)].join(','))
 return '<svg viewBox="0 0 600 80" preserveAspectRatio="none"><path d="M0 10H600M0 40H600M0 70H600" stroke="#495660" stroke-dasharray="4 4"/><polygon points="0,80 '+points.join(' ')+' 600,80" fill="#12d6ad1d"/><polyline fill="none" stroke="#32e2be" stroke-width="2.5" vector-effect="non-scaling-stroke" points="'+points.join(' ')+'"/></svg>'
}
function head(r:Result){
 const p=r.profile,w=p.hardware||{},m=p.system?.memory?.[0],ram=w.ram||p.ram
 const gpu=w.gpu?.replace(/NVIDIA GeForce |NVIDIA /g,'')
 const cpu=(w.cpu||p.cpu)?.replace(/AMD |Intel\(R\) | \d+-Core Processor.*/g,'')
 return '<div class="pfmodel"><strong>'+h(r.label||r.model)+'</strong><b>'+h(!p.name||p.name==='Unnamed model'||r.label===p.name?'':p.name)+'</b><small>'+join([p.quant,p.bpw&&num(+p.bpw,2)+' bpw',p.sizeBytes&&num(p.sizeBytes/1e9,2)+' GB'])+'</small><span></span><button data-pf="rename">'+icon('NotebookText')+t('이름 변경','Rename')+'</button><button data-pf="configure">'+icon('Settings2')+t('실행 설정','Settings')+'</button><em>'+h(r.state==='running'?t('측정 중','Running')+' '+title(r.rows.at(-1)?.key||'conv'):r.state==='done'?t('측정 완료','Complete'):t('일부 완료','Partial'))+'</em></div>'+
 '<div class="pfenv">'+join([gpu||(!r.local?t('원격 서버','Remote server'):null),cpu,m?.speed&&(({34:'DDR5',26:'DDR4'} as Record<number,string>)[m.type]||'RAM')+'-'+m.speed,ram&&Math.round(ram/(ram>100000?1073741824:1))+' GB',w.os||p.os,engineLabel(r),p.upstreamVersion?'Basalt '+p.upstreamVersion:null,p.releaseId,p.draft,p.kv&&p.kv+' KV',p.context&&p.context+' ctx'])+'</div>'
}
const active=(r:Result)=>r.rows.find(x=>!x.done)
function chat(r:Result){
 const c=row(r,'chat'),a=c?.answers[0]
 const chars=Array.from(a?.text||'').length

 return '<section class="pfchat"><div class="pftitle"><b>Real Chat &nbsp; #001</b><strong>Navier–Stokes Equations</strong><span></span><button data-answer="chat">'+t('답변 보기','Answer')+icon('ChevronDown')+'</button></div>'+
 '<div class="pftrend"><strong>'+num(rate(c))+' <small>tok/s</small></strong>'+spark(a)+'<div>'+t('생성 토큰','Tokens')+'<strong>'+num(a?.tokens,0)+'</strong></div></div>'+
 lengthGauge(chars,!!c&&!c.done,ko)+'</section>'
}
export function groups(r:Result){
 const keys=r.plan.keys
 return [keys.filter(k=>k in tasks||k==='sustain'),keys.filter(k=>/^p\d/.test(k)),keys.filter(k=>/^c\d/.test(k))]
}
export const titles=()=>[t('작업별 디코드','Decode'),t('장문 프리필','Prefill'),t('동시 요청','Concurrency')]
const palette=['#b7ea71','#5bceff','#c499ef','#ffbc70']
function acceptance(x?:Row){
 const m=x?.answers[0]?.more
 const a=m?.draft_accepted,n=m?.draft_proposed
 return !x?.done||x.error||a==null||!n||a<0||a>n?'—':num(100*a/n,2)+'%'
}
// Live estimates belong to the chart only. Keep saved throughput based on wall time.
export function chartRate(x?:Row){
 if(x&&!x.done&&x.key==='sustain')return x.answers.at(-1)?.decode_tps
 if(!x||x.done||!/^c\d+$/.test(x.key))return rate(x)
 const pending=x.answers.filter(a=>a.end==null)
 if(x.answers.length!==Number(x.key.slice(1))||!pending.length||pending.some(a=>a.decode_tps==null))return
 return pending.reduce((sum,a)=>sum+a.decode_tps!,0)
}
function charts(r:Result){
 const display=groups(r).map((ks,i)=>i===0?ks:Array.from(new Set([...ks,...(i===1?['p16','p32','p64','p128']:['c1','c2','c4','c8'])])).sort((a,b)=>+a.slice(1)-+b.slice(1)))
 return '<div class="pfcharts">'+display.map((keys,i)=>{
  if(!keys.length)return ''
  const max=Math.max(1,...keys.map(k=>chartRate(row(r,k))||0))
  return '<section style="--tone:'+palette[i]+'"><div class="pftitle">'+titles()[i]+'<span></span><small>tok/s</small></div><div class="pfrows">'+
  (i===2?'<div class="pflegend">'+t('동시','N')+'<span></span>'+t('합산','Total')+'　'+t('요청당','Each')+'</div>':'')+
  keys.map(k=>{
   const x=row(r,k),v=chartRate(x)
   const per=v!=null?v/Number(k.slice(1)):undefined

   return '<div class="pfmetric'+(!r.plan.keys.includes(k)?' inactive':'')+'">'+title(k)+bar((v||0)/max)+'<strong>'+(x?.error?'⚠':x&&!x.done&&v==null?'…':num(v))+'</strong>'+(i===2?'<strong>'+num(per)+'</strong>':'')+'</div>'
  }).join('')+'</div></section>'
 }).join('')+'</div>'
}
export function single(r:Result,measuring=false){
 const s=summary(r),x=active(r)
 const live=x&&(measuring||x.key in tasks)?x:undefined
 const prefill=live&&isPrefill(live.key)
 const progress=prefill&&live.answers.length?promptProgress.get(live.answers[0]):undefined
 const v=live?chartRate(live):s.avg
 const hi=prefill?Math.max(1,...r.rows.filter(y=>isPrefill(y.key)).map(y=>rate(y)||0)):
  Math.max(1,s.peak||0,...r.rows.filter(y=>y.key in tasks).map(y=>rate(y)||0),v||0)
 const label=!live?t('평균 디코드','Mean decode'):prefill?t('실시간 프리필','Live prefill')+' · '+title(live.key)+(progress==null?'':' · '+num(100*progress,0)+'%'):
  /^c\d+$/.test(live.key)?t('실시간 합산 디코드','Live total decode'):t('실시간 디코드','Live decode')
 const waiting=measuring&&live&&v==null&&progress==null
 const meter=waiting?'<i class="pfbar pfwaiting" style="--phase:-'+(performance.now()%1400)+'ms"><i></i></i>':bar(progress??((v||0)/hi))
 const current=x??row(r,'chat')??r.rows[0]
 const task=current?.key??r.plan.keys[0]??'conv'
 const cfg=current?.config??settings(task,r.plan),z=cfg.extra||{}
 const keys=r.plan.keys
 const panel=keys.includes('chat')?chat(r):''
 return head(r)+'<section class="pfhero"><div><b>'+label+'</b><strong>'+num(v)+' <small>tok/s</small></strong>'+meter+'</div>'+
 [[t('최고 3초','Peak 3s'),num(s.peak),'tok/s'],[t('첫 토큰','TTFT'),num(s.first,0),'ms'],[t('생성 토큰','Tokens'),num(s.total,0),'']].map(([l,n,u])=>'<div><b>'+l+'</b><strong>'+n+'</strong><small>'+u+'</small></div>').join('')+'</section>'+
 panel+charts(r)+'<section class="pffoot">'+h(r.profile.draft||'')+' '+t('초안 수락률','Draft acceptance')+'' +keys.filter(k=>k in tasks).map(k=>'<small>'+title(k)+' <b>'+acceptance(row(r,k))+'</b></small>').join('')+'<span></span><small>'+join([task==='chat'?'Real Chat':title(task),'T '+cfg.temperature,'Top-P '+cfg.top_p,z.top_k!=null?'Top-K '+z.top_k:null,z.min_p!=null?'Min-P '+z.min_p:null,z.reasoning_effort?t('추론 ','Effort ')+z.reasoning_effort:null,'Seed '+cfg.seed,r.plan.custom?t('사용자 설정','Custom'):null])+'</small></section>'
}

export function compare(rs:Result[],tab:number){
 const ss=rs.map(summary)
 const max=Math.max(1,...ss.map(x=>x.avg||0))
 const names=rs.map((r,i)=>'<b style="color:'+palette[i%palette.length]+'">'+h(r.label)+'</b>')
 const headers=[...titles(),t('속도 추이','Trace')]
 const keys=Array.from(new Set(rs.flatMap(r=>groups(r)[tab]||[])))
 return '<div class="pfmodel"><strong>'+t('결과 비교','Compare results')+'</strong><span></span><button data-pf="back">'+t('단일 보기','Single model')+'</button></div>'+
 '<section class="pfcompare">'+rs.map((r,i)=>{
  const s=ss[i]
  return '<div style="--tone:'+palette[i%palette.length]+'"><button data-record="'+i+'">'+names[i]+'<small>'+h(engineLabel(r))+' · '+new Date(r.created).toLocaleDateString()+'</small></button><div>'+t('평균 디코드','Mean decode')+'　<b>'+num(s.avg)+' tok/s</b>'+bar((s.avg||0)/max)+'</div><div>'+t('최고 3초','Peak 3s')+'<strong>'+num(s.peak)+'</strong></div><div>TTFT<strong>'+num(s.first,0)+' ms</strong></div><div>'+h(r.profile.draft||'')+'</div></div>'
 }).join('')+'</section><section class="pftable"><div class="pftabs">'+headers.map((l,i)=>'<button class="'+(tab===i?'on':'')+'" data-tab="'+i+'">'+l+'</button>').join('')+'</div>'+
 '<div class="pfgrid" style="--n:'+rs.length+'"><b>tok/s'+(tab===0?' · '+t('수락률','Acceptance'):'')+'</b>'+names.join('')+
 (tab===3?['chat','conv','struct','prose'].filter(k=>rs.some(r=>row(r,k))):keys).map(k=>{
 const vals=rs.map(r=>rate(row(r,k)))
 const hi=Math.max(1,...vals.map(v=>v||0))
 return '<small>'+title(k)+'</small>'+rs.map((r,i)=>'<div class="pfcell">'+(tab===3?spark(row(r,k)?.answers[0]):bar((vals[i]||0)/hi)+num(vals[i])+(tab===0&&k in tasks?' · '+acceptance(row(r,k)):''))+'</div>').join('')
 }).join('')+'</div></section>'
}
