import {marks} from './icons.mjs'
export const $=(query,root=document)=>root.querySelector(query)
export const $$=(query,root=document)=>[...root.querySelectorAll(query)]
export const esc=t=>String(t??'').replace(/[<>"'&]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]))
export const icon=(name,size=18)=>'<svg aria-hidden="true" focusable="false" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">'+(marks[name]||'')+'</svg>'
export const money=n=>new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2}).format(n)
export async function api(url,body,signal,headers={}){
 const raw=body instanceof Blob||body instanceof ArrayBuffer
 const r=await fetch(url,{method:body===undefined?'GET':'POST',headers:{'X-Desk':'1',...headers,...(body===undefined?{}:{'content-type':raw?'audio/wav':'application/json'})},body:raw?body:JSON.stringify(body),signal,cache:'no-store',redirect:'error'}).catch(e=>{throw Error(e.name==='AbortError'?'已停止。':'网络中断，请检查连接后再试。')})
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
 const h=await api('/api/check').catch(()=>({ok:false,message:'网络暂时中断。'}))
 target.innerHTML='<i class="dot '+(h.ok?'ready':'')+'"></i>'+(h.ok?'Opus 5.5':h.owner?'电脑离线':'连接生成')
 target.title=h.ok?'使用已连接电脑的生成额度':h.message
 target.setAttribute('aria-label',target.textContent+'，'+target.title)
 target.onclick=()=>{dialog(dlgTitle(h.owner?'生成电脑':'连接生成')+'<p class="copy">'+(h.ok?'已连接 Claude Opus 5.5，使用本人密钥额度。请只填写虚构资料。':h.owner?esc(h.message):'请用手机相机扫电脑「线上工作台」里的本人码。普通访问可看样例，不消耗生成额度。')+'</p><button class="primary" data-do="close">知道了</button>');connection()}
}
export const clock=s=>[Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(n=>String(n).padStart(2,'0')).join(':')
