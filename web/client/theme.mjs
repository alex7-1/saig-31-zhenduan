// 明暗模式（三站共用，普通脚本，放在 <head> 里同步执行，首屏前就定好颜色，不闪白）。
// 规则：默认跟随系统；点页头按钮后记住选择（localStorage 键 saig-theme，值 light / dark）。
// 在 <html> 上设 data-theme 和 color-scheme，深色样式见本站 theme.css。
(function(){
 var root=document.documentElement,key='saig-theme'
 var media=window.matchMedia?window.matchMedia('(prefers-color-scheme: dark)'):null
 function saved(){try{var v=localStorage.getItem(key);return v==='light'||v==='dark'?v:''}catch(e){return ''}}
 function system(){return media&&media.matches?'dark':'light'}
 function label(button){
  var dark=root.getAttribute('data-theme')==='dark'
  button.setAttribute('aria-label',dark?'切换到浅色模式':'切换到深色模式')
  button.title=dark?'现在是深色，点一下换浅色':'现在是浅色，点一下换深色'
 }
 function apply(mode){
  root.setAttribute('data-theme',mode)
  root.style.colorScheme=mode
  var button=document.getElementById('theme-toggle')
  if(button)label(button)
 }
 apply(saved()||system())
 if(media){
  var follow=function(){if(!saved())apply(system())}
  if(media.addEventListener)media.addEventListener('change',follow)
  else if(media.addListener)media.addListener(follow)
 }
 // 同站另开的窗口跟着换。
 window.addEventListener('storage',function(e){if(e.key===key)apply(saved()||system())})
 var sun='<svg class="theme-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>'
 var moon='<svg class="theme-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>'
 function setup(){
  var button=document.getElementById('theme-toggle')
  if(!button){
   // 页面没写按钮时（如 30 顾客页），放进页头；没有页头就放在页面右上角。
   button=document.createElement('button')
   button.type='button'
   button.id='theme-toggle'
   button.className='theme-toggle'
   var slot=document.querySelector('[data-theme-slot]')||document.querySelector('body>header')
   if(slot)slot.appendChild(button)
   else{button.classList.add('theme-float');document.body.appendChild(button)}
  }
  if(!button.querySelector('svg'))button.innerHTML=moon+sun+'<span class="theme-to-dark">深色</span><span class="theme-to-light">浅色</span>'
  label(button)
  button.addEventListener('click',function(){
   var next=root.getAttribute('data-theme')==='dark'?'light':'dark'
   try{localStorage.setItem(key,next)}catch(e){}
   apply(next)
  })
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',setup)
 else setup()
})()
