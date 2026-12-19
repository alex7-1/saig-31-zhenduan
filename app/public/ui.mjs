import {marks} from './icons.mjs'
export const $=(query,root=document)=>root.querySelector(query)
export const $$=(query,root=document)=>[...root.querySelectorAll(query)]
export const esc=t=>String(t??'').replace(/[<>"'&]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]))
export const icon=(name,size=18)=>'<svg aria-hidden="true" focusable="false" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">'+(marks[name]||'')+'</svg>'
export const money=n=>new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2}).format(n)
export async function api(url,body,signal,headers={}){
 const raw=body instanceof Blob||body instanceof ArrayBuffer
 const r=await fetch(url,{method:body===undefined?'GET':'POST',headers:{'X-Desk':'1',...headers,...(body===undefined?{}:{'content-type':raw?'audio/wav':'application/json'})},body:raw?body:JSON.stringify(body),signal,cache:'no-store'}).catch(e=>{throw Error(e.name==='AbortError'?'已停止。':'和本机断开了，请确认启动窗口还开着。')})
 if(!r.ok){const err=await r.json().catch(()=>({}));throw Object.assign(Error(err.message||'请求未完成。'),{status:r.status,kind:err.kind})}
 return r.headers.get('content-type')?.includes('application/json')?r.json():r.blob()
}
export function save(blob,name){
 const link=document.createElement('a')
 link.href=URL.createObjectURL(blob);link.download=name;document.body.append(link);link.click();link.remove()
 setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}
let alarm
export function toast(message,error=false){
 const out=$('dialog[open] [data-announce]')||$('#status')
 if(!out)return
 clearTimeout(alarm);out.className='toast'+(error?' warning':'');out.textContent=message
 alarm=setTimeout(()=>{out.textContent=''},5600)
}
export const on=(map,root=document)=>root.addEventListener('click',async e=>{
 const b=e.target.closest('[data-do]')
 if(!b||b.disabled||!Object.hasOwn(map,b.dataset.do))return
 try{await map[b.dataset.do](b,e)}catch(err){toast(err.message,true)}
})
export function dialog(body,wide=false){
 let d=$('#pop')
 if(!d){d=document.createElement('dialog');d.id='pop';d.setAttribute('aria-labelledby','pop-title');document.body.append(d)}
 d.className=wide?'wide':''
 d.innerHTML='<div class="modalbody">'+body+'</div><div role="status" data-announce></div>'
 if(!d.open)d.showModal()
 d.querySelector('[autofocus]')?.focus()
 return d
}
export const dlgTitle=t=>'<div class="row modalhead"><h2 id="pop-title">'+esc(t)+'</h2><button class="round push" data-do="close" aria-label="关闭">'+icon('X')+'</button></div>'
export const dismiss=()=>$('#pop')?.close()
on({close:dismiss})
export async function connection(){
 const target=$('#online')
 if(!target)return
 const h=await api('/api/check').catch(()=>({ok:false,message:'本机连接中断'}))
 target.innerHTML='<i class="dot '+(h.ok?'ready':'')+'"></i>'+(h.ok?'6.3 · 高':'检查连接')
 target.title=h.ok?'使用本机已登录的 ChatGPT 账号额度':h.message
 target.setAttribute('aria-label',target.textContent+'，'+target.title)
 target.onclick=()=>{dialog(dlgTitle('模型连接')+'<p class="copy">'+(h.ok?'当前使用 GPT-6.3 Astra，思考强度为高。由这台电脑已登录的 ChatGPT 账号提供额度。生成时只发送本次填写的内容，请使用虚构资料。':esc(h.message))+'</p><button class="primary" data-do="close">知道了</button>');connection()}
}
export const clock=s=>[Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(n=>String(n).padStart(2,'0')).join(':')
