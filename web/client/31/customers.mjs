import {$,esc as e,on,api,toast,save,dialog,dlgTitle,dismiss} from './ui.mjs'
import {paint} from './code.mjs'
const accountRequest=(op,fields={})=>api('/api/account',{op,...fields})
const back=(op,fields={})=>api('/api/customers',{op,...fields})
const stages=['新客户','已沟通','出方案','试用中','已成交','暂缓']
const when=t=>new Date(t).toLocaleDateString('zh-CN')
const today=()=>new Date(Date.now()+28800000).toISOString().slice(0,10)
const title=(t,body)=>dialog(dlgTitle(t)+body)
const btn=(a,t,primary=false)=>`<button type="button" class="${primary?'primary':'secondary'}" data-do="${a}">${e(t)}</button>`
const input=(label,name,value='',attributes='')=>`<label class="stack">${label}<input name="${name}" value="${e(value)}" ${attributes}></label>`
const options=stage=>stages.map(x=>`<option ${stage===x?'selected':''}>${x}</option>`).join('')
const wrap=(body,label)=>`<form class="stack member-form">${body}<button class="primary" type="submit">${label}</button></form>`
function submit(fn){
 const form=$('dialog[open] .member-form')||$('#main .member-form')
 form.onsubmit=async ev=>{
  ev.preventDefault()
  const b=form.querySelector('button[type=submit]')
  if(b.disabled)return
  b.disabled=true
  try{await fn(Object.fromEntries(new FormData(form)))}
  catch(err){toast(err.message,true)}
  finally{b.disabled=false}
 }
}
const fields=member=>input('企业代称（选填）','company',member?.company,'maxlength="32" autocomplete="off"')+input('行业（选填）','industry',member?.industry,'maxlength="32" autocomplete="off"')
function pwd(name='password',current=true){
 let label='当前密码',completion='current-password'
 if(!current){
  label='设置密码'
  completion='new-password'
 }
 return input(label,name,'',`type="password" required minlength="8" maxlength="96" placeholder="至少 8 位，请勿复用其他密码" autocomplete="${completion}"`)
}
export function customerTools({draw,reset,change,readPlan,plan,busy}){
 const owner=document.documentElement.dataset.owner==='yes'
 let me={access:owner,member:null},entryIssue='',seq=0,pendingSave=null
 const account=$('#online')
 // 另一台设备改密或顾问暂停账号后，本页不再用旧身份读写。
 const stamp=p=>p?.viewTag||p?.member?.login||''
 async function sync(prompt=false){
  if(owner||location.hash.startsWith('#try='))return false
  const was=me,n=++seq
  let next
  try{next=await accountRequest('open')}
  catch(err){
   if(err.status!==401)return false
   try{
    if((await api('/api/start',{})).owner){location.reload();return true}
    next=await accountRequest('open')
   }catch{return false}
  }
  if(n!==seq||me!==was)return false
  const changed=stamp(next)!==stamp(was)
  if(!changed&&!!next.access===!!was.access)return false
  me=next;entryIssue=''
  if(changed){
   pendingSave=null;dismiss();reset()
   if(location.hash==='#result')history.replaceState(null,'',location.pathname+'#talk')
  }
  badge();draw()
  if(changed&&!me.member&&prompt)login(false)
  toast(changed?(me.member?'已切换账号。':'登录已失效，请重新登录。'):(me.access?'体验已恢复。':'请扫最新体验码。'),!me.member)
  return true
 }
 async function call(op,fields={}){
  if(op==='open')return accountRequest(op,fields)
  ++seq
  const current=me
  try{
   return await accountRequest(op,{...fields,...(me.viewTag?{viewTag:me.viewTag}:{})})
  }catch(err){
   if(current===me&&[401,403,409].includes(err.status)&&await sync(true)){
    err.message=me.member?'账号或权限有变化，请重新确认。':'请重新登录。'
   }
   throw err
  }
 }
 if(!owner){
  const resume=()=>{if(me.member&&!busy()&&!document.hidden)sync().catch(()=>{})}
  document.addEventListener('visibilitychange',resume)
  window.addEventListener('pageshow',ev=>{if(ev.persisted)resume()})
 }
 const refresh=async()=>{
  const hash=location.hash
  const scan=hash.startsWith('#try=')
  if(scan)history.replaceState(null,'',location.pathname+'#talk')
  if(owner)return
  const number=++seq
  try{
   const next=await call('open',scan?{pass:hash.slice(5)}:{})
   if(number!==seq)return
   if(me.member?.login&&next.member?.login!==me.member.login)reset()
   me=next;entryIssue=''
  }catch(err){
   entryIssue=err.message
   if(scan)me=await call('open').catch(()=>({access:false,member:null}))
  }
  badge()
 }
 function badge(){
  if(owner)return
  document.documentElement.dataset.trial=me.access?'yes':'no'
  account.textContent=me.member?'我的账号':me.access?'登录注册':'登录'
  account.setAttribute('aria-label',account.textContent)
  account.onclick=()=>busy()?toast('请先等当前操作完成。',true):me.member?library().catch(err=>toast(err.message,true)):login(false)
 }
 function login(register,saveAfter=null){
  pendingSave=saveAfter
  const creating=register&&me.access
  const panel=input('账号','login','','required minlength="3" maxlength="24" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="自取昵称，不用手机号" autofocus')+
   (creating?pwd('password',false):input('密码','password','','type="password" required minlength="8" maxlength="96" autocomplete="current-password"'))+
   (creating?`<details><summary>企业资料（选填）</summary>${fields()}</details><label class="row"><input name="agree" style="width:auto" type="checkbox" required>同意用账号和企业资料跟进</label><p class="copy">只用虚构资料。访谈原文不保存，方案由你选择是否保存。</p>`:'')
  title(creating?'注册账号':'客户登录',wrap(panel,creating?'注册并登录':'登录')+
   (me.access?btn(creating?'login':'signup',creating?'已有账号':'注册账号'):'<p class="copy">首次使用请先扫专用体验码。</p>'))
  submit(async data=>{
   const intent=pendingSave
   me=await call(creating?'register':'login',{...data,agree:data.agree==='on'})
   pendingSave=null;badge();dismiss();draw()
   if(intent&&intent===plan())return storePlan(intent)
   toast(me.access?'已登录。':'已登录，可查看历史方案。新访谈请扫最新体验码。')
  })
 }
 async function storePlan(r){
  if(!r||r.example)throw Error('请先生成自己的方案。')
  if(!me.member)return login(true,r)
  title('保存方案','<p class="copy">将这份报告存入你的账号，含报告内的业务摘要、代称和预算。只有你能在账号里打开。</p>'+btn('saveYes','确认保存',true))
  pendingSave=r
 }
 async function library(){
  const m=await call('library')
  me=m;badge()
  title('我的账号',`<h3>${e(m.member.login)}</h3><div class="row flex">${btn('profile','改资料')}${btn('password','改密码')}${btn('logout31','退出登录')}</div>
  <h3>我的方案</h3><div class="stack">${m.plans.map(r=>`<div class="row flex"><button type="button" class="secondary grow" data-do="read31" data-key="${e(r.id)}">${e(r.label)} · ${when(r.created)}</button><button type="button" class="ghost" data-do="remove31" data-key="${e(r.id)}">删除</button></div>`).join('')||'<p class="copy">出方案后点「存到账号」，就能在这里找到。</p>'}</div>${btn('erase31','注销账号')}`)
 }
 function logout(){
  dismiss();reset();badge();change('talk')
 }
 function changePassword(erase=false){
  title(erase?'注销账号':'修改密码',wrap((erase?'<p class="copy">账号、跟进档案和已存方案将被永久删除。</p>':'')+pwd()+(erase?'':pwd('next',false)),erase?'确认注销':'确认修改'))
  submit(async body=>{
   me=await call(erase?'erase':'changePassword',body)
   if(erase)logout()
   else {dismiss();toast('密码已修改，其他设备已退出。')}
  })
 }
 const demo=[
  {id:'a',login:'青砾演示',company:'青砾精工',industry:'零件加工',stage:'已沟通',follow:today(),active:1,history:[{note:'演示记录。下一次对照新版图纸与车间旧单。',stage:'已沟通',created:Date.now()}]},
  {id:'b',login:'麦浪演示',company:'麦浪烘焙',industry:'连锁烘焙',stage:'新客户',follow:'',active:1,history:[]},
  {id:'c',login:'港湾演示',company:'港湾维保',industry:'设备维修',stage:'出方案',follow:'',active:1,history:[]}
 ]
 let view=0,filter={keyword:'',stage:'',page:0},selected=null,openingCode=null
 const simulated=()=>location.hash==='#demo'
 const inDesk=()=>simulated()||(owner&&location.hash==='#customers')
 async function list(){
  if(!inDesk())return
  const test=simulated(),n=++view,host=$('#main')
  const needle=filter.keyword.toLowerCase()
  const rows=demo.filter(x=>(!filter.stage||filter.stage===x.stage)&&[x.company,x.industry,x.login].join(' ').toLowerCase().includes(needle))
  if(!test)host.innerHTML='<section class="interview-card" role="status">正在加载客户</section>'
  const data=test?{rows,count:rows.length,page:0}:await back('list',filter)
  if(n!==view||!inDesk()||test!==simulated())return
  host.innerHTML=`<section class="interview-card" style="margin:22px 0">
   <div class="section-head"><div><h1 class="section-title">${test?'客户管理演示':'客户管理'}</h1>
   <p class="copy">${test?'虚构客户，刷新后复原。':'注册客户 · '+data.count+' 位'}</p></div>
   <div class="row flex">${test?(owner?'<a class="secondary" href="#customers">正式后台</a>':''):`${btn('invitation','体验码',true)}<a class="secondary" href="#demo">看演示</a>`}<a class="secondary" href="#talk">返回访谈</a></div></div>
   ${wrap(`<div class="row flex"><input name="keyword" aria-label="搜索客户" class="grow" maxlength="36" placeholder="搜账号、代称或行业" value="${e(filter.keyword)}">
   <select name="stage" aria-label="按阶段筛选"><option value="">全部阶段</option>${options(filter.stage)}</select></div>`,'筛选')}
   <div class="stack" id="customerRows">${data.rows.map(x=>`<button class="transcript-item" style="border-color:var(--line);overflow-wrap:anywhere" data-do="detail31" data-key="${e(x.id)}">
    <span class="transcript-item-top"><strong>${e(x.company||x.login)}</strong><span class="transcript-edit-tag">${x.active?e(x.stage):'已暂停'}</span></span>
    <span class="copy">${e(x.industry||'未填行业')} · ${e(x.login)} · ${x.follow?(x.follow<=today()?'待跟进 ':'下次 ')+e(x.follow):'未约时间'}</span></button>`).join('')||'<p class="copy">没有符合条件的客户。</p>'}</div>
    <div class="row flex">${data.page?btn('prev31','上一页'):''}${(data.page+1)*30<data.count?btn('next31','下一页'):''}</div></section>`
  submit(async data=>{filter={...data,page:0};await list()})
 }
 async function detail(id){
  if(!inDesk())return
  const test=simulated(),n=++view
  const person=test?demo.find(x=>x.id===id):null
  const {customer:c,history}=test?{customer:person,history:person.history}:await back('detail',{id})
  if(n!==view||!inDesk()||test!==simulated())return
  selected={...c,test}
  title((test?'演示 · ':'')+(c.company||c.login),`<p class="copy">${e(c.login)} · ${e(c.industry||'未填行业')}</p>`+
   wrap(`<label class="stack">跟进阶段<select name="stage">${options(c.stage)}</select></label>`+input('下次跟进','follow',c.follow,'type="date"')+
    '<label class="stack">跟进记录<textarea name="note" rows="3" maxlength="280" placeholder="只写业务进展，不填联系方式"></textarea></label>','保存跟进')+
   `<h3>历史记录</h3><div class="stack">${history.map(x=>`<div class="copy" style="overflow-wrap:anywhere"><strong>${when(x.created)} · ${e(x.stage)}</strong>${x.follow?' · 下次 '+e(x.follow):''}<br>${e(x.note||'已更新跟进安排')}</div>`).join('')||'暂无记录'}</div>`+
   (test?'':btn('status31',c.active?'暂停账号':'恢复账号')))
  submit(async b=>{
   if(test){
    person.history.unshift({...b,created:Date.now()});Object.assign(person,{stage:b.stage,follow:b.follow})
   }else await back('update',{...b,id,revision:c.revision})
   dismiss();await list();toast(test?'演示记录已更新。':'跟进已保存。')
  })
 }
 async function invite(op='show'){
  if(!owner||location.hash!=='#customers')return
  const v=await back(op,openingCode||{})
  if(location.hash!=='#customers')return
  openingCode={epoch:v.epoch,enabled:v.enabled}
  const d=title('专用体验码',(v.enabled?'<canvas id="trialQR" aria-label="扫码直接访谈" style="display:block;width:min(280px,100%);height:auto;margin:auto"></canvas><p class="copy">扫码即可使用诊断、听写和下载。消耗你的生成额度。只给受邀体验的人看。</p>':'<p class="copy">体验已暂停，已有客户仍可登录查看已存方案。</p>')+
   '<div class="row flex">'+(v.enabled?btn('qrDownload','保存图片',true)+btn('qrStop','暂停体验'):btn('qrStart','开启体验',true))+btn('qrNew','更换体验码')+'</div>')
  if(v.enabled){
   const el=$('#trialQR')
   paint(el,location.origin+'/#try='+v.pass)
   d.addEventListener('close',()=>{el.width=1},{once:true})
  }
 }
 on({
  signup:()=>login(true,pendingSave),login:()=>login(false,pendingSave),store31:()=>storePlan(plan()),
  async saveYes(b){
   if(b.disabled||pendingSave!==plan())return
   b.disabled=true
   try{
    const v=await call('save',{plan:pendingSave})
    pendingSave=null;dismiss();toast(v.duplicate?'这份已经存过了。':'已存入我的方案。')
   }finally{b.disabled=false}
  },
  profile(){title('客户资料',wrap(fields(me.member),'保存资料'));submit(async data=>{me=await call('profile',data);await library()})},
  password:()=>changePassword(),erase31:()=>changePassword(true),
  logout31(){title('退出登录','<p class="copy">未保存的访谈会清空。</p>'+btn('leave31','确认退出',true))},
  async leave31(){me=await call('logout');logout()},
  async read31(b){
   if(busy())return toast('请先等当前分析完成。',true)
   const {plan}=await call('read',{id:b.dataset.key})
   dismiss();readPlan(plan)
  },
  remove31(b){
   const id=b.dataset.key
   const d=title('删除方案','<p class="copy">删除后不能恢复。</p><button id="removeYes" class="primary">确认删除</button>')
   d.querySelector('#removeYes').onclick=async()=>{try{await call('remove',{id});await library()}catch(err){toast(err.message,true)}}
  },
  async detail31(b){await detail(b.dataset.key)},
  prev31(){filter.page--;return list()},next31(){filter.page++;return list()},
  status31(){if(!selected.test)title(selected.active?'暂停账号':'恢复账号',btn('statusConfirm','确认',true))},
  async statusConfirm(){
   if(!owner||simulated()||selected.test)return
   await back('enabled',{id:selected.id,revision:selected.revision,active:!selected.active})
   dismiss();await list()
  },
  invitation:()=>invite(),qrStart:()=>invite('resume'),qrStop:()=>invite('pause'),
  qrNew(){title('更换体验码','<p class="copy">旧码和之前的体验通行将失效。客户可保留已存方案，重新扫码后继续生成。</p>'+btn('qrConfirm','换新码',true))},
  qrConfirm:()=>invite('rotate'),
  qrDownload(){const el=$('#trialQR');el?.toBlob(b=>{if(b)save(b,'见微诊断-专用体验码.png')})}
 })
 function enter(){
  if(!inDesk())return false
  filter={keyword:'',stage:'',page:0}
  list().catch(err=>{if(inDesk())$('#main').textContent=err.message})
  return true
 }
 return {owner,init:refresh,sync,guest:()=>!owner&&!me.access,issue:()=>entryIssue,login:()=>login(false),enter,
  controls:()=>owner?'<a class="btn btn-outline btn-sm" href="#customers">客户管理</a>':'<a class="btn btn-outline btn-sm" href="#demo">后台演示</a>',
  badge,member:()=>!!me.member}
}
