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
import {cardTier,emblem,icon} from './rank.mjs'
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
 const search=t('모델명, 양자화, GPU, 엔진 검색','Search model, format, GPU or engine')
 const opts=(keys,f)=>keys.map(j=>'<option value="'+j+'">'+esc(f(j))+'</option>').join('')
 host.innerHTML=`<section class="rkContent"><div class="rkTop"><div class="rkActions">
 <select aria-label="${t('모델 선택','Models')}"><option value="">${t('전체 모델','All models')}</option>${opts([...new Set(rows.map(r=>r.model))].map(esc),j=>j)}</select>
 <label class="rkSearch">${icon('M17 17l4 4M10.5 3a7.5 7.5 0 1 0 .01 0')}<input type="search" placeholder="${search}" aria-label="${search}"></label>
 <button class="speedReset">${icon('M3 4v6h6M3.5 10a9 9 0 1 1 .5 6')}${t('초기화','Reset')}</button>
 <select class="speedSort" aria-label="${t('정렬 기준','Order by')}">${opts(metrics,full)}</select></div>
 <div class="rkOrder"></div></div><div class="speedRows"></div><div class="rkStamp">Truth Performance</div></section>`
 const $=s=>host.querySelector(s),input=$('input'),sort=$('.speedSort'),model=$('select')
 let asc=false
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
 function render(){
  const k=sort.value,valid=r=>Number.isFinite(r[k])
  const items=rows.filter(r=>(!model.value||r.model===model.value)&&[r.model,r.quant,r.engine,r.gpu,r.draft,r.bpw,r.user].join(' ').toLowerCase().includes(input.value.trim().toLowerCase())).sort((a,b)=>Number(valid(b))-Number(valid(a))||(valid(a)?(asc?1:-1)*(a[k]-b[k]):0))
  const max=Math.max(1,...items.map(r=>r[k]||0))
  $('.rkOrder').innerHTML=metrics.slice(0,7).concat(metrics.indexOf(k)>6?[k]:[]).map(j=>'<button data-k="'+j+'" aria-pressed="'+(j===k)+'">'+full(j)+(j===k?asc?' ↑':' ↓':'')+'</button>').join('')
  $('.speedRows').innerHTML=items.map((r,i)=>{
   const value=j=>Number.isFinite(r[j])?n(r[j],['tokens','ttft'].includes(j)?0:1):r.failures?.[j]?t('측정 실패','Failed'):'—'
   const place=valid(r)?items.findIndex(x=>x[k]===r[k])+1:0
   const tier=cardTier(place),line=tier==='line'
   return `<article class="rkEntry" data-tier="${tier}"><div class="rkRow">
    <b class="rkPlace" data-length="${String(place).length}">${place?'#'+place:'—'}</b>
    <div class="rkShield" aria-hidden="true">${emblem({name:r.model,quant:r.quant})}</div>
    <div class="rkName"><div class="rkTitle" data-long="${r.model.length>30}"><strong title="${esc(r.model)}">${esc(r.model)}</strong>${line?'':'<b>'+n(r.bpw,2)+' bpw</b>'}</div>
    <div class="${line?'rkInline':'rkStats'}"><span>${esc(r.quant)} · ${n(r.GB,2)} GB</span><span>${esc(r.gpu)}</span><span>${esc(r.engine)}</span></div>
    ${line?'':'<div class="rkGauge"><i style="width:'+100*(r[k]||0)/max+'%"></i></div>'}</div>
    <div class="rkAccuracy compact"><b>${value(k)} ${valid(r)?unit(k):''}</b><span>${full(k)}</span></div>
    <div class="rkGo"><button class="rkSettings" aria-expanded="false">${icon('M3 7h5m4 0h9M3 17h10m4 0h4M8 5h4v4H8zM13 15h4v4h-4z')}${t('실행 설정','Settings')}</button>
    <button class="rkBench" aria-expanded="false">${t('벤치 보기','View bench')} ${icon('M5 9l7 7 7-7')}</button></div></div>
    <section class="speedSettings" hidden>${esc([r.user?'@'+r.user:'—',r.issue?t('사용자 제출','Self-reported'):t('기존 기록','Legacy'),r.engine,r.draft,r.kv+' KV',(r.context??'—')+' ctx',(r.slots??'—')+' slot','Seed '+r.seed,r.gpu,r.cpu,r.ram,r.os,'Driver '+r.driver,r.date].join(' · '))}
    ${Object.entries(r.sampling||{}).map(([j,[temp,p,cap,top]])=>'<div>'+esc(full(j)+'　T '+temp+' · Top-P '+p+(top?' · Top-K '+top:'')+' · Max '+cap)+'</div>').join('')}</section>
    <div class="speedResult" hidden>${details(r,value)}</div></article>`
  }).join('')||'<p class="rkEmpty">'+t('검색 결과 없음','No results')+'</p>'
 }
 host.onclick=e=>{
  const b=e.target.closest('button')
  if(!b)return
  if(b.dataset.k){const j=b.dataset.k;asc=j===sort.value?!asc:j==='ttft';sort.value=j;render()}
  else if(b.matches('.speedReset')){input.value=model.value='';sort.value='avg';asc=false;render()}
  else if(b.closest('.rkGo')){
   const panel=b.closest('article').querySelector(b.matches('.rkBench')?'.speedResult':'.speedSettings')
   panel.hidden=!panel.hidden;b.setAttribute('aria-expanded',String(!panel.hidden))
  }
 }
 input.oninput=model.onchange=render
 sort.onchange=()=>{asc=sort.value==='ttft';render()}
 render()
}
