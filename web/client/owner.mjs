import {$,api,esc,dialog,dlgTitle,toast} from './ui.mjs'
import {paint} from './code.mjs'
let version=0
let openClaim
function setup(){
 const foot=$('footer')
 if(!foot||$('#ownerLink'))return
 const btn=document.createElement('button')
 btn.id='ownerLink';btn.textContent='换设备';btn.className='ghost'
 btn.style.cssText='font-size:13px;min-height:40px;padding:6px 12px'
 btn.onclick=()=>pair(btn)
 foot.insertBefore(btn,foot.querySelector('button'))
}
async function pair(trigger){
 if(trigger.disabled)return
 trigger.disabled=true
 try{
  const c=await api('/api/owner-link',{previous:openClaim})
  if(!/^[a-zA-Z0-9_-]{32}$/.test(c.code))throw Error('请换个码。')
  openClaim=c.code
  const d=dialog(dlgTitle('本人码')+'<div style="text-align:center"><canvas id="deviceCode" aria-label="本人专用码" style="width:min(260px,100%);height:auto"></canvas><p class="copy" id="pairLeft" role="status">五分钟内有效</p><p class="copy">只用自己的新设备扫。扫码后可管理资料、使用本人额度。</p></div><div class="row"><button id="newLink" class="secondary">换个码</button><button class="primary push" data-do="close">关闭</button></div>')
  const plate=$('#deviceCode'),timer=$('#pairLeft')
  paint(plate,location.origin+'/#connect='+c.code)
  $('#newLink').onclick=e=>pair(e.currentTarget)
  let seconds=300,interval
  const clean=()=>{
   clearInterval(interval)
   plate.width=1;plate.hidden=true
   d.removeEventListener('close',clean)
   window.removeEventListener('pagehide',clean)
   if(openClaim===c.code){
    openClaim=undefined
    api('/api/owner-link',{previous:c.code,cancel:true}).catch(()=>{})
   }
  }
  interval=setInterval(()=>{
   seconds--
   if(seconds<=0||!plate.isConnected||!d.open||openClaim!==c.code){
    timer.textContent='已过期';clean();return
   }
   timer.textContent='仅用一次 · '+Math.floor(seconds/60)+' 分 '+String(seconds%60).padStart(2,'0')+' 秒'
  },1000)
  d.addEventListener('close',clean,{once:true});window.addEventListener('pagehide',clean,{once:true})
 }catch(e){toast(e.message,true)}
 finally{trigger.disabled=false}
}
export async function connection(){
 const target=$('#online')
 if(!target)return
 const n=++version
 const h=await api('/api/check').catch(()=>({ok:false,owner:document.documentElement.dataset.owner==='yes',message:'网络暂时中断。'}))
 if(n!==version)return
 const cloud=h.source==='cloud'
 if(h.owner)setup()
 // 三站都用 Claude Opus 5.5 和本人密钥额度（D-023）。页面根节点可另写 data-engine 等覆盖。
 const site=document.documentElement.dataset,engine=site.engine||'Opus 5.5',quota=site.quota||'密钥',badge=site.badge||'Opus'
 const title=h.ok?(cloud?'云端生成':'本机生成')+' · '+engine+' · 本人额度':h.owner?h.message:'本人入口'
 target.innerHTML='<i class="dot '+(h.ok?'ready':'')+'"></i>'+(h.ok?(cloud?'云端 · ':'本机 · ')+badge:h.owner?'暂未连接':'本人入口')
 target.title=title
 target.setAttribute('aria-label',target.textContent+'，'+title)
 target.onclick=()=>{
  const how=h.ok?(cloud?'云端已连上 '+engine+'。电脑关机也能用，消耗本人'+quota+'额度。':'当前由电脑生成，使用本人'+quota+'的 '+engine+'额度。'):h.owner?h.message:'首次请扫「线上工作台」里的本人码。已连接的手机可在页脚点「换设备」。公开试用不消耗额度。'
  dialog(dlgTitle(h.owner?'生成状态':'本人入口')+'<p class="copy">'+esc(how)+'</p><button class="primary" data-do="close">知道了</button>')
  connection()
 }
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)connection()})
