import {invoke} from '@tauri-apps/api/core'
import {t} from './ui'

export function videoStatus(controller: AbortController) {
  const box=document.createElement('dialog')
  box.style.cssText='position:fixed;inset:0;margin:auto;width:min(460px,90vw);padding:24px;background:#191f26;color:white;border:1px solid #40505c;border-radius:14px;overflow:auto;max-height:90vh'
  box.setAttribute('aria-labelledby','videoStateTitle')
  box.innerHTML='<h2 id="videoStateTitle" role="status"></h2><p></p><progress max="100" style="width:100%;accent-color:#38dbb3"></progress><section style="overflow-wrap:anywhere"></section><button style="margin:18px 0 0 auto"></button>'
  const title=box.querySelector('h2')!, detail=box.querySelector('p')!, bar=box.querySelector('progress')!, action=box.querySelector('button')!
  const files=box.querySelector('section')!
  let done=false
  action.textContent=t('취소','Cancel')
  action.onclick=()=>{
    if(done){box.close();return}
    controller.abort()
    action.disabled=true
    title.textContent=t('취소 중','Cancelling')
  }
  box.oncancel=e=>{e.preventDefault();action.click()}
  box.onclose=()=>box.remove()
  return {
    update(f:number,label:string){
      if(controller.signal.aborted)return
      if(!box.open){document.body.append(box);box.showModal()}
      title.textContent=t('영상 저장 중','Saving video')
      bar.value=Math.min(99,Math.floor(100*f))
      detail.textContent=label+' · '+bar.value+'%'
    },
    saved(path:string,bytes:number){
      const line=document.createElement('p'), open=document.createElement('button')
      line.textContent=path+' · '+(bytes/1e6).toFixed(2)+' MB'
      open.textContent=t('폴더 열기','Open folder')
      open.className='primary'
      open.onclick=async()=>{
        try{await invoke('open_video_folder',{path})}
        catch{detail.hidden=false;detail.textContent=t('저장 폴더를 열 수 없습니다.','Cannot open the saved folder.')}
      }
      files.append(line,open)
    },
    finish(message?:string){
      if(!box.open)return
      done=true
      title.textContent=message||t('영상 저장 완료','Video saved')
      detail.hidden=true
      bar.hidden=!!message
      bar.value=100
      action.disabled=false
      action.textContent=t('닫기','Close')
      action.focus()
    }
  }
}
