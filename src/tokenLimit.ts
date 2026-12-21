import {t} from './ui'

export function tokenShortcuts(input:HTMLInputElement) {
  const row=document.createElement('div')
  row.style.cssText='display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:8px 0'
  row.append(t('최대 출력 토큰','Max output tokens'))
  for(const k of [32,64,128]){
    const b=document.createElement('button')
    b.type='button'
    b.className='tiny'
    b.textContent=k+'K'
    b.title=String(k*1024)
    b.onclick=()=>{
      if(input.readOnly||input.disabled)return
      input.value=String(k*1024)
      input.dispatchEvent(new Event('input',{bubbles:true}))
    }
    row.append(b)
  }
  const hint=document.createElement('small')
  hint.textContent=t('직접 입력 가능 · 서버 한도 초과 시 요청이 거절될 수 있습니다.','Custom values allowed. The server may reject oversized requests.')
  row.append(hint)
  return row
}
