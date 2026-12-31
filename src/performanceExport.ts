import {invoke} from '@tauri-apps/api/core'
import {t,toast,icon,dialog,modal} from './ui'
import {Result} from './performanceRun'
import {single,compare} from './performanceView'
import css from './performance.css?raw'

// Render only the scorecard. No desktop capture, server addresses or open replies.
export async function frame(records:Result[],tab:number){
 const holder=document.createElement('div')
 holder.className='pf'
 holder.innerHTML='<style>*{box-sizing:border-box}button{font:inherit}.pfsign{display:flex;align-items:end;gap:4px;height:26px}.pfsign i{width:6px;background:#39dfba;border-radius:2px;height:40%}.pfsign i+i{height:70%}.pfsign i+i+i{height:100%}'+css+'.pf{position:absolute;width:1920px;height:1080px;overflow:hidden}.pf nav{font-size:21px}.pfbody{font-size:22px;overflow:hidden}.pfmodel button,.pftitle button{display:none}.pfbody .pfmetric{min-height:1.8em}.pfled i{animation:none}</style>'+
 '<nav><div class="pfsign"><i></i><i></i><i></i></div><strong>Truth Benchmark</strong><button class="pftab on">'+icon('Activity')+'Truth Performance</button><span></span>'+new Date(records[0].created).toLocaleDateString()+'</nav><div class="pfbody">'+(records.length===1?single(records[0]):compare(records,tab))+'</div>'
 holder.style.visibility='hidden'
 document.body.append(holder)
 const body=holder.querySelector<HTMLElement>('.pfbody')!,grid=holder.querySelector<HTMLElement>('.pfgrid')
 const clipped=()=>body.scrollHeight>body.clientHeight+1||!!grid&&grid.scrollWidth>grid.clientWidth+1
 for(let size=22;clipped()&&size>10;)body.style.fontSize=--size+'px'
 const overflow=clipped()
 holder.remove();holder.style.visibility=''
 if(overflow)throw Error(t('한 장에 들어가는 기록 수를 초과했습니다.','Too many results for a single frame.'))
 const xml=new XMLSerializer().serializeToString(holder)
 const img=new Image()
 img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080"><foreignObject width="1920" height="1080">'+xml+'</foreignObject></svg>')
 await img.decode()
 const canvas=document.createElement('canvas');canvas.width=1920;canvas.height=1080
 canvas.getContext('2d')!.drawImage(img,0,0)
 return canvas
}
const encode=(c:HTMLCanvasElement,type:string)=>new Promise<Blob>((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('Image encoding failed')),type,.92))
function replay(r:Result,f:number):Result{
 if(f>=1||!r.rows.length)return r
 const z=f*r.rows.length,idx=Math.floor(z)
 const rows=r.rows.slice(0,idx),x=r.rows[idx]
 rows.push({...x,done:false,duration:x.duration*(z-idx),answers:x.answers.map(a=>{
  const ms=x.duration*(z-idx)-a.start
  if(a.end!=null&&ms+a.start>=a.end)return a
  const trace=a.trace.filter(p=>p.ms<=ms),last=trace.at(-1)
  return {text:Array.from(a.text).slice(0,last?.chars||0).join(''),reasoning:'',trace,tokens:last?.n,decode_tps:last?.speed,start:a.start}
 })})
 return {...r,state:'running',rows}
}
// Only ask for a destination after the encoder is available.
export async function ensurePerformanceEncoder():Promise<boolean>{
 const state=await invoke<string>('encoder_status')
 if(state!=='missing')return true
 dialog('FFmpeg','<div class="padded stack"><p id="pfEncoderState" role="status">'+
  t('MP4 저장에 필요한 FFmpeg를 PyPI에서 내려받아 검증합니다.','Download and verify FFmpeg from PyPI to save MP4 files.')+
  '</p><div class="flow"><button id="pfCancelEncoder">'+t('취소','Cancel')+'</button><button class="primary" id="pfInstallEncoder">'+t('FFmpeg 설치','Install FFmpeg')+'</button></div></div>','small')
 const d=modal(),install=d.querySelector<HTMLButtonElement>('#pfInstallEncoder')!
 const status=d.querySelector<HTMLElement>('#pfEncoderState')!
 return new Promise(resolve=>{
  let ready=false
  d.addEventListener('close',()=>resolve(ready),{once:true})
  d.querySelector<HTMLButtonElement>('#pfCancelEncoder')!.onclick=()=>d.close()
  install.onclick=async()=>{
   install.disabled=true
   status.textContent=t('다운로드 및 검증 중…','Downloading and verifying…')
   try{
    await invoke('prepare_encoder')
    if(await invoke('encoder_status')!=='verified')throw Error(t('FFmpeg 검증 실패','FFmpeg verification failed'))
    if(d.open&&install.isConnected){ready=true;d.close()}
   }catch(error){status.textContent=String(error);install.disabled=false}
  }
 })
}

import {videoStatus} from './videoStatus'
export async function exportPerf(root:HTMLElement,records:Result[],movie:boolean,tab:number){
 if(!movie){
  const png=await encode(await frame(records,tab),'image/png')
  if(await invoke('performance_image',await png.arrayBuffer()))toast(t('이미지 저장 완료','Image saved'))
  return
 }
 if(!await ensurePerformanceEncoder())return
 const path=await invoke<string|null>('save_video',{name:'Truth-Performance.mp4',automatic:false})
 if(!path)return
 const count=360,controller=new AbortController(),status=videoStatus(controller)
 let id=''
 status.update(0,'Truth Performance')
 try{
  id=await invoke<string>('video_start',{path,frameCount:count})
  for(let i=0;i<count;i+=3){
   controller.signal.throwIfAborted()
   const canvas=await frame(records.map(r=>replay(r,Math.min(1,i/300))),tab)
   const bytes=await (await encode(canvas,'image/jpeg')).arrayBuffer()
   for(let n=i;n<i+3;n++)await invoke('video_frame',bytes,{headers:{'x-export':id,'x-frame':String(n)}})
   status.update((i+3)/count,"Truth Performance")
   const b=root.querySelector('button[data-pf="mp4"]')
   if(b)b.textContent=Math.round(i/count*100)+'%'
  }
  controller.signal.throwIfAborted()
  status.saved(path,await invoke<number>('video_finish',{id}))
  status.finish()
 }catch(e){
  if(id)await invoke('video_cancel',{id}).catch(console.error)
  status.finish(controller.signal.aborted?t('저장 취소','Export cancelled'):t('저장 실패','Export failed'))
  if(!controller.signal.aborted)throw e
 }
}
