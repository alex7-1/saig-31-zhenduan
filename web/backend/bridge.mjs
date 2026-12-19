// The two outbound connectors have distinct signers and independent, in-memory queues.
import {verify,createPublicKey} from 'node:crypto'
import {check,problem,rand,digest,bodyOf,collect} from './base.mjs'
const partSize=65536, maxPaper=5700000
const binaryJob=kind=>kind==='pdf'||kind==='read'
const reasons={busy:'上一项还在处理，请稍后再试。',limit:'密钥额度已用完，请稍后再试。',offline:'生成服务暂时离线，已保留填写内容，请稍后再试。',output:'没有通过内容核对，请检查资料后重试。',model:'当前未连上 Opus 5.5，请检查密钥。',refusal:'模型拒绝处理这段内容，请改写后再试。',interrupted:'连接中断，已保留填写的资料，请重试。',slow:'这次用时较长，请稍后重试。',voice:'语音暂时不可用，请用键盘输入。',paper:'暂时无法直接排版，请下载网页后打印。'}
// 三站都用 Claude Opus 5.5 和本人密钥额度（D-023）。
const err=(code,status=503)=>Object.assign(Error(reasons[code]||reasons.interrupted),{status,kind:code})
export function bridge({id,permit,identity,admin,remotePermit,access31}){
 const ownerCloud=remotePermit&&['30','31','34'].includes(id)
 const cloud=ownerCloud?wire({id,permit:remotePermit,identity,privateNode:true}):null
 const desk=wire({id,permit,identity,admin,overall:state,whenRevoked:()=>cloud?.cancel()})
 function choose(){
  if(!cloud)return desk
  const c=cloud.state(),d=desk.state()
  return c.ok||(!d.ok&&c.alive)?cloud:desk
 }
 function state(){
  const selected=choose(),h=selected.state()
  return {...h,source:h.alive?(selected===cloud?'cloud':'desktop'):'none',busy:!!(cloud?.busy()||desk.busy())}
 }
 return {
  state,
  processSigned(c){
   const type=c.req.headers['x-trio-node']
   if(type===undefined)return desk.processSigned(c)
   check(type==='private'&&cloud&&(['/work/next','/work/check','/work/finish','/work/disconnect'].includes(c.p)||(['31','34'].includes(id)&&c.p==='/work/part')),'无法连接。',403)
   return cloud.processSigned(c)
  },
  enqueue(kind,input,device,signal){
   const personal=device.space==='owner'&&device.remoteId===undefined
   const permitTrial=()=>id==='31'&&!!access31?.(device,kind,input)
   check(personal||permitTrial(),id==='31'?'请先扫专用体验码。':'请先扫本人码。',403)
   if(cloud?.busy()||desk.busy())throw err('busy',429)
   if(!personal)check(access31(device,kind,input,true),'体验码已停用。',403)
   return choose().enqueue(kind,input,device,signal,personal?undefined:permitTrial)
  },
  close(){cloud?.close();desk.close()}
 }
}
function wire({id,permit,identity,admin,privateNode=false,overall,whenRevoked}){
 const publicKey=createPublicKey(permit)
 check(publicKey.asymmetricKeyType==='ed25519','Invalid public key')
 let newest=0,model=false,pending,waiting
 const seen=new Map()
 const available=()=>newest+41000>Date.now()
 function state(){return {ok:available()&&model,alive:available(),message:!available()?reasons.offline:!model?reasons.model:''}}
 function finish(error,result){
  if(!pending)return
  const p=pending
  pending=undefined
  clearTimeout(p.timer)
  p.signal?.removeEventListener('abort',p.abort)
  if(error)p.no(error);else p.ok(result)
 }
 function route(){
  if(!waiting||!pending||pending.sent)return
  pending.sent=Date.now()
  const task={task:pending.task,kind:pending.kind,input:pending.input}
  if(privateNode&&binaryJob(pending.kind))task.partSize=partSize
  waiting(task)
 }
 function enqueue(kind,input,device,signal,permitTrial){
  check(device.space==='owner'||(id==='31'&&permitTrial?.()),id==='31'?'请先扫码。':'请先扫本人码。',403)
  if(!available())throw err('offline')
  if(['make','ask','coverage'].includes(kind)&&!model)throw err('model',503,id)
  if(pending)throw err('busy',429)
  if(signal.aborted)throw err('interrupted',499)
  return new Promise((ok,no)=>{
   const task=rand(16)
   const abort=()=>{if(pending?.task===task)finish(err('interrupted',499))}
   const duration=kind==='ask'?530000:['make','coverage'].includes(kind)?275000:privateNode&&binaryJob(kind)?150000:65000
   const timer=setTimeout(()=>{if(pending?.task===task)finish(err('slow',504))},duration)
   pending={task,kind,input,ok,no,timer,abort,signal,tag:device.tag,permitTrial}
   signal.addEventListener('abort',abort,{once:true})
   route()
  })
 }
 async function processSigned(c){
  const {p,req,post,signal}=c
  const stamp=req.headers['x-clock'],nonce=req.headers['x-random'],proof=req.headers['x-proof']
  check(post&&!req.headers.origin&&/^\d{13}$/.test(stamp)&&Math.abs(Date.now()-Number(stamp))<100000&&/^[\w-]{24}$/.test(nonce)&&/^[\w-]{86}$/.test(proof),'无法连接。',403)
  const piece=p==='/work/part'&&privateNode&&['31','34'].includes(id)
  const raw=await collect(req,p==='/work/finish'?5900000:piece?partSize+512:2500)
  const canonical=[privateNode?'wuhan-owner-v1':'wuhan-trio-v1',id,p,stamp,nonce,digest(raw)].join('\n')
  for(const [k,t] of seen)if(t<Date.now())seen.delete(k)
  check(!seen.has(nonce)&&verify(null,Buffer.from(canonical),publicKey,Buffer.from(proof,'base64url')),'无法连接。',403)
  seen.set(nonce,Date.now()+201000)
  const body=bodyOf(raw)
  if(p==='/work/about')return {id,live:overall(),...identity.info(body.code),...admin()}
  if(p==='/work/link'){identity.discard(body.previous);return identity.create()}
  if(p==='/work/revoke'){finish(err('interrupted'));whenRevoked?.();return identity.revoke()}
  if(p==='/work/disconnect'){if(waiting)waiting({});newest=0;finish(err('offline'));return {ok:true}}
  if(!piece&&!['/work/next','/work/check','/work/finish'].includes(p))problem('没有此项。',404)
  newest=Date.now();model=body.model===true
  if(p==='/work/next'){
   if(waiting)waiting({})
   if(pending?.sent)finish(err('interrupted'))
   return new Promise(resolve=>{
    const timeout=setTimeout(()=>close({}),privateNode?12000:17500)
    const stop=()=>close({})
    function close(data){
     if(waiting===close)waiting=null
     clearTimeout(timeout);signal.removeEventListener('abort',stop);resolve(data)
    }
    waiting=close
    signal.addEventListener('abort',stop,{once:true})
    if(signal.aborted)stop();else route()
   })
  }
  if(!pending||body.task!==pending.task)return {active:false}
  if(!identity.valid(pending.tag)||(pending.permitTrial&&!pending.permitTrial())){finish(err('interrupted'));return {active:false}}
  if(p==='/work/check')return {active:true}
  if(piece){
   // A part is scoped to one live, assigned job. Retries reuse their index, never append.
   const {index,total,part}=body
   check(pending.sent&&binaryJob(pending.kind)&&Number.isInteger(total)&&total>0&&total<=Math.ceil(maxPaper/partSize)&&Number.isInteger(index)&&index>=0&&index<total,'请重新下载。')
   check(typeof part==='string'&&part.length>0&&part.length%4===0&&part.length<=partSize&&index*partSize+part.length<=maxPaper&&/^[a-zA-Z0-9+/]+={0,2}$/.test(part)&&(index===total-1||part.length===partSize&&!part.includes('=')),'请重新下载。')
   const parts=pending.parts??=new Array(total).fill(null)
   check(parts.length===total&&(parts[index]===null||parts[index]===part),'请重新下载。')
   parts[index]=part
   return {active:true,index}
  }
  if(body.failure)finish(err(body.failure,503,id))
  else if(privateNode&&binaryJob(pending.kind)&&(pending.parts||body.result?.paper)){
   const {parts}=pending
   const bytes=parts?.every(Boolean)?parts.join(''):''
   if(!bytes||digest(bytes)!==body.result?.paper)finish(err(pending.kind==='read'?'voice':'paper'))
   else finish(null,{bytes})
  }
  else finish(null,body.result)
  return {active:false,done:true}
 }
 const clean=setInterval(()=>{if(pending&&!available())finish(err('offline'))},8000)
 clean.unref()
 return {enqueue,processSigned,state,busy:()=>!!pending,cancel:()=>finish(err('interrupted')),close(){clearInterval(clean);if(waiting)waiting({});finish(err('offline'))}}
}
