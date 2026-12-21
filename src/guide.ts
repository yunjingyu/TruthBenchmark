import {modal,t} from './ui'
import './guide.css'

const seen='truth-hub-guide-seen'
export function guide(automatic=false){
 const d=modal(), hub=document.querySelector<HTMLElement>('main.hub')
 if(!hub||d.open||automatic&&localStorage.getItem(seen))return
 const tips=[
  ['hubPerf','Truth Performance',t('디코드와 프리필 속도를 측정해요.','Measure decode and prefill speeds.')],
  ['hubTokens',t('토큰 비교','Compare tokens'),t('프로젝트별 토큰 사용량을 비교해요.','Compare token use across projects.')],
  ['importPack',t('문제집 가져오기','Import a pack'),t('내 문제집으로 평가할 때 사용해요.','Use your own set of questions.')],
  ['createProject',t('여기서 시작','Start here'),t('프로젝트를 만들고 모델을 연결해요.','Create a project and connect your model.')],
  ['hubRanks',t('월드 랭킹 보기','Explore world rankings'),'']
 ]
 const scroll=hub.scrollTop
 hub.scrollTop=0
 d.className='quickGuide'
 d.setAttribute('aria-labelledby','guideTitle')
 d.innerHTML=`<svg aria-hidden="true" width="100%" height="100%"></svg>
  ${tips.map(([id,name,desc])=>`<div class="guideNote" data-guide="${id}"><b>${name}</b>${desc}</div>`).join('')}
  <div class="guideIntro"><h2 id="guideTitle">${t('Truth Benchmark 사용법','Getting started with Truth Benchmark')}</h2>
   <p>${t('새 프로젝트에서 벤치를 시작하거나 목록에서 이전 결과를 열어보세요.','Start a new project or open a saved result from the list.')}</p>
   <button class="primary" id="guideDone" autofocus>${t('확인','Got it')}</button>
   <small>${t('상단 도움말에서 다시 볼 수 있어요.','Open Help to see this guide again.')}</small></div>`
 const draw=()=>{
  const w=d.clientWidth,y= Math.max(290,Math.min(d.clientHeight*.39,380))
  let holes='',paths=''
  tips.forEach(([id],i)=>{
   const target=document.getElementById(id)!.getBoundingClientRect()
   const box=d.querySelector<HTMLElement>('[data-guide="'+id+'"]')!
   const rank=i===4
   const x=target.left+target.width/2, end=target.bottom+13
   const cx=rank?x-170:w*(i+.5)/4
   const top=rank?target.bottom+22:y
   box.style.left=cx+'px';box.style.top=top+'px'
   const color=i===3?'#bcf17d':'#64efcf'
   const rect=`x="${target.left-5}" y="${target.top-5}" width="${target.width+10}" height="${target.height+10}" rx="10"`
   holes+='<rect '+rect+' fill="black"/>'
   const sy=top-10,mid=(sy+end)/2,dir=i===0?-1:1
   const path=rank?`M ${cx+box.offsetWidth/2+8} ${top+11} Q ${x} ${top+15} ${x} ${end}`:
    `M ${cx} ${sy} C ${cx} ${mid+8} ${x+dir*25} ${mid+30} ${x+dir*25} ${mid} c 0 -25 ${-dir*43} -9 ${-dir*22} 5 C ${x+dir*19} ${mid+16} ${x} ${mid-15} ${x} ${end}`
   paths+=`<g stroke="${color}" fill="none" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><rect ${rect} opacity=".55" stroke-width="1"/><path d="${path} M${x-7} ${end+9} l7 -9 7 9"/></g>`
  })
  d.querySelector('svg')!.innerHTML=`<defs><mask id="guideHoles"><rect width="100%" height="100%" fill="white"/>${holes}</mask></defs><rect width="100%" height="100%" fill="#080d12" opacity=".89" mask="url(#guideHoles)"/>${paths}`
 }
 const observer=new ResizeObserver(draw)
 const done=()=>{
  observer.disconnect()
  d.removeAttribute('aria-labelledby')
  d.className=''
  d.replaceChildren()
  hub.scrollTop=scroll
  localStorage.setItem(seen,'1')
 }
 d.addEventListener('close',done,{once:true})
 d.oncancel=null
 d.querySelector<HTMLButtonElement>('#guideDone')!.onclick=()=>d.close()
 d.showModal()
 draw()
 observer.observe(d)
}
