import {isPrefill,type Result,type Reply} from './performanceRun'
import {chartRate} from './performanceView'

// Keep presentation state out of saved timings, aggregates and peak measurements.
export class LiveGauge {
 private frame=0
 private reply?:Reply
 private speed=0
 private scale=0
 private last=0
 private sample=-1
 private changed=0
 private target=0
 stop(){
  cancelAnimationFrame(this.frame)
  this.frame=0
  this.reply=undefined
  this.last=this.speed=this.scale=this.target=0
  this.sample=-1
 }
 sync(host:HTMLElement,r?:Result){
  const row=r?.rows.at(-1)
  const a=row?.answers.at(-1)
  if(!a||!row||row.done||isPrefill(row.key)||r?.state!=='running'||!host.isConnected){this.stop();return}
  const parallel=row.key!=='sustain'&&row.answers.length>1
  if(a!==this.reply){this.stop();this.reply=a}
  const bar=host.querySelector<HTMLElement>('.pfhero .pfbar i')
  const number=host.querySelector('.pfhero strong')?.firstChild
  if(!bar||!number){this.stop();return}
  cancelAnimationFrame(this.frame)
  const tick=(now:number)=>{
   if(!host.isConnected||row.done||r.state!=='running'||!bar.isConnected){this.stop();return}
   const pts=a.trace,end=pts.at(-1)
   const total=parallel?chartRate(row):undefined
   if(parallel){
    if(total!=null&&total!==this.target){
     this.target=total
     this.scale=Math.max(this.scale,total*1.15)
    }
   }else if(end&&this.sample!==pts.length){
    this.sample=pts.length
    let rate=end.speed
    let newest=pts.length-1
    while(newest>0&&pts[newest-1].n===end.n)newest--
    const b=pts[newest]
    if(b.n!=null&&b.n>0){
     for(let j=newest-1;j>=0;j--){
      const x=pts[j],dt=b.ms-x.ms
      if(dt>1600)break
      if(dt>=500&&x.n!=null&&x.n<b.n){rate=1000*(b.n-x.n)/dt;break}
     }
    }
    if(rate!=null&&Number.isFinite(rate)&&rate>=0){
     this.target=rate;this.changed=now
     this.scale=Math.max(this.scale,rate*1.15)
    }
   }
   const dt=Math.min(100,Math.max(0,now-this.last))
   this.last=now
   const ready=this.scale>0&&(parallel?total!=null:now-this.changed<=1200)
   const track=bar.parentElement!
   if(ready){
    this.speed+=(this.target-this.speed)*(1-Math.exp(-dt/175))
    track.classList.remove('pfwaiting')
    bar.style.width=(100*this.speed/this.scale)+'%'
    number.nodeValue=this.speed.toLocaleString('en-US',{minimumFractionDigits:1,maximumFractionDigits:1})+' '
   }else if(!track.classList.contains('pfwaiting')){
    bar.style.removeProperty('width')
    track.style.setProperty('--phase',-(now%1400)+'ms')
    track.classList.add('pfwaiting')
    number.nodeValue='— '
   }
   this.frame=requestAnimationFrame(tick)
  }
  tick(performance.now())
 }
}
