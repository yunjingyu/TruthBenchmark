import type {Board} from './board'
import {results,number as fmt,type View} from './domain'
import {esc,t,ko,verdict,icon} from './ui'
import {compareAnswers} from './compare'
import './scoreSheet.css'

const finished=(v:View)=>['pass','fail','limit'].includes(v.status)&&v.tokens!=null&&Number.isFinite(v.tokens)
const signed=(n:number)=>(n>0?'+':n<0?'−':'')+fmt(Math.abs(n))

import {questionLevel} from './domain'
export class ScoreSheet{
 private tab:string|null=null
 private ref=0
 private last=-1
 private stamp=''
 private board:Board
 private wrap:HTMLElement
 private sheet:HTMLElement
 private trigger:HTMLButtonElement
 constructor(board:Board,wrap:HTMLElement){
  this.board=board
  this.wrap=wrap
  const trigger=this.trigger=document.createElement('button')
  trigger.className='expandScore'
  trigger.title=t('채점표 펼치기','Expand scorecard')
  trigger.setAttribute('aria-label',trigger.title)
  trigger.innerHTML=icon('ChevronDown',15)
  const sheet=this.sheet=document.createElement('section')
  sheet.className='scoreSheet'
  sheet.hidden=true
  wrap.querySelector('canvas')!.before(trigger,sheet)
  trigger.onclick=()=>this.open()
  sheet.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();this.close()}}
 }
 open(){
  const b=this.board
  if(!b.size||!b.lines.length)return
  b.pause()
  this.tab=b.pack.items[b.idx].category
  this.ref=0
  this.wrap.classList.add('sheetOpen')
  this.sheet.hidden=false
  this.build()
  this.sheet.querySelector<HTMLButtonElement>('.ssClose')!.focus({preventScroll:true})
 }
 close(){
  this.sheet.hidden=true
  this.sheet.replaceChildren()
  this.wrap.classList.remove('sheetOpen')
  this.trigger.focus({preventScroll:true})
  this.board.draw(true)
 }
 private build(){
  const b=this.board,el=this.sheet,models=b.data().models
  const names:Record<string,string>={math:t('수학','Math'),code:t('코딩','Coding'),reason:t('과학 추론','Science'),tools:t('툴 호출','Tool calls'),situation:t('상황 추론','Situations'),ifeval:t('지시 이행','Instruction following')}
  const categories=[null,...new Set(b.pack.items.map(q=>q.category))]
  const columns=b.pack.items.flatMap((q,i)=>this.tab===null||q.category===this.tab?[i]:[])
  const comparing=models.length>1
  const tabs=categories.map((c,i)=>'<button data-tab="'+i+'" aria-pressed="'+(this.tab===c)+'">'+(c===null?t('전체 ','All ')+b.size:esc(Object.hasOwn(names,c)?names[c]:c))+'</button>').join('')
  const labels=models.map(m=>'<strong style="color:'+m.color+'" title="'+esc(m.name)+'">'+esc(m.rankingLabel?.short??m.name)+'</strong>').join('')
  el.innerHTML=`<div class="ssHead"><b>${b.size+t('문항 채점표',' questions')}</b><div class="ssTabs">${tabs}</div><button class="ssClose" type="button" aria-keyshortcuts="Escape" title="Esc">${icon('ChevronUp',18)}${t('채점표 접기','Collapse')}</button></div>
   <div class="ssLegend">${comparing?'<span class="less">＋ '+t('적게 사용','Fewer')+'</span><span class="more">− '+t('많이 사용','More')+'</span>':t('생성 토큰','Generated tokens')}
   ${models.length>2?'<label>'+t('기준 ','Reference ')+'<select>'+models.map((m,i)=>'<option value="'+i+'" '+(i===this.ref?'selected':'')+'>'+esc(m.name)+'</option>').join('')+'</select></label>':''}
   <span class="grow"></span>${['pass','fail','limit'].map(s=>'<span><i class="'+s+'"></i>'+verdict(s)+'</span>').join('')}</div>
   <div class="ssScroll"><div class="ssNames"><small>${t('문항','Question')}</small>${labels}</div>
   ${columns.map(i=>'<button class="ssQuestion" data-q="'+i+'" aria-label="'+esc('#'+(i+1)+' '+(ko?b.pack.items[i].ko:b.pack.items[i].en))+'"><small>'+(i+1)+(questionLevel(b.pack.items[i])?' <em>'+esc(questionLevel(b.pack.items[i]))+'</em>':'')+'</small>'+models.map((_,m)=>'<span data-m="'+m+'"><b></b><i></i></span>').join('')+'</button>').join('')}</div>
   <div class="ssInfo"><div class="grow"></div><button class="ssAnswers">${icon('Layers',15)}${t('답변 비교','Compare answers')}</button></div>`
  el.style.setProperty('--ssRows',String(models.length))
  const scroll=el.querySelector<HTMLElement>('.ssScroll')!
  scroll.onwheel=e=>{
   if(e.ctrlKey||e.shiftKey||e.deltaX||scroll.scrollHeight>scroll.clientHeight)return
   const before=scroll.scrollLeft
   scroll.scrollLeft+=e.deltaY*(e.deltaMode===1?18:1)
   if(scroll.scrollLeft!==before)e.preventDefault()
  }
  el.querySelector<HTMLButtonElement>('.ssClose')!.onclick=()=>this.close()
  el.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((button,i)=>button.onclick=()=>{
   this.tab=categories[i]
   if(this.tab!==null&&b.pack.items[b.idx].category!==this.tab)
    b.openTarget({kind:'history',m:Math.max(0,b.panel.selected),idx:b.pack.items.findIndex(q=>q.category===this.tab)})
   this.build()
  })
  const select=el.querySelector('select')
  if(select)select.onchange=()=>{this.ref=+select.value;this.stamp='';this.update()}
  el.querySelector<HTMLButtonElement>('.ssAnswers')!.onclick=()=>compareAnswers(b,undefined,true)
  el.querySelectorAll<HTMLButtonElement>('[data-q]').forEach(col=>col.onclick=e=>{
   const row=(e.target as HTMLElement).closest<HTMLElement>('[data-m]')
   b.openTarget({kind:'history',idx:Number(col.dataset.q),m:row?Number(row.dataset.m):Math.max(0,b.panel.selected)})
  })
  this.last=-1;this.stamp='';this.update()
 }
 update(){
  if(this.sheet.hidden)return
  const b=this.board
  const current=b.pack.items[b.idx]?.category
  if(this.tab!==null&&current!=null&&current!==this.tab){
   this.tab=current
   this.build()
   return
  }
  const rows=b.lines.map(l=>results(l,b.mode))
  const signature=rows.map(row=>row.map(v=>v.status+(finished(v)?v.tokens:'')).join(',')).join('|')
  const changed=this.stamp!==signature
  if(!changed&&this.last===b.idx)return
  this.stamp=signature
  const selected=this.last!==b.idx
  this.last=b.idx
  const title=(i:number)=>'#'+(i+1)+'  '+(ko?b.pack.items[i].ko:b.pack.items[i].en)
  const view=this.sheet.querySelector<HTMLElement>('.ssScroll')!
  this.sheet.querySelectorAll<HTMLButtonElement>('[data-q]').forEach(col=>{
   const i=Number(col.dataset.q)
   col.setAttribute('aria-current',String(i===b.idx))
   if(selected&&i===b.idx){
    const left=col.offsetLeft,sticky=view.firstElementChild!.clientWidth
    if(left<view.scrollLeft+sticky||left+col.clientWidth>view.scrollLeft+view.clientWidth)
     view.scrollLeft=left-(view.clientWidth+sticky-col.clientWidth)/2
   }
   if(!changed)return
   const tips=[title(i)]
   col.querySelectorAll<HTMLElement>('[data-m]').forEach((cell,m)=>{
    const v=rows[m][i],other=rows[rows.length===2?1-m:this.ref][i]
    const raw=rows.length===1||(rows.length>2&&m===this.ref)
    const d=finished(v)&&finished(other)?Math.round(other.tokens!)-Math.round(v.tokens!):null
    const val=cell.querySelector('b')!
    const text=raw?(finished(v)?fmt(v.tokens!):''):d===null?'':signed(d)
    val.textContent=text
    val.className=raw||!d?'':d>0?'less':'more'
    cell.querySelector('i')!.className=v.status
    tips.push(b.lines[m].run.label+' · '+verdict(v.status)+(finished(v)?' · '+fmt(v.tokens!) +t(' 토큰',' tokens'):''))
   })
   col.title=tips.join('\n')
  })
  const info=this.sheet.querySelector<HTMLElement>('.ssInfo .grow')!
  info.innerHTML='<strong>'+esc(title(b.idx))+'</strong><small>'+b.lines.map((l,m)=>esc(l.run.label)+' · '+(finished(rows[m][b.idx])?fmt(rows[m][b.idx].tokens!)+t(' 토큰',' tokens'):verdict(rows[m][b.idx].status))).join('　　 ')+'</small>'
 }
}
