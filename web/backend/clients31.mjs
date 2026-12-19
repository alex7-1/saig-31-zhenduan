// 31 的专用体验码只授予诊断能力。客户登录、体验和设备管理是三种不同权限。
import {scrypt,createHmac,timingSafeEqual} from 'node:crypto'
import {promisify} from 'node:util'
import {rand,digest,check,problem} from './base.mjs'
import {checkedPlan,validBrief} from '../31/engine.mjs'
import {textProblem} from '../31/public/brief.mjs'
const derive=promisify(scrypt)
const stages=['新客户','已沟通','出方案','试用中','已成交','暂缓']
const minimal='请输入 3 至 24 位账号，可用中文、字母、数字和下划线。'
function field(v,max,required=false){
 check(typeof v==='string'&&v.trim().length<=max&&(!required||v.trim())&&!/[\x00-\x1f<>]/.test(v),'请检查内容和字数。')
 const s=v.trim()
 check(!textProblem(s),'请只填业务代称，不要填个人信息或收益承诺。')
 return s
}
function username(v){
 const name=field(v,24,true).normalize('NFKC').toLowerCase()
 check(/^[\p{Script=Han}a-z0-9_]{3,24}$/u.test(name)&&!/^\d+$/.test(name)&&!textProblem(name),minimal)
 return name
}
const owner=d=>d.space==='owner'&&d.remoteId===undefined
const accountError='账号或密码不正确，或账号已暂停。'
function terms(body){
 const stage=body.stage,date=body.follow
 check(stages.includes(stage),'请选择跟进阶段。')
 check(typeof date==='string'&&(!date||(/^20\d\d-\d\d-\d\d$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date)),'请选择跟进日期。')
 return {stage,date,note:field(body.note,280)}
}
export function clientDesk({db,identity}){
 const {sql,transaction}=db
 transaction(()=>{
  for(const statement of [
   'CREATE TABLE IF NOT EXISTS invite31 (id INTEGER PRIMARY KEY CHECK(id=1), seed TEXT NOT NULL, epoch INTEGER NOT NULL, enabled INTEGER NOT NULL)',
   "CREATE TABLE IF NOT EXISTS customers31 (id TEXT PRIMARY KEY, login TEXT UNIQUE NOT NULL, salt TEXT NOT NULL, verifier TEXT NOT NULL, company TEXT NOT NULL, industry TEXT NOT NULL, epoch INTEGER NOT NULL, created INTEGER NOT NULL, stage TEXT NOT NULL DEFAULT '新客户', follow TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1, revision INTEGER NOT NULL DEFAULT 1, changed INTEGER NOT NULL)",
   'CREATE TABLE IF NOT EXISTS access31 (tag TEXT PRIMARY KEY REFERENCES devices(tag) ON DELETE CASCADE, epoch INTEGER NOT NULL, customer TEXT REFERENCES customers31(id) ON DELETE CASCADE)',
   'CREATE TABLE IF NOT EXISTS plans31 (id TEXT PRIMARY KEY, customer TEXT NOT NULL REFERENCES customers31(id) ON DELETE CASCADE, stamp TEXT NOT NULL, label TEXT NOT NULL, report TEXT NOT NULL, created INTEGER NOT NULL, UNIQUE(customer,stamp))',
   'CREATE TABLE IF NOT EXISTS notes31 (id INTEGER PRIMARY KEY, customer TEXT NOT NULL REFERENCES customers31(id) ON DELETE CASCADE, stage TEXT NOT NULL, follow TEXT NOT NULL, note TEXT NOT NULL, created INTEGER NOT NULL)',
   'CREATE INDEX IF NOT EXISTS owner31 ON access31(customer)',
   'CREATE INDEX IF NOT EXISTS timeline31 ON notes31(customer, id)'
  ])sql(statement).run()
  sql('INSERT OR IGNORE INTO invite31 VALUES (1,?,1,0)').run(rand(32))
 })
 const invitation=()=>sql('SELECT * FROM invite31 WHERE id=1').get()
 const keyFor=v=>createHmac('sha256',v.seed).update('31/experience/'+v.epoch).digest('base64url')
 const scope=tag=>sql('SELECT a.epoch,a.customer,c.login,c.company,c.industry,c.active FROM access31 a LEFT JOIN customers31 c ON c.id=a.customer WHERE tag=?').get(tag)
 const bind=(tag,epoch,id=null)=>sql('INSERT OR REPLACE INTO access31(tag,epoch,customer) VALUES(?,?,?)').run(tag,epoch,id)
 const available=(s,v=invitation())=>!!(s&&v.enabled&&s.epoch===v.epoch&&(!s.customer||s.active))
 // 账号上下文只为辨认旧页面。权限仍以当前服务端会话为准。
 const viewTag=s=>s?.customer&&s.active?digest(s.customer).slice(0,24):''
 const profile=d=>{
  const s=scope(d.tag)
  return {access:owner(d)||available(s),viewTag:viewTag(s),member:s?.customer&&s.active?{login:s.login,company:s.company,industry:s.industry}:null}
 }
 const limits=new Map()
 function limit(key,n,span){
  const t=Date.now(),a=limits.get(key)
  if(!a||t>=a.end){
   if(limits.size>8000)for(const [k,v] of limits)if(t>=v.end)limits.delete(k)
   check(limits.size<16000,'体验人数较多，请稍后再试。',429)
   limits.set(key,{end:t+span,n:1})
  }else check(++a.n<=n,'操作较频繁，请稍后再试。',429)
 }
 function allow(d,kind,input,charge=false){
  if(d.remoteId!==undefined||d.space==='owner')return false
  if(!(['pdf','voice'].includes(kind)||(kind==='ask'&&input?.mode==='interview')))return false
  const s=scope(d.tag)
  if(!available(s))return false
  // 体验码访客默认不进模型队列（D-023 更正）：在排队、占用和计数之前就挡下。
  if(kind==='ask')check(visitorCap()>0,closed,503)
  if(charge){
   const cap=kind==='voice'?120:kind==='pdf'?20:15
   limit(kind+':'+(s.customer||d.tag),cap,600000)
   limit(kind+':global',cap*4,600000)
   if(kind==='ask')perDay()
  }
  return true
 }
 // 体验码访客多在中国大陆。Anthropic 地区条款不允许向这些终端用户提供 Claude（D-023 更正），所以默认 0 次＝关闭。
 // 只有本人发起的生成走 Claude。代码留着：VISITOR_DAILY_LIMIT 设成正整数才按每站每天上限放行，按北京时间换日，本人不计。
 // 关闭或到上限时只提示看样例报告，填写内容由页面保留。
 const closed='体验版不做在线分析，可先看三份样例报告。回答还在。'
 function visitorCap(){
  const raw=process.env.VISITOR_DAILY_LIMIT,set=raw===undefined||!raw.trim()?0:Number(raw)
  return Number.isInteger(set)&&set>0?set:0
 }
 const today={day:'',n:0}
 function perDay(){
  const most=visitorCap()
  check(most>0,closed,503)
  const day=new Date(Date.now()+8*3600000).toISOString().slice(0,10)
  if(today.day!==day){today.day=day;today.n=0}
  check(today.n<most,'今天的体验次数已用完，可先看三份样例报告，明天再试。',429)
  today.n++
 }
 const adminOnly=d=>check(owner(d),'仅管理设备可用。',403)
 let hashing=0
 async function secret(pwd,salt){
  check(typeof pwd==='string'&&pwd.length>=8&&pwd.length<=96&&pwd.trim().length>=8,'密码请用 8 至 96 个字符。')
  check(hashing<2,'正在处理其他登录，请稍后重试。',429)
  hashing++
  try{return (await derive(pwd,salt,64,{N:32768,r:8,p:3,maxmem:67108864})).toString('hex')}
  finally{hashing--}
 }
 const rowById=id=>sql('SELECT * FROM customers31 WHERE id=?').get(id)
 const listPlans=id=>sql('SELECT id,label,created FROM plans31 WHERE customer=? ORDER BY created DESC').all(id)
 const loginRecord=(d,s)=>{
  check(s?.customer&&s.active&&identity.valid(d.tag),'请先登录客户账号。',403)
  return s.customer
 }
 async function account(d,b){
  const now=Date.now(),s=scope(d.tag),op=b.op
  if(op==='open'){
   if(b.pass&&!owner(d)){
    limit('scan:'+d.tag,20,60000)
    const v=invitation()
    check(typeof b.pass==='string'&&/^[\w-]{43}$/.test(b.pass)&&v.enabled&&timingSafeEqual(Buffer.from(keyFor(v)),Buffer.from(b.pass)),'体验码已停用或换新，请扫最新的码。',403)
    check(!s?.customer||s.active,'账号已暂停。',403)
    bind(d.tag,v.epoch,s?.customer)
    if(s?.customer)sql('UPDATE customers31 SET epoch=? WHERE id=?').run(v.epoch,s.customer)
   }
   return profile(d)
  }
  check(!owner(d),'请用独立的客户浏览器体验。',403)
  if(Object.hasOwn(b,'viewTag'))check(b.viewTag===viewTag(s),'登录身份有变化，请重新确认。',409)
  if(op==='logout'){sql('DELETE FROM access31 WHERE tag=?').run(d.tag);return profile(d)}
  if(op==='register'||op==='login'){
   check(!s?.customer,'请先退出当前账号。',409)
   const creating=op==='register'
   if(creating)check(available(s),'请先扫专用体验码。',403)
   const login=username(b.login)
   limit('login:'+d.tag,12,300000);limit('user:'+digest(login),12,300000);limit('logins',180,300000)
   const existing=sql('SELECT id,salt,verifier FROM customers31 WHERE login=?').get(login)
   const salt=creating?rand():existing?.salt||rand()
   const verifier=await secret(b.password,salt)
   check(identity.valid(d.tag)&&!scope(d.tag)?.customer,'请刷新后重试。',409)
   transaction(()=>{
    if(creating){
     const current=scope(d.tag)
     check(available(current),'请重新扫码。',403)
     check(b.agree===true,'请确认账号资料的用途。')
     const company=field(b.company||'',32),industry=field(b.industry||'',32),id=rand(16)
     const result=sql('INSERT OR IGNORE INTO customers31 (id,login,salt,verifier,company,industry,epoch,created,changed) VALUES (?,?,?,?,?,?,?,?,?)').run(id,login,salt,verifier,company,industry,current.epoch,now,now)
     check(result.changes===1,'这个账号已使用，请换一个或登录。',409)
     bind(d.tag,current.epoch,id)
    }else{
     const found=existing&&rowById(existing.id)
     check(found?.active&&found.salt===salt&&timingSafeEqual(Buffer.from(verifier),Buffer.from(found.verifier)),accountError,403)
     const epoch=available(scope(d.tag))?scope(d.tag).epoch:found.epoch
     bind(d.tag,epoch,found.id)
     if(epoch!==found.epoch)sql('UPDATE customers31 SET epoch=? WHERE id=?').run(epoch,found.id)
    }
   })
   return profile(d)
  }
  const id=loginRecord(d,s)
  if(op==='library')return {...profile(d),plans:listPlans(id)}
  if(op==='profile'){
   sql('UPDATE customers31 SET company=?,industry=?,changed=?,revision=revision+1 WHERE id=?').run(field(b.company,32),field(b.industry,32),now,id)
   return profile(d)
  }
  if(op==='changePassword'||op==='erase'){
   limit('change:'+id,8,300000)
   const user=rowById(id)
   const prior=await secret(b.password,user.salt)
   check(timingSafeEqual(Buffer.from(prior),Buffer.from(user.verifier)),accountError,403)
   const salt=rand(),next=op==='changePassword'?await secret(b.next,salt):''
   check(loginRecord(d,scope(d.tag))===id&&rowById(id)?.salt===user.salt,'请重新登录。',403)
   transaction(()=>{
    if(op==='erase')sql('DELETE FROM customers31 WHERE id=?').run(id)
    else{
     sql('UPDATE customers31 SET salt=?,verifier=? WHERE id=?').run(salt,next,id)
     sql('DELETE FROM access31 WHERE customer=? AND tag<>?').run(id,d.tag)
    }
   })
   return profile(d)
  }
  if(op==='save'){
   check(available(s),'请扫最新体验码。',403)
   check(b.plan&&typeof b.plan==='object'&&!b.plan.example,'请先生成自己的方案。')
   const plan=checkedPlan(validBrief(b.plan),b.plan)
   const json=JSON.stringify(plan),stamp=digest(json)
   const found=sql('SELECT id FROM plans31 WHERE customer=? AND stamp=?').get(id,stamp)
   if(found)return {saved:true,duplicate:true}
   limit('save:'+id,30,600000)
   check(listPlans(id).length<100,'已存 100 份，请先删除不需要的方案。',409)
   sql('INSERT INTO plans31 VALUES(?,?,?,?,?,?)').run(rand(16),id,stamp,plan.name,json,now)
   return {saved:true}
  }
  if(op==='read'||op==='remove'){
   check(typeof b.id==='string','请选择方案。')
   const v=sql('SELECT report FROM plans31 WHERE id=? AND customer=?').get(b.id,id)
   check(v,'未找到该方案。',404)
   if(op==='read')return {plan:JSON.parse(v.report)}
   sql('DELETE FROM plans31 WHERE id=? AND customer=?').run(b.id,id)
   return {removed:true}
  }
  problem('未知操作。',404)
 }
 function admin(d,b){
  adminOnly(d)
  const op=b.op
  if(['show','pause','resume','rotate'].includes(op)){
   const v=invitation()
   if(op!=='show'){
    check(b.epoch===v.epoch&&b.enabled===!!v.enabled,'体验码刚刚更新，请重新打开。',409)
    sql('UPDATE invite31 SET enabled=?,epoch=epoch+? WHERE id=1').run(op==='pause'?0:1,op==='rotate'?1:0)
   }
   const x=invitation()
   return {enabled:!!x.enabled,epoch:x.epoch,...(x.enabled?{pass:keyFor(x)}:{})}
  }
  const cols='id,login,company,industry,stage,follow,active,created,revision,changed'
  if(op==='list'){
   const page=Number.isSafeInteger(b.page)&&b.page>=0&&b.page<100000?b.page:0
   const keyword=field(b.keyword||'',36).toLowerCase()
   const stage=stages.includes(b.stage)?b.stage:''
   const where=" WHERE (?='' OR stage=?) AND instr(lower(login||' '||company||' '||industry),?)>0"
   const count=sql('SELECT COUNT(*) AS n FROM customers31'+where).get(stage,stage,keyword).n
   const rows=sql('SELECT '+cols+' FROM customers31'+where+' ORDER BY changed DESC,id LIMIT 30 OFFSET ?').all(stage,stage,keyword,page*30)
   return {rows,count,page,enabled:!!invitation().enabled}
  }
  check(typeof b.id==='string','请选择客户。')
  const customer=sql('SELECT '+cols+' FROM customers31 WHERE id=?').get(b.id)
  check(customer,'没有这位客户。',404)
  if(op==='detail')return {customer,history:sql('SELECT stage,follow,note,created FROM notes31 WHERE customer=? ORDER BY id DESC').all(b.id)}
  check(customer.revision===b.revision,'客户资料已更新，请重新打开。',409)
  if(op==='enabled'){
   check(typeof b.active==='boolean','请选择账号状态。')
   transaction(()=>{
    sql('UPDATE customers31 SET active=?,changed=?,revision=revision+1 WHERE id=?').run(b.active?1:0,Date.now(),b.id)
    if(!b.active)sql('DELETE FROM access31 WHERE customer=?').run(b.id)
   })
   return {ok:true}
  }
  if(op==='update'){
   const {stage,date,note}=terms(b)
   check(note||stage!==customer.stage||date!==customer.follow,'请先写记录或修改阶段、日期。')
   transaction(()=>{
    sql('UPDATE customers31 SET stage=?,follow=?,changed=?,revision=revision+1 WHERE id=?').run(stage,date,Date.now(),b.id)
    sql('INSERT INTO notes31(customer,stage,follow,note,created) VALUES(?,?,?,?,?)').run(b.id,stage,date,note,Date.now())
   })
   return {ok:true}
  }
  problem('未知操作。',404)
 }
 return {allow,account,admin}
}
