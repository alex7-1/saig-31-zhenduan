import http from 'node:http'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {spawn} from 'node:child_process'
import {readFileSync,existsSync,mkdirSync,renameSync,writeFileSync,statSync} from 'node:fs'
import {homedir} from 'node:os'
export const dir=path.dirname(fileURLToPath(import.meta.url))
const here=dir
export function problem(message,status=400){const e=new Error(message);e.status=status;throw e}
export function check(value,message,status=400){if(!value)problem(message,status);return value}
export function stateFile(name){
 const where=process.env.DESK_STATE||path.join(process.env.LOCALAPPDATA||homedir(),'WuhanDesk',name)
 mkdirSync(where,{recursive:true})
 const file=path.join(where,'local.json')
 let last=0
 return {
  read(fallback){
   if(!existsSync(file)){last=0;return fallback()}
   last=statSync(file).mtimeMs
   return JSON.parse(readFileSync(file,'utf8'))
  },
  save(data){
   check(last===(existsSync(file)?statSync(file).mtimeMs:0),'另一份程序刚改过资料，请关闭多余窗口再启动。',409)
   const staging=file+'.'+process.pid+'.tmp'
   writeFileSync(staging,JSON.stringify(data),{encoding:'utf8',flush:true})
   renameSync(staging,file)
   last=statSync(file).mtimeMs
  }
 }
}
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2','.ico':'image/x-icon','.txt':'text/plain; charset=utf-8'}
export function reply(res,data,type='application/json; charset=utf-8',status=200){
 if(res.writableEnded||res.destroyed)return
 res.statusCode=status
 res.setHeader('content-type',type)
 res.end(typeof data==='string'||Buffer.isBuffer(data)?data:JSON.stringify(data))
}
export function asset(res,file){
 check(/^([A-Za-z0-9._-]+\/)*[A-Za-z0-9._-]+$/.test(file)&&!file.includes('..'),'文件不存在',404)
 const name=path.join(here,'public',file)
 const type=mime[path.extname(name)]
 check(type&&existsSync(name),'文件不存在',404)
 if(/\.(png|webp|woff2)$/.test(file))res.setHeader('cache-control','private, max-age=7200')
 reply(res,readFileSync(name),type)
}
export async function receive(req,raw=false){
 const cap=raw?1100000:100000
 check((req.headers['content-type']||'').split(';')[0]===(raw?'audio/wav':'application/json'),'格式不对',415)
 check(Number(req.headers['content-length']||0)<=cap,'内容过长',413)
 const buffers=[]
 let size=0
 for await(const part of req){size+=part.length;check(size<=cap,'内容过长',413);buffers.push(part)}
 const b=Buffer.concat(buffers)
 if(raw)return b
 try{const o=JSON.parse(b.toString('utf8'));if(o&&typeof o==='object'&&!Array.isArray(o))return o}catch{}
 problem('请检查输入。')
}
export function endpoint(handler,{host='127.0.0.1',guest=false}={}){
 const service=http.createServer(async(req,res)=>{
  res.setHeader('x-content-type-options','nosniff')
  res.setHeader('cache-control','no-store')
  res.setHeader('referrer-policy','no-referrer')
  res.setHeader('content-security-policy',"default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; connect-src 'self'")
  res.setHeader('permissions-policy',guest?'camera=(), microphone=(), geolocation=()':'camera=(), geolocation=(), microphone=(self)')
  const aborter=new AbortController()
  res.once('close',()=>{if(!res.writableFinished)aborter.abort()})
  try{
   const expected=host+':'+req.socket.localPort
   check(req.headers.host===expected,'请从启动入口打开。',403)
   check(!req.headers.origin||req.headers.origin==='http://'+expected,'请在当前窗口重试。',403)
   check(req.method==='GET'||req.method==='POST'&&!guest,'无法执行此操作。',405)
   if(req.method==='POST')check(req.headers.origin==='http://'+expected&&req.headers['x-desk']==='1','请重新打开页面。',403)
   check(req.url.startsWith('/')&&!req.url.startsWith('//'),'请求不完整')
   const url=new URL(req.url,'http://'+expected)
   const out=await handler({req,res,url,post:req.method==='POST',p:url.pathname,signal:aborter.signal})
   if(!res.writableEnded&&!res.destroyed){
    if(out===undefined)problem('未找到此页。',404)
    reply(res,out)
   }
  }catch(e){
   if(!res.headersSent)reply(res,{message:e.status?e.message:'本次处理未完成，请重新打开或重试。',kind:e.kind||''},undefined,e.status||500)
   else res.end()
  }
 })
 service.requestTimeout=16000
 service.headersTimeout=12000
 service.maxHeadersCount=60
 return service
}
export function listen(server,host,port=0){
 return new Promise((resolve,reject)=>{
  const error=e=>{server.off('listening',ok);reject(e)}
  const ok=()=>{server.off('error',error);resolve('http://'+host+':'+server.address().port)}
  server.once('error',error);server.once('listening',ok);server.listen(port,host)
 })
}
function launch(url){
 if(!process.argv.includes('--open'))return
 if(process.platform==='win32'){
  const command=path.join(process.env.SystemRoot,'System32','rundll32.exe')
  const browser=spawn(command,['url.dll,FileProtocolHandler',url],{windowsHide:true,stdio:'ignore',detached:true})
  browser.on('error',()=>console.log('请在浏览器打开上方网址。'));browser.unref()
 }
}
export async function run({title,port,action,close,files=[],name}){
 const host='127.0.0.1'
 const marker=createHash('sha256').update(here+':'+name+':'+(process.env.DESK_STATE||'')).digest('hex').slice(0,16)
 let link
 const service=endpoint(async context=>{
  const {p,post,res}=context
  if(!post&&p==='/ready')return {name,marker}
  if(!post&&p==='/')return asset(res,'index.html')
  if(!post&&['app.mjs','base.css','style.css','ui.mjs','icons.mjs','logo.svg',...files].includes(p.slice(1)))return asset(res,p.slice(1))
  return action(context)
 })
 for(let i=0;i<20;i++){
  const n=process.env.DESK_PORT===undefined?port+i:Number(process.env.DESK_PORT)
  try{link=await listen(service,host,n);break}catch(e){
   if(e.code!=='EADDRINUSE')throw e
   const other='http://'+host+':'+n
   try{
    const found=await (await fetch(other+'/ready',{signal:AbortSignal.timeout(700),redirect:'error'})).json()
    if(found.marker===marker){console.log(title+'已启动 '+other);launch(other);return}
   }catch{}
  }
 }
 check(link,'启动端口繁忙，请关闭旧窗口。')
 console.log(title+'  '+link)
 console.log('使用期间请保留此窗口。关闭窗口即可停止服务。')
 launch(link)
 for(const event of ['SIGINT','SIGTERM','SIGHUP'])process.once(event,()=>{close?.();service.closeAllConnections();service.close();process.exit(0)})
 return link
}
