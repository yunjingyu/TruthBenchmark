export function lengthGauge(chars,active,ko){
 const base=5000, over=Math.max(0,chars-base)
 const scale=Math.max(3,Math.ceil(chars/base)), stop=chars/base*120/scale
 const fmt=n=>n.toLocaleString('en-US')
 const percent=(chars/50).toFixed(1)
 const color=chars>=base*2?'#ff707b':over?'#ffc15a':'#37dfbd'
 const count=ko?fmt(chars)+'자 / 5,000자':fmt(chars)+' / 5,000 chars'
 const extra=over?(ko?' · '+fmt(over)+'자 초과':' · '+fmt(over)+' over'):''
 const cells=Array.from({length:120},(_,i)=>{
  const ratio=i*scale/120
  const shade=ratio<1?'#32dcb9':ratio>=2?'#ff5969':'hsl('+Math.round(44-40*(ratio-1))+' 96% 61%)'
  return '<i '+(i<stop?'style="background:'+shade+'"':active&&i===Math.ceil(stop)?'class="cursor"':'')+'></i>'
 }).join('')
 return '<div class="pfprogress" style="--risk:'+color+'"><small>'+count+extra+'</small><div class="pfled" style="--target:'+100/scale+'%">'+cells+'</div><b>'+percent+'%</b></div>'
}
import {rankings} from './rank.mjs'
export async function performanceRanks(host,ko,load){
 const t=(a,b)=>ko?a:b,n=(x,d=1)=>Number.isFinite(x)?x.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}):'—'
 const esc=x=>String(x??'—').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
 host.classList.add('tbRanks','performanceRanks')
 host.textContent=t('성능 기록 불러오는 중…','Loading measurements…')
 const rows=await load()
 const names={avg:t('평균 디코드','Mean decode'),peak:t('최고 3초','Peak 3s'),ttft:t('첫 토큰','TTFT'),chat:'Real Chat',conv:t('대화','Chat'),struct:t('구조화 출력','Structured'),prose:t('산문','Prose'),prefill:t('프리필','Prefill'),tokens:t('생성 토큰','Tokens')}
 const decode=['conv','struct','prose','chat'],pp=[4,8,16,32,64,128].map(x=>'p'+x),cc=[1,2,4,8,16].map(x=>'c'+x)
 const label=k=>names[k]||(k[0]==='p'?k.slice(1)+'K':k.slice(1)+t('개','×'))
 const full=k=>(pp.includes(k)?names.prefill+' ':cc.includes(k)?t('동시 요청 ','Concurrent '):'')+label(k)
 const unit=k=>k==='ttft'?'ms':'tok/s'
 const metrics=['avg','peak','ttft',...decode,...pp,...cc]
 function details(r,value){
  const group=(name,keys)=>{
   const max=Math.max(1,...keys.map(j=>r[j]||0))
   return '<section><h3>'+name+'<small>tok/s</small></h3><div class="meters">'+(keys[0]==='c1'?'<small>'+t('동시','N')+'</small><span></span><small>'+t('합산','Total')+'</small><small>'+t('요청당','Each')+'</small>':'')+keys.map(j=>'<span>'+label(j)+'</span><i><b style="width:'+100*(r[j]||0)/max+'%"></b></i><strong class="'+(r.failures?.[j]?'failed':'')+'">'+value(j)+'</strong>'+(keys[0]==='c1'?'<strong>'+n(r[j]/Number(j.slice(1)))+'</strong>':'')).join('')+'</div></section>'
  }
  const chat=r.sampling?.chat
  return `<div class="speedDetail"><h2>${esc(r.model)}　${esc(r.quant)} · ${n(r.bpw,2)} bpw · ${n(r.GB,2)} GB</h2>
  <p>${esc([r.gpu,r.cpu,r.ram,r.os,r.engine,r.draft,r.kv+' KV',r.context+' ctx'].join('　·　'))}</p>
  <section class="speedStats">${['avg','peak','ttft','tokens'].map(j=>'<div>'+names[j]+'<b>'+value(j)+' <small>'+(j==='tokens'?'':unit(j))+'</small></b>'+(j==='avg'?'<i><b style="width:'+Math.min(100,100*r.avg/Math.max(r.avg,r.peak||0,1))+'%"></b></i>':'')+'</div>').join('')}</section>
  ${r.chat==null?'':`<section><h3>Real Chat　#001　<span>Navier–Stokes Equations</span></h3>
  <div class="speedChat"><b>${value('chat')} tok/s</b><span>${chat?esc('T '+chat[0]+' · Top-P '+chat[1]+' · Top-K '+chat[3]):''}</span><strong>${names.tokens}　${n(r.chatTokens,0)}</strong></div>${lengthGauge(r.chars,false,ko)}</section>`}
  <div class="speedGroups">${group(t('작업별 디코드','Decode'),decode)+group(t('장문 프리필','Long prefill'),pp)+group(t('동시 요청','Concurrency'),cc.filter(j=>j!=='c16'||j in r))}</div>
  <section class="speedFoot">${esc(r.draft)} ${t('초안 수락률','Draft acceptance')}　${decode.map(j=>label(j)+' <b>'+n(r.acceptance?.[j],2)+(Number.isFinite(r.acceptance?.[j])?'%':'')+'</b>').join('　')}</section></div>`
 }

 const cols=Object.fromEntries(metrics.map(k=>[k,full(k)]))
 const units=Object.fromEntries(metrics.map(k=>[k,unit(k)]))
 const records=rows.map((r,i)=>({...r,issue:i+1,original:r.issue,key:i,flags:[],source:r.issue?t('사용자 제출','Self-reported'):t('기존 기록','Legacy'),size:r.GB,user:r.user||'—',
  header:{profile:{name:r.model,quant:r.quant,bpw:r.bpw,sizeBytes:r.GB==null?null:r.GB*1e9,hardware:{gpu:r.gpu},engine:r.engine,draft:r.draft},settings:{kv:r.kv}}}))
 function groups(list,combine){
  const grouped=Map.groupBy(list,r=>combine?JSON.stringify([r.model,r.quant,r.bpw,r.GB,r.gpu,r.cpu,r.ram,r.engine,r.driver,r.os,r.draft,r.kv,r.slots,r.context,r.sampling]):r.issue)
  return [...grouped.values()].map(group=>{
   const result={...group[0],group}
   for(const k of metrics){
    const v=group.map(r=>r[k]).filter(Number.isFinite).sort((a,b)=>a-b)
    result[k]=v.length?(v[(v.length-1)>>1]+v[v.length>>1])/2:null
   }
   return result
  })
 }
 const value=(r,k)=>Number.isFinite(r[k])?n(r[k],['tokens','ttft'].includes(k)?0:1):r.failures?.[k]?t('측정 실패','Failed'):'—'
 const settings=r=>`<section class="speedSettings">${esc([r.user?'@'+r.user:'—',r.original?t('사용자 제출','Self-reported'):t('기존 기록','Legacy'),r.engine,r.draft,r.kv+' KV',(r.context??'—')+' ctx',(r.slots??'—')+' slot','Seed '+r.seed,r.gpu,r.cpu,r.ram,r.os,'Driver '+r.driver,r.date].join(' · '))}
    ${Object.entries(r.sampling||{}).map(([j,[temp,p,cap,top]])=>'<div>'+esc(full(j)+'　T '+temp+' · Top-P '+p+(top?' · Top-K '+top:'')+' · Max '+cap)+'</div>').join('')}</section>`
 const run=r=>`<small>@${esc(r.user)} · ${esc(r.gpu)} · ${esc(r.draft)} · ${esc(r.date)}</small></div><div>${value(r,'avg')} tok/s</div><div>TTFT ${value(r,'ttft')} ms</div>`
 function view(list){
  if(list.length===1)return details(list[0],k=>value(list[0],k))
  const head=list.map(r=>'<th>'+esc(r.model)+'<br>'+esc([r.quant,r.gpu,r.draft,r.user].join(' · '))+' #'+r.issue+'</th>').join('')
  return '<div class="speedCompare"><table><thead><tr><th></th>'+head+'</tr></thead><tbody>'+metrics.map(k=>{
   const vals=list.map(r=>r[k]).filter(Number.isFinite)
   if(!vals.length)return ''
   const best=k==='ttft'?Math.min(...vals):Math.max(...vals)
   return '<tr><th>'+full(k)+' · '+unit(k)+'</th>'+list.map(r=>'<td class="'+(r[k]===best?'best':'')+'">'+value(r,k)+'</td>').join('')+'</tr>'
  }).join('')+'</tbody></table></div>'
 }
 const updated=rows.map(r=>r.date).sort().at(-1)
 await rankings(host,async()=>({records,updated}),{t,performance:{cols,units,groups,settings,run,view}})
}
