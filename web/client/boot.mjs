import {api,esc} from './ui.mjs'
const main=document.getElementById('main')
const code=location.hash.match(/^#connect=([a-zA-Z0-9_-]{32})$/)?.[1]
const employee=location.hash.startsWith('#seat=')||location.hash==='#seat'
if(code)history.replaceState(null,'',location.pathname)
try{
 if(!employee){
  const info=await api('/api/start',code?{code}:{})
  document.documentElement.dataset.owner=info.owner?'yes':'no'
  document.documentElement.dataset.start=code?'paired':'visit'
  if(info.owner){
   const leave=document.createElement('button')
   leave.textContent='退出本人'
   leave.className='ghost'
   leave.style.cssText='font-size:13px;min-height:40px;padding:6px 12px'
   leave.onclick=async()=>{
    if(!confirm('退出后需要重新扫本人码。确认退出？'))return
    try{await api('/api/start',{action:'leave'});location.replace('/')}catch{leave.textContent='请重试'}
   }
   document.querySelector('footer')?.append(leave)
  }
 }
 await import('./app.mjs')
}catch(e){
 const message=e.status?e.message:'网络暂时不通，请稍后再试。'
 main.innerHTML='<section style="max-width:440px;margin:10vh auto"><h1 style="font-size:28px">暂未连接</h1><p style="line-height:1.75">'+esc(message)+'</p><a class="button primary" href="/">返回首页</a></section>'
}
