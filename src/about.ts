import {invoke} from '@tauri-apps/api/core'
import product from '../release.json'
import {version} from '../package.json'
import {dialog,esc,icon,mark,t,$} from './ui'
import {refreshUpdates} from './updates'

export const linuxHost=!('__TAURI_INTERNALS__' in window)
export const macHost=!linuxHost&&/Macintosh|Mac OS X/i.test(navigator.userAgent)
export let platformName=linuxHost?'Linux x64':macHost?'macOS':'Windows x64'
if(macHost)void invoke<string>('app_arch').then(arch=>{
 platformName=arch==='aarch64'?'macOS · Apple Silicon':arch==='x86_64'?'macOS · Intel':'macOS'
 const label=document.querySelector('#platformName')
 if(label)label.textContent=platformName
}).catch(()=>{})
export const footer=()=>'<button id="updateBadge" class="tiny" hidden></button><button id="aboutApp" class="tiny bare">'+esc(product.copyright)+' · v'+esc(version)+' · '+t('업데이트','Updates')+' '+icon('BookOpen',14)+'</button>'

export function aboutApp(){
 const github=product.github
 const configured=/^https:\/\/github\.com\/[a-z0-9-]+\/[a-z0-9_.-]+$/i.test(github)
 dialog(t('프로그램 정보','About'),`<div class="padded stack">
  <div class="flow"><div class="brand">${mark} Truth Benchmark</div><b class="accent">v${esc(version)}</b></div>
  <section id="appUpdates" class="box" hidden></section>
  <div class="box"><div class="sectionHead">${esc(product.copyright)}<small id="edition">${platformName}</small></div>
  <p class="note">${t('프로젝트와 답변은 이 PC에 저장합니다. 실행할 때 선택한 서버로 문항을 보냅니다.','Projects and answers are stored locally. Running a benchmark sends questions to your selected server.')}</p>
  <p class="note" id="dataFolder"></p></div>
  ${configured?'<div class="flow"><code>'+esc(github)+'</code><button id="repoCopy" class="tiny">'+icon('Copy',14)+' GitHub '+t('주소 복사','URL')+'</button></div>':''}
  <p class="note">Linux · <a href="https://github.com/AstroMao/TruthBenchmark/tree/web-linux" target="_blank" rel="noopener noreferrer">AstroMao</a> · MIT</p>
  <details><summary>${t('구성 요소와 저작권','Components and notices')}</summary><pre class="qa open" id="notices"></pre></details>
 </div>`)
 const edition=$('#edition'),data=$('#dataFolder'),notices=$('#notices')
 refreshUpdates()
 if(configured)$('#repoCopy').onclick=async e=>{
  const b=e.currentTarget as HTMLButtonElement
  try{await navigator.clipboard.writeText(github);b.textContent=t('복사됨','Copied')}catch{b.textContent=t('주소를 직접 복사하세요','Select the URL to copy')}
 }
 void invoke<boolean>('public_build').then(pub=>{
   edition.textContent=(pub?'Public':'Local')+' · '+platformName
   data.textContent=linuxHost?'$XDG_DATA_HOME/io.bairedon.truthbench.public':(macHost?'~/Library/Application Support/io.bairedon.truthbench':'%LOCALAPPDATA%\\io.bairedon.truthbench')+(pub?'.public':'')
 })
 notices.closest('details')!.ontoggle=()=>{
  if(notices.textContent)return
  notices.textContent=t('불러오는 중…','Loading…')
  void invoke<string>('component_notices').then(s=>notices.textContent=s).catch(e=>notices.textContent=String(e))
 }
}
