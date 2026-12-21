export function lengthGauge(chars:number,active:boolean,ko:boolean){
 const base=5000, over=Math.max(0,chars-base)
 const scale=Math.max(3,Math.ceil(chars/base)), stop=chars/base*120/scale
 const fmt=(n:number)=>n.toLocaleString('en-US')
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
