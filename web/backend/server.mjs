import http from 'node:http'
import {join,dirname,resolve} from 'node:path'
import {readFileSync,existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {homes,storage,identity,check,problem,reply,sendPublic,json,collect} from './base.mjs'
import {bridge} from './bridge.mjs'
const id=process.argv[2]
const dev=process.env.TRIO_TEST==='1'
check(Object.hasOwn(homes,id),'no such app')
const home=homes[id]
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
const dir=join(root,id)
const data=dev?process.env.TRIO_STATE:process.env.STATE_DIRECTORY
const permit=readFileSync(dev?process.env.TRIO_PUB:'/opt/wuhan-trio/desktop.pub','utf8')
const db=storage(data),auth=identity(id,db,dev)
const port=dev?Number(process.env.TRIO_PORT):31800+Number(id)
const host=dev?'127.0.0.1:'+port:home
const site=(dev?'http://':'https://')+host
const ctx={db,dir,site,identity:auth}
const app=id==='30'?(await import('./stall.mjs')).stall(ctx):id==='31'?(await import('./diagnose.mjs')).diagnose(ctx):(await import('./cafe.mjs')).cafe(ctx)
const nodeFile=dev?process.env.TRIO_CLOUD:'/opt/wuhan-trio/private-worker.pub'
const remotePermit=nodeFile&&existsSync(nodeFile)?readFileSync(nodeFile,'utf8'):null
check(dev||remotePermit,'Cloud identity is required')
const worker=bridge({id,permit,identity:auth,access31:id==='31'?app.allow:undefined,admin:app.admin||(()=>({})),remotePermit})
const server=http.createServer(async(req,res)=>{
 res.setHeader('X-Content-Type-Options','nosniff')
 res.setHeader('Referrer-Policy','no-referrer')
 res.setHeader('Cache-Control','private, no-store')
 res.setHeader('Content-Security-Policy',"default-src 'self'; base-uri 'none'; script-src 'self'; connect-src 'self'; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; form-action 'self'; worker-src 'none'")
 res.setHeader('Permissions-Policy','camera=(),geolocation=(),microphone=(self),payment=()')
 res.setHeader('X-Frame-Options','DENY')
 res.setHeader('X-Robots-Tag','noindex, nofollow')
 const stop=new AbortController()
 res.once('close',()=>{if(!res.writableFinished)stop.abort()})
 try{
  check(req.headers.host===host&&req.url.startsWith('/')&&!req.url.startsWith('//')&&req.url.length<=1440,'请用正式网址打开。',403)
  const url=new URL(req.url,site),p=url.pathname
  check(url.origin===site,'请求不完整。',403)
  const post=req.method==='POST'
  check(post||['GET','HEAD'].includes(req.method),'请检查操作。',405)
  const c={req,res,p,post,url,signal:stop.signal}
  if(p.startsWith('/work/')){
   // Live desktop keys administer devices only. Production jobs never go to a PC.
   if(!dev&&req.headers['x-trio-node']===undefined)check(['/work/about','/work/link','/work/revoke','/work/disconnect'].includes(p),'无法连接。',403)
   return reply(res,await worker.processSigned(c))
  }
  if(!post&&p==='/healthz')return reply(res,{status:'ok',app:id,ready:db.sql('SELECT 1 AS val').get().val===1})
  if(!post&&p==='/')return sendPublic(res,dir,'index.html')
  if(!post&&p==='/robots.txt')return reply(res,'User-agent: *\nDisallow: /\n','text/plain; charset=utf-8')
  if(!post&&p==='/favicon.ico')return sendPublic(res,dir,'logo.svg')
  if(!post&&id==='30'&&p==='/products.webp'){
   res.setHeader('Cache-Control','public, max-age=3600')
   return reply(res,readFileSync(join(dir,'public','products.webp')),'image/webp')
  }
  if(!post&&id==='30'&&/^\/s\/[\w-]{1,40}$/.test(p))return sendPublic(res,dir,'customer.html')
  if(!post&&id==='30'&&/^\/view\/[\w-]{1,40}$/.test(p))return reply(res,app.guest(c,p.slice(6)))
  if(!post&&/^\/[a-zA-Z0-9_-]+\.(?:mjs|svg|png|css)$/.test(p))return sendPublic(res,dir,p.slice(1))
  check(p.startsWith('/api/'),'没有这个页面。',404)
  if(post)check(req.headers.origin===site&&req.headers['x-desk']==='1','请从本站页面操作。',403)
  if(!post&&req.headers['sec-fetch-site'])check(req.headers['sec-fetch-site']==='same-origin','请在本站查看。',403)
  if(post&&p==='/api/start')return reply(res,auth.open(req,res,await json(req)))
  const voice=post&&p==='/api/voice'
  const body=post&&!voice?(id==='30'&&p==='/api/save'?await app.readDraft(req):await json(req)):{}
  const device=app.resolve?app.resolve(req):auth.who(req)
  if(!post&&p==='/api/check'){
   const available=worker.state()
   const isOwner=device.space==='owner'&&device.remoteId===undefined
   return reply(res,isOwner?{...available,owner:true}:{owner:false,ok:false,message:'请先扫本人码。'})
  }
  if(post&&p==='/api/owner-link'){
   check(device.space==='owner'&&device.remoteId===undefined,'请先扫本人码。',403)
   auth.discard(body.previous)
   if(body.cancel===true)return reply(res,{done:true})
   return reply(res,auth.create(device.tag))
  }
  if(voice){
   check((device.space==='owner'&&device.remoteId===undefined)||(id==='31'&&app.allow(device,'voice')),id==='31'?'请先扫体验码，或使用手机键盘听写。':'此入口请使用手机键盘听写或语音控制。',403)
   const wav=await collect(req,1050000,'audio/wav')
   try{
    check(wav.length>1000&&wav.length%2===0&&wav.toString('ascii',0,4)==='RIFF'&&wav.readUInt32LE(40)===wav.length-44,'没听清，请再说一遍。')
    return reply(res,await worker.enqueue('voice',{audio:wav.toString('base64')},device,c.signal))
   }finally{wav.fill(0)}
  }
  if(id==='34'&&post&&p==='/api/coverage'){
   check(device.remoteId===undefined&&device.space==='owner','请用本人工作台。',403)
   const {need,filled}=body
   check([need,filled].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=4200)&&filled<=need,'请刷新班表。')
   const result=await worker.enqueue('coverage',{need,filled},device,c.signal)
   check(result?.engine?.model==='claude-opus-5-5'&&result.engine.effort==='high'&&typeof result.data?.note==='string'&&result.data.note.length<=240,'请稍后再试。')
   check(result.data.note.startsWith(`需要 ${need} 人次，已排 ${filled} 人次，空缺 ${need-filled} 人次。`),'请重新生成。',503)
   return reply(res,{note:result.data.note,engine:result.engine})
  }
  if(id==='34'&&post&&p==='/api/read'){
   check(device.remoteId===undefined&&device.space==='owner','请在设备上启用中文朗读。',403)
   check(typeof body.text==='string'&&body.text.length<=240&&body.text.length>0&& !/[<>\x00]/.test(body.text),'朗读内容过长。')
   const compact=body.compact===true
   const result=await worker.enqueue('read',{text:body.text,compact},device,c.signal)
   const audio=Buffer.from(result.bytes,'base64')
   if(compact&&audio.length>300&&audio[0]===255&&(audio[1]&224)===224)return reply(res,audio,'audio/mpeg')
   check(audio.length>44&&audio.toString('ascii',0,4)==='RIFF'&&audio.toString('ascii',8,12)==='WAVE','播放失败。')
   return reply(res,audio,'audio/wav')
  }
  const result=await app.action(c,device,body,worker)
  if(!res.writableEnded)reply(res,result)
 }catch(e){
  if(res.destroyed||res.writableEnded)return
  const allowed=Number.isInteger(e.status)&&e.status>=400&&e.status<=599
  reply(res,{message:allowed?e.message:'暂时无法处理，请稍后重试。',kind:allowed?e.kind||'':''},undefined,allowed?e.status:500)
 }
})
server.headersTimeout=12000
server.requestTimeout=55000
server.keepAliveTimeout=6000
server.maxHeadersCount=62
server.listen(port,'127.0.0.1',()=>console.log('started',id))
function close(){
 worker.close()
 server.close(()=>{db.close();process.exit(0)})
 setTimeout(()=>{server.closeAllConnections()},4000).unref()
}
for(const s of ['SIGINT','SIGTERM'])process.once(s,close)
