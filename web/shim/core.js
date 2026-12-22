// Adapted from AstroMao's web-linux bridge. Each invocation owns its ordered event stream.
import {emit} from './event.js'
const local = new URLSearchParams(location.hash.slice(1)).get('local')
if(local){
 sessionStorage.setItem('truth-local',local)
 history.replaceState(null,'',location.pathname+location.search)
}
export class Channel {
 constructor(){this.id=crypto.randomUUID()}
 toJSON(){return {__channel:this.id}}
}
async function pickFile (accept) {
  return new Promise(resolve => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.style.display = 'none'
    input.onchange = () => resolve(input.files[0] || null)
    // Cancel without a file: resolve null on window blur back to the app.
    document.body.append(input)
    input.click()
    const watcher = () => {
      setTimeout(() => {
        if (!input.files.length) resolve(null)
        input.remove()
        window.removeEventListener('focus', watcher)
      }, 400)
    }
    window.addEventListener('focus', watcher)
  })
}


const downloads=new Map()
export async function invoke(cmd,args={},options={}){
 const headers={...options.headers,'x-truth-local':sessionStorage.getItem('truth-local')||''}
 let body=args instanceof ArrayBuffer?args:JSON.stringify(args)
 const accept={import_record:'.truth',import_pack:'.json,.jsonl',prepare_truth:args.fromFile?'.json,.gz':''}[cmd]
 if(accept){
  body=await pickFile(accept)
  if(!body)return cmd==='prepare_truth'?false:null
  headers['x-truth-upload']=body.name.split('.').pop().toLowerCase()
  if(args.pack)headers['x-truth-pack']=args.pack
 }
 const response=await fetch('/api/'+cmd,{method:'POST',body,headers})
 if(!response.ok)throw Error(response.status===403?'Open the local URL printed by Truth Benchmark.':'HTTP '+response.status)
 const reader=response.body.pipeThrough(new TextDecoderStream()).getReader()
 let pending=''
 for(;;){
  const {done,value}=await reader.read()
  if(done)throw Error('Server disconnected')
  const lines=(pending+value).split('\n');pending=lines.pop()
  for(const line of lines){
   const msg=JSON.parse(line)
   if(msg.channel){
    const channel=msg.channel==='events'?args.events:Object.values(args).find(a=>a instanceof Channel&&a.id===msg.channel)
    channel?.onmessage?.(msg.payload)
   }else if(msg.event)await emit(msg.event,msg.payload)
   else if(msg.download){
    const a=document.createElement('a');a.download=msg.download
    a.href=URL.createObjectURL(new Blob([Uint8Array.from(atob(msg.data),c=>c.charCodeAt(0))]))
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
   }else if(msg.ok){
    if(cmd==='save_video'&&msg.data&&!args.automatic)downloads.set(msg.data,args.name)
    if(cmd==='video_start'&&downloads.has(args.path)){
      downloads.set(msg.data,args.path)
    }
    if((cmd==='video_finish'||cmd==='video_cancel')&&downloads.has(args.id)){
      const path=downloads.get(args.id),name=downloads.get(path)
      downloads.delete(path);downloads.delete(args.id)
      if(cmd==='video_finish'){
        const r=await fetch('/api/download_video',{method:'POST',headers,body:JSON.stringify(path)})
        if(!r.ok)throw Error('Video saved on the host. Download failed.')
        const link=document.createElement('a');link.download=name
        link.href=URL.createObjectURL(await r.blob());link.click()
        setTimeout(()=>URL.revokeObjectURL(link.href),30000)
      }
    }
    if(cmd==='install_update'){
      if(args.onExit){document.body.textContent='Truth Benchmark · Closed';window.close()}
      else setTimeout(()=>location.reload(),1600)
    }
    return msg.data
   }else throw Error(msg.error)
  }
 }
}
