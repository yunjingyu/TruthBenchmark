// Web shim for @tauri-apps/api/window — a browser tab is the window.
import {invoke} from './core.js'
let handler
async function quit(){
 await invoke('quit')
 document.body.textContent='Truth Benchmark · Closed'
 window.close()
}
export function getCurrentWindow () {
  return {
    destroy:quit,
    async close () {
      let cancel=false
      await handler?.({preventDefault:()=>{cancel=true}})
      if(!cancel)await quit()
    },
    onCloseRequested (fn) {handler=fn;return Promise.resolve(()=>{handler=null})},
    setTitle (_title) { document.title = String(_title) },
    center () {},
    setSize () {},
    scaleFactor () { return Promise.resolve(window.devicePixelRatio || 1) },
    innerSize () { return Promise.resolve({ width: window.innerWidth, height: window.innerHeight }) },
    outerSize () { return Promise.resolve({ width: window.innerWidth, height: window.innerHeight }) }
  }
}