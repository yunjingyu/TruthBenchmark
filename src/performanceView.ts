import {esc as h,icon,t} from './ui'
import {rate,summary,title,mean,Result,Reply,Row,settings,tasks} from './performanceRun'
import './performance.css'

const num=(n?:number,d=1)=>n!=null&&Number.isFinite(n)?n.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}):'—'
const pct=(n:number)=>Math.min(100,Math.max(0,n*100))+'%'
const bar=(v:number)=>'<i class="pfbar"><i style="width:'+pct(v)+'"></i></i>'
const join=(items:any[])=>items.filter(x=>x!=null&&x!=='').map(h).join(' &nbsp;·&nbsp; ')
export const row=(r:Result,k:string)=>r.rows.find(x=>x.key===k)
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
 return '<div class="pfmodel"><strong>'+h(p.name||r.model)+'</strong><b>'+h(r.label===p.name?'':r.label)+'</b><small>'+join([p.quant,p.bpw&&num(+p.bpw,2)+' bpw',p.sizeBytes&&num(p.sizeBytes/1e9,2)+' GB'])+'</small><span></span><button data-pf="details">'+icon('Settings2')+t('실행 설정','Settings')+'</button><em>'+h(r.state==='running'?t('측정 중','Running')+' '+title(r.rows.at(-1)?.key||'conv'):r.state==='done'?t('측정 완료','Complete'):t('일부 완료','Partial'))+'</em></div>'+
 '<div class="pfenv" data-pf="details">'+join([gpu||(!r.local?t('원격 서버','Remote server'):null),cpu,m?.speed&&(({34:'DDR5',26:'DDR4'} as Record<number,string>)[m.type]||'RAM')+'-'+m.speed,ram&&Math.round(ram/(ram>100000?1073741824:1))+' GB',w.os||p.os,p.engine,p.version,p.draft,p.kv&&p.kv+' KV',p.context&&p.context+' ctx'])+'</div>'
}
const active=(r:Result)=>r.rows.find(x=>!x.done)
function chat(r:Result){
 const c=row(r,'chat'),a=c?.answers[0]
 const chars=Array.from(a?.text||'').length
 const percent=Math.min(100,Math.floor(chars/50))
 return '<section class="pfchat"><div class="pftitle"><b>Real Chat &nbsp; #001</b><strong>Navier–Stokes Equations</strong><span></span><button data-answer="chat">'+t('답변 보기','Answer')+icon('ChevronDown')+'</button></div>'+
 '<div class="pftrend"><strong>'+num(rate(c))+' <small>tok/s</small></strong>'+spark(a)+'<div>'+t('생성 토큰','Tokens')+'<strong>'+num(a?.tokens,0)+'</strong></div></div>'+
 '<div class="pfprogress"><small>'+t('목표 글자 수','Characters')+'　'+num(chars,0)+' / 5,000</small><div class="pfled '+(c&&!c.done?'pulse':'')+'">'+Array.from({length:100},(_,i)=>'<i class="'+(i<percent?'lit':i===percent&&c&&!c.done?'cursor':'')+'"></i>').join('')+'</div><b>'+percent+'%</b></div></section>'
}
export function groups(r:Result){
 const keys=r.plan.keys
 return [keys.filter(k=>k in tasks||k==='sustain'),keys.filter(k=>/^p\d/.test(k)),keys.filter(k=>/^c\d/.test(k))]
}
export const titles=()=>[t('작업별 디코드','Decode'),t('장문 프리필','Prefill'),t('동시 요청','Concurrency')]
const palette=['#b7ea71','#5bceff','#c499ef','#ffbc70']
function charts(r:Result){
 const display=groups(r).map((ks,i)=>i===0?ks:Array.from(new Set([...ks,...(i===1?['p16','p32','p64','p128']:['c1','c2','c4','c8'])])).sort((a,b)=>+a.slice(1)-+b.slice(1)))
 return '<div class="pfcharts">'+display.map((keys,i)=>{
  if(!keys.length)return ''
  const max=Math.max(1,...keys.map(k=>rate(row(r,k))||0))
  return '<section style="--tone:'+palette[i]+'"><div class="pftitle">'+titles()[i]+'<span></span><small>tok/s</small></div><div class="pfrows">'+
  (i===2?'<div class="pflegend">'+t('동시','N')+'<span></span>'+t('합산','Total')+'　'+t('요청당','Each')+'</div>':'')+
  keys.map(k=>{
   const x=row(r,k),v=rate(x)
   const per=v!=null?v/Number(k.slice(1)):undefined
   const hint=!r.plan.keys.includes(k)?t('미선택','Not selected'):x?.error||[x?.answers[0]?.prompt_tokens,x?.answers[0]?.source].filter(Boolean).join(' · ')
   return '<button '+(!r.plan.keys.includes(k)?'disabled ':'')+'title="'+h(hint)+'" class="pfmetric" data-answer="'+k+'">'+title(k)+bar((v||0)/max)+'<strong>'+(x?.error?'⚠':x&&!x.done&&v==null?'…':num(v))+'</strong>'+(i===2?'<strong>'+num(per)+'</strong>':'')+'</button>'
  }).join('')+'</div></section>'
 }).join('')+'</div>'
}
export function single(r:Result){
 const s=summary(r),x=active(r)
 const live=x&&x.key in tasks?rate(x):undefined
 const v=live??s.avg
 const hi=Math.max(1,s.peak||0,...r.rows.filter(y=>y.key in tasks).map(y=>rate(y)||0),v||0)
 const cfg=row(r,'chat')?.config||x?.config||r.rows[0]?.config||settings('conv',r.plan),z=cfg.extra||{}
 const keys=r.plan.keys
 const slot=x&&(/^c\d/.test(x.key)||x.key==='sustain')
 const panel=slot?'<section class="pfslots"><div class="pftitle">'+title(x.key)+' · '+t('요청별 디코드','Per request')+'<span></span><button data-answer="'+x.key+'">'+t('답변 보기','Answers')+'</button></div><div>'+x.answers.slice(-16).map((a,j)=>'<button data-answer="'+x.key+'" data-index="'+(j+Math.max(0,x.answers.length-16))+'">#'+(j+1)+'　'+num(a.decode_tps)+' tok/s</button>').join('')+'</div></section>':keys.includes('chat')?chat(r):''
 return head(r)+'<section class="pfhero"><div><b>'+(live!=null?t('실시간 디코드','Live decode'):t('평균 디코드','Mean decode'))+'</b><strong>'+num(v)+' <small>tok/s</small></strong>'+bar((v||0)/hi)+'</div>'+
 [[t('최고 3초','Peak 3s'),num(s.peak),'tok/s'],[t('첫 토큰','TTFT'),num(s.first,0),'ms'],[t('생성 토큰','Tokens'),num(s.total,0),'']].map(([l,n,u])=>'<div><b>'+l+'</b><strong>'+n+'</strong><small>'+u+'</small></div>').join('')+'</section>'+
 panel+charts(r)+'<section class="pffoot">'+t('초안 수락률','Acceptance')+'<b>'+num(s.acceptance,2)+(s.acceptance==null?'':'%')+'</b><span></span><small>'+join([keys.includes('chat')?'Real Chat':null,'T '+cfg.temperature,'Top-P '+cfg.top_p,z.top_k!=null?'Top-K '+z.top_k:null,z.min_p!=null?'Min-P '+z.min_p:null,'Seed '+cfg.seed,r.plan.custom?t('사용자 설정','Custom'):null])+'</small></section>'
}

export function compare(rs:Result[],tab:number){
 const ss=rs.map(summary)
 const max=Math.max(1,...ss.map(x=>x.avg||0))
 const names=rs.map((r,i)=>'<b style="color:'+palette[i]+'">'+h(r.label)+'</b>')
 const headers=[...titles(),t('속도 추이','Trace')]
 const keys=Array.from(new Set(rs.flatMap(r=>groups(r)[tab]||[])))
 return '<div class="pfmodel"><strong>'+t('결과 비교','Compare results')+'</strong><span></span><button data-pf="back">'+t('단일 보기','Single model')+'</button></div>'+
 '<section class="pfcompare">'+rs.map((r,i)=>{
  const s=ss[i]
  return '<div style="--tone:'+palette[i]+'"><button data-record="'+i+'">'+names[i]+'<small>'+h(r.profile.engine)+' · '+new Date(r.created).toLocaleDateString()+'</small></button><div>'+t('평균 디코드','Mean decode')+'　<b>'+num(s.avg)+' tok/s</b>'+bar((s.avg||0)/max)+'</div><div>'+t('최고 3초','Peak 3s')+'<strong>'+num(s.peak)+'</strong></div><div>TTFT<strong>'+num(s.first,0)+' ms</strong></div><div>'+t('수락률','Acceptance')+'<strong>'+num(s.acceptance,2)+(s.acceptance==null?'':'%')+'</strong></div></div>'
 }).join('')+'</section><section class="pftable"><div class="pftabs">'+headers.map((l,i)=>'<button class="'+(tab===i?'on':'')+'" data-tab="'+i+'">'+l+'</button>').join('')+'</div>'+
 '<div class="pfgrid" style="--n:'+rs.length+'"><b>tok/s</b>'+names.join('')+
 (tab===3?['chat','conv','struct','prose'].filter(k=>rs.some(r=>row(r,k))):keys).map(k=>{
 const vals=rs.map(r=>rate(row(r,k)))
 const hi=Math.max(1,...vals.map(v=>v||0))
 return '<small>'+title(k)+'</small>'+rs.map((r,i)=>'<button data-answer="'+k+'" data-r="'+i+'" style="--tone:'+palette[i]+'">'+(tab===3?spark(row(r,k)?.answers[0]):bar((vals[i]||0)/hi)+num(vals[i]))+'</button>').join('')
 }).join('')+'</div></section>'
}
