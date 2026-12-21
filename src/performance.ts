import {invoke} from '@tauri-apps/api/core'
import type {Session} from './session'
import {baseURL,projectProfiles,profileOptions,saveProfile} from './profiles'
import {t,esc as h,dialog,modal,toast,icon,mark,opt} from './ui'
import {defaults,history,measure,menu,title,settings,rate,summary,good,tasks,type Result,type Plan,type Endpoint} from './performanceRun'
import {single,compare,row} from './performanceView'
import {exportPerf} from './performanceExport'

const key='truth-performance-options-v1',choice='truth-performance-first'
const current=(s:Session)=>hubMode?'local':s.board.projectId||'local'
let hubMode=false
let busy=false
export const perfBusy=()=>busy
const field=(sel:string)=>modal().querySelector<HTMLInputElement>(sel)!
function ask():Promise<string>{
 const auto=localStorage.getItem(choice)
 if(auto==='run'||auto==='skip')return Promise.resolve(auto)
 dialog('Truth Performance','<div class="padded stack"><strong>'+t('추론 성능을 먼저 측정할까요?','Measure performance first?')+'</strong><p>'+t('선택한 성능 측정이 끝나면 같은 서버에서 Truth 200을 시작합니다.','Truth 200 starts on the same server after measurement.')+'</p><label class="check"><input type="checkbox" id="pfremember">'+t('다음부터 이 선택 기억','Remember this choice')+'</label><div class="flow"><button id="pfskip">'+t('바로 시작','Skip')+'</button><button id="pffirst" class="primary">'+t('측정 후 시작','Measure first')+'</button></div></div>','small')
 return new Promise(resolve=>{
  let v='cancel'
  modal().addEventListener('close',()=>resolve(v),{once:true})
  for(const [id,value] of [['#pfskip','skip'],['#pffirst','run']])field(id).onclick=()=>{
   v=value
   if(field('#pfremember').checked){
    if(value==='skip')localStorage.setItem(choice,'skip')
    else v='remember-run'
   }
   modal().close()
  }
 })
}
const savedPlan=():Plan=>JSON.parse(localStorage.getItem(key)||'null')||{keys:defaults,seed:1512,minutes:3}
function configure(s:Session,locked?:Endpoint[],rememberRun=false):Promise<{plan:Plan,endpoints:Endpoint[]}|null>{
 const id=current(s),ps=projectProfiles(id,hubMode?[]:s.board.lines),p=savedPlan()
 const first=rememberRun?'run':localStorage.getItem(choice)
 const extras=p.keys.filter(k=>/^c\d+$/.test(k)&&!menu.includes(k))
 const check=(k:string)=>'<label class="check"><input name="job" type="checkbox" value="'+k+'" '+(p.keys.includes(k)?'checked':'')+'>'+title(k)+(k==='chat'?' #001 · Navier–Stokes':'')+'</label>'
 const option=p.custom||{temperature:.6,top_p:.95,max_tokens:8192,extra:{top_k:20,min_p:0,repeat_penalty:1,frequency_penalty:0,presence_penalty:0,chat_template_kwargs:{enable_thinking:false}}}
 dialog('Truth Performance','<form class="padded pfconfig" id="pfsetup">'+(locked?'<strong>'+locked.map(x=>h(x.model)).join(' · ')+'</strong>':
 '<select id="pfprofile">'+profileOptions(ps,ps[0]?.id)+'</select><div class="pair"><label>OpenAI API<input required id="pfurl" placeholder="http://localhost:8080/v1"></label><label>API Key<input type="password" autocomplete="off" id="pfkey"></label></div><div class="row"><input required class="grow" id="pfmodel" list="pfmodels" placeholder="Model ID"><datalist id="pfmodels"></datalist><button type="button" id="pfget">'+t('모델 조회','Models')+'</button><input id="pflabel" placeholder="'+t('표시 이름','Label')+'"></div><label class="check"><input type="checkbox" id="pfsave">'+t('서버 저장 (키 제외)','Save profile without key')+'</label>')+
 '<fieldset><legend>'+t('공식 측정 항목','Official tasks')+'</legend>'+['conv','struct','prose','chat'].map(check).join('')+'</fieldset>'+
 '<fieldset><legend>'+t('장문 프리필 · 목표 길이','Prefill target')+'</legend>'+menu.filter(k=>/^p\d/.test(k)).map(check).join('')+'</fieldset>'+
 '<fieldset><legend>'+t('동시 요청 · 동일 대화','Concurrent requests')+'</legend>'+menu.filter(k=>/^c\d/.test(k)).map(check).join('')+'<input type="number" min="1" step="1" id="pfextra" class="smallnum" placeholder="N" value="'+(extras[0]?.slice(1)||'')+'"></fieldset>'+
 '<div class="row">'+check('sustain')+'<input type="number" min="1" required class="smallnum" value="'+p.minutes+'" id="pfmin">'+t('분','min')+'<span class="gap"></span>Seed <input id="pfseed" type="number" min="0" max="4294967295" required value="'+p.seed+'" style="width:118px"></div>'+
 '<details '+(p.custom?'open':'')+'><summary>'+t('샘플링 · 실행 설정','Sampling options')+'</summary><label class="check"><input type="checkbox" id="pfcustom" '+(p.custom?'checked':'')+'>'+t('사용자 설정 적용','Use custom sampling')+'</label><div class="row">T<input class="smallnum" type="number" min="0" step="any" id="pft" value="'+option.temperature+'">Top-P<input class="smallnum" type="number" min="0" max="1" step="any" id="pfp" value="'+option.top_p+'">Max Tokens<input class="smallnum" type="number" min="1" id="pfmax" value="'+option.max_tokens+'"></div><textarea rows="4" style="width:100%" id="pfx">'+h(JSON.stringify(option.extra,null,1))+'</textarea></details>'+
 '<div class="row"><small>Truth 200</small><select id="pfauto">'+opt('',t('항상 묻기','Ask'),!first)+opt('run',t('성능 먼저','Measure first'),first==='run')+opt('skip',t('바로 시작','Skip'),first==='skip')+'</select><span class="gap"></span><button type="submit" class="primary">'+t('측정 시작','Start')+'</button></div><div class="errorMsg" id="pferr"></div></form>')
 if(!locked){
  const fill=()=>{const v=ps.find(x=>x.id===field('#pfprofile').value)
   field('#pfurl').value=v?.url||'';field('#pfmodel').value=v?.model||'';field('#pflabel').value=v?.label||'';field('#pfkey').value=''}
  fill();field('#pfprofile').onchange=fill;field('#pfurl').oninput=()=>field('#pfkey').value=''
  field('#pfget').onclick=async()=>{
   try{const a=await invoke<string[]>('models',{url:baseURL(field('#pfurl').value),key:field('#pfkey').value})
    field('#pfmodels').innerHTML=a.map(x=>opt(x,x)).join('');field('#pfmodel').value=a[0]||''}
   catch(err){if(field('#pferr'))field('#pferr').textContent=String(err)}
  }
 }
 return new Promise(resolve=>{
  let result:{plan:Plan,endpoints:Endpoint[]}|null=null
  modal().addEventListener('close',()=>resolve(result),{once:true})
  field('#pfsetup').onsubmit=ev=>{
   ev.preventDefault()
   try{
    const keys=Array.from(modal().querySelectorAll<HTMLInputElement>('input[name=job]:checked'),x=>x.value)
    if(field('#pfextra').value)keys.push('c'+field('#pfextra').valueAsNumber)
    if(!keys.length)throw Error(t('측정 항목을 선택하세요.','Select a task.'))
    const order=[...menu.slice(0,10),...[...new Set(keys.filter(k=>/^c\d/.test(k)))].sort((a,b)=>+a.slice(1)-+b.slice(1)),'sustain']
    const plan:Plan={keys:order.filter(k=>keys.includes(k)),seed:field('#pfseed').valueAsNumber,minutes:field('#pfmin').valueAsNumber}
    if(field('#pfcustom').checked){
     const extra=JSON.parse(field('#pfx').value)
     const allowed=['top_k','min_p','repeat_penalty','repetition_penalty','frequency_penalty','presence_penalty','reasoning_effort','reasoning_budget','chat_template_kwargs','stream','stream_options','timeout_sec','max_completion_tokens','seed']
     if(!extra||Array.isArray(extra)||typeof extra!=='object'||Object.keys(extra).some(k=>!allowed.includes(k))||/password|secret|authorization|api.?key|access.?token/i.test(JSON.stringify(extra)))throw Error(t('샘플링 설정만 입력하세요.','Sampling options only'))
     if(['#pft','#pfp','#pfmax'].some(k=>!field(k).value))throw Error('T / Top-P / Max Tokens')
     plan.custom={temperature:+field('#pft').value,top_p:+field('#pfp').value,max_tokens:+field('#pfmax').value,seed:plan.seed,extra}
    }
    const endpoints=locked||[{url:baseURL(field('#pfurl').value),key:field('#pfkey').value.trim(),label:field('#pflabel').value.trim(),model:field('#pfmodel').value.trim()}]
    if(!locked&&field('#pfsave').checked){const {model,label,url}=endpoints[0];saveProfile(id,{model,label:label||model,url})}
    localStorage.setItem(key,JSON.stringify(plan));localStorage.setItem(choice,field('#pfauto').value)
    result={endpoints,plan};modal().close()
   }catch(err){field('#pferr').textContent=String(err)}
  }
 })
}

class PerformanceScreen {
 root=document.createElement('div')
 picks:Result[]=[]
 tab=0
 controller?:AbortController
 exporting=false
 stamp=0
 answer?:{r:Result,k:string,i:number}
 constructor(public session:Session){
  this.root.className='pf'
  this.root.onclick=ev=>{
   const b=(ev.target as HTMLElement).closest<HTMLElement>('[data-pf],[data-record],[data-tab],[data-answer]')
   if(!b||this.exporting)return
   const d=b.dataset
   if(d.answer)this.showAnswer(this.picks[+(d.r||0)],d.answer,+(d.index||0))
   if(d.record){this.picks=[this.picks[+d.record]];this.render()}
   if(d.tab){this.tab=+d.tab;this.render()}
   if(d.pf)this.action(d.pf).catch(toast)
  }
  document.body.append(this.root)
  this.render()
 }
 close(){this.root.remove()}
 async init(){
  const a=(await history()).filter(x=>hubMode||x.project===current(this.session))
  if(!this.controller&&!this.picks.length&&a.length){this.picks=[a[0]];this.render()}
 }
 render(){
  if(!this.root.isConnected)return
  const running=!!this.controller
  const button=(id:string,label:string,css='',off=false)=>'<button data-pf="'+id+'" class="'+css+'" '+(off?'disabled':'')+'>'+label+'</button>'
  const r=this.picks[0]
  const scroll=this.root.querySelector('.pfbody')?.scrollTop||0
  this.root.innerHTML='<nav>'+mark+'<strong>Truth Benchmark</strong>'+button('close',icon('ArrowLeft')+(hubMode?t('프로젝트','Projects'):'Truth 200'),'pftab',running)+'<button class="pftab on">'+icon('Activity')+'Truth Performance</button>'+button('history',icon('Library')+t('기록','History'),'pftab',running)+button('scores',icon('ChartColumn')+t('개인 순위','Local ranks'),'pftab',running)+'<span></span>'+
   (r?button('compare',icon('ChartColumn')+t('결과 비교','Compare'),'',running)+button('png',icon('Download')+'PNG')+button('mp4',icon('Video')+'MP4','',running):'')+
   (running?button('stop',icon('CircleStop')+t('측정 중지','Stop'),'stop'):button('start',icon('Play')+t('측정 시작','Start'),'primary',this.session.board.running||this.session.starting))+'</nav>'+
   '<div class="pfbody">'+(!r?'<div class="pfempty"><h1>Truth Performance</h1><p>'+t('작업별 디코드　/　장문 프리필　/　동시 요청　/　실제 채팅','Decode　/　Prefill　/　Concurrency　/　Real Chat')+'</p>'+button('start',t('서버 연결 · 측정 항목 선택','Connect & choose tasks'),'primary',this.session.board.running||running)+button('history',t('저장된 결과 열기','Open history'))+'</div>':this.picks.length===1?single(r):compare(this.picks,this.tab))+'</div>'
  this.root.querySelector('.pfbody')!.scrollTop=scroll
  if(this.answer&&modal().open&&field('#pftext'))this.refreshAnswer()
 }
 refreshAnswer(){
  const {r,k,i}=this.answer!,x=row(r,k),a=x?.answers[i],el=field('#pftext')
  const follow=el.scrollHeight-el.scrollTop-el.clientHeight<40
  el.textContent=x?.error||a?.error||a?.text||a?.reasoning||t('내용 없음','No output')
  if(follow)el.scrollTop=el.scrollHeight
  field('#pfcount').textContent=[a?.finish,a?.tokens!=null?a.tokens+' tokens':'',a?.prompt_tokens!=null?a.prompt_tokens+' input':'',a?.source,a?.more?.cached_tokens!=null?'cached '+a.more.cached_tokens:''].filter(Boolean).join(' · ')
 }
 showAnswer(r:Result,k:string,i:number){
  const x=row(r,k)
  this.answer={r,k,i}
  dialog(title(k)+' · '+r.label,'<div class="pfconfig padded">'+(x&&x.answers.length>1?'<select id="pfslot">'+x.answers.map((a,j)=>opt(j,'#'+(j+1)+'　'+(a.decode_tps?.toFixed(1)||'—')+' tok/s',j===i)).join('')+'</select>':'')+
   '<details><summary>'+t('질문 및 실행 설정','Prompt and settings')+'</summary><pre>'+h((x?.prompt||tasks[k as keyof typeof tasks]?.[2]||'').slice(0,3000))+'</pre><pre>'+h(JSON.stringify(x?.config,null,2))+'</pre></details><small id="pfcount"></small><div id="pftext" class="pfanswer"></div><details><summary>'+t('측정 정보','Metrics')+'</summary><pre id="pfraw"></pre></details></div>')
  if(field('#pfslot'))field('#pfslot').onchange=()=>this.showAnswer(r,k,+field('#pfslot').value)
  field('#pfraw').textContent=JSON.stringify(x?.answers[i]?.more,null,2)||'—'
  this.refreshAnswer()
 }
 async action(id:string){
  const s=this.session,r=this.picks[0]
  if(id==='stop'){this.controller?.abort();return}
  if(id==='close'&&!busy){this.close();return}
  if(id==='start'&&!busy&&!s.board.running&&!s.starting){
   const res=await configure(s)
   if(res)await this.execute(res.endpoints,res.plan)
  }
  if(id==='back'){this.picks=[r];this.render()}
  if(id==='details')dialog(t('시스템 · 실행 설정','System & settings'),'<div class="pfconfig padded"><b>'+h(r.model)+'</b><small>'+new Date(r.created).toLocaleString()+' · '+r.suite+'</small><pre>'+h(JSON.stringify(r.profile,null,2))+'</pre>'+r.plan.keys.map(k=>'<details><summary>'+h(title(k))+'</summary><pre>'+h(JSON.stringify(settings(k,r.plan),null,2))+'</pre></details>').join('')+'</div>')
  if(id==='scores'){
   const all=await history()
   dialog(t('개인 성능 순위','Local performance rankings'),'<div class="pfconfig padded"><div class="row"><select id="pfgroup">'+opt('base',t('공식 설정','Official preset'))+opt('custom','Custom')+'</select><select id="pfmetric">'+opt('avg',t('평균 디코드','Mean decode'))+Array.from(new Set([...menu,...all.flatMap(v=>v.plan.keys)])).map(k=>opt(k,/^p\d/.test(k)?'Prefill '+title(k):/^c\d/.test(k)?'Concurrent '+title(k):title(k))).join('')+'</select></div><input id="pffilter" placeholder="GPU / Model / Engine"><div id="pfranks" class="stack"></div></div>')
   const sort=()=>{
    const k=field('#pfmetric').value,q=field('#pffilter').value.toLowerCase()
    const list=all.map((r,i)=>{
     const x=row(r,k)
     const ok=r.state==='done'&&r.suite==='truth-performance-v1'&&(k==='avg'?['conv','struct','prose'].every(v=>good(row(r,v))):good(x))
     const base=!r.plan.custom&&r.plan.seed===1512&&r.plan.keys.every(v=>menu.includes(v))&&r.rows.every(y=>
      (y.key==='sustain'?r.plan.minutes===3:true)&&(!(y.key in tasks)||y.prompt===tasks[y.key as keyof typeof tasks][2])&&
      JSON.stringify(y.config)===JSON.stringify(settings(y.key,r.plan)))
     const a=x?.answers[0]
     if(!ok||base!==(field('#pfgroup').value==='base')||!([r.label,r.model,r.profile.engine,r.profile.hardware?.gpu].join(' ').toLowerCase().includes(q)))return
     if(k==='chat'&&Array.from(a?.text||'').length<5000||/^p\d/.test(k)&&(!a?.prompt_tokens||a.more?.cached_tokens))return
     const speed=k==='avg'?summary(r).avg:rate(x)
     if(speed)return {r,i,speed}
    }).filter(v=>v!=null).sort((a,b)=>b.speed-a.speed)
    field('#pfranks').innerHTML=list.map(({r,i,speed},n)=>'<button data-score="'+i+'">'+(n+1)+'　'+h(r.label)+'　'+h(r.profile.engine)+'　'+h(r.profile.hardware?.gpu||'')+'　'+speed.toFixed(1)+' tok/s</button>').join('')||t('해당 기록 없음','No eligible records')
    field('#pfranks').querySelectorAll<HTMLButtonElement>('button').forEach(el=>el.onclick=()=>{this.picks=[all[+el.dataset.score!]];modal().close();this.render()})
   }
   field('#pfgroup').onchange=field('#pfmetric').onchange=field('#pffilter').oninput=sort
   sort()
  }
  if(id==='history'||id==='compare'){
   const all=await history()
   dialog(t('성능 기록','Performance history'),'<div class="pfconfig padded">'+all.map((x,i)=>'<label class="check"><input name="record" type="checkbox" value="'+i+'" '+(this.picks.some(p=>p.id===x.id)?'checked':'')+'><span>'+h(x.label)+' · '+h(x.profile.engine)+' · '+h(x.profile.hardware?.gpu||'—')+'<br>'+new Date(x.created).toLocaleString()+' · '+x.state+' · '+(x.plan.custom?'Custom':'Truth')+' · '+x.rows.length+'</span></label>').join('')+(all.length?'<button id="pfpick" class="primary">'+t('선택한 결과 열기','Open selection')+'</button>':t('측정 기록 없음','No records'))+'</div>')
   if(field('#pfpick'))field('#pfpick').onclick=()=>{
    const a=Array.from(modal().querySelectorAll<HTMLInputElement>('input[name=record]:checked'),n=>all[+n.value])
    if(!a.length)return
    this.picks=a;this.tab=0;modal().close();this.render()
   }
  }
  if(id==='png'||id==='mp4'){
   if(id==='mp4'&&s.board.running)return toast(t('Truth 200 종료 후 영상 저장이 가능합니다.','Wait for Truth 200 to finish.'))
   this.exporting=true
   try{await exportPerf(this.root,this.picks,id==='mp4',this.tab)}
   finally{this.exporting=false;this.render()}
  }
 }
 async execute(endpoints:Endpoint[],plan:Plan){
  if(busy)return false
  this.controller=new AbortController();busy=true
  const results:Result[]=[]
  try{
   for(const e of endpoints){
    this.controller.signal.throwIfAborted()
    const r=await measure(e,current(this.session),plan,this.controller.signal,x=>{
     this.picks=[x]
     if(x.state!=='running'||Date.now()-this.stamp>160){this.stamp=Date.now();this.render()}
    })
    results.push(r)
   }
   this.picks=results
   return results.every(x=>x.state==='done')
  }catch(err){
   if(!this.controller.signal.aborted)toast(err)
   if(this.picks[0]?.state==='running'){
    this.picks[0].rows=this.picks[0].rows.filter(x=>x.done)
    this.picks[0].state='partial'
   }
   return false
  }finally{busy=false;this.controller=undefined;this.render()}
 }
}
export function openPerformance(s:Session,hub=false){
 hubMode=hub
 if(!document.querySelector('.pf'))void new PerformanceScreen(s).init().catch(toast)
}
export async function beforeTruth(s:Session,conns:Endpoint[]){
 hubMode=false
 const remembered=localStorage.getItem(choice)==='run'
 const v=await ask()
 if(v!=='run'&&v!=='remember-run')return v==='skip'
 const targets=conns.filter((c,i)=>i===conns.findIndex(x=>x.model===c.model&&x.url===c.url))
 const cfg=remembered?{endpoints:targets,plan:savedPlan()}:await configure(s,targets,v==='remember-run')
 if(!cfg)return false
 const ui=new PerformanceScreen(s)
 if(!await ui.execute(cfg.endpoints,cfg.plan)){
  toast(t('성능 측정 중단 또는 미완료. Truth 200은 시작하지 않았습니다.','Performance incomplete. Truth 200 did not start.'))
  return false
 }
 if(modal().open)modal().close()
 ui.close()
 return true
}
