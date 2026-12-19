import {spawn} from 'node:child_process'
import {existsSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {check,problem} from './serve.mjs'
let busy=false
function browserPath(){
 const choices=[]
 for(const root of [process.env['ProgramFiles'],process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean)){
  choices.push(join(root,'Google/Chrome/Application/chrome.exe'),join(root,'Microsoft/Edge/Application/msedge.exe'))
 }
 return choices.find(existsSync)
}
export async function makePDF(markup){
 check(!busy,'正在准备另一份报告，请稍等。',429)
 const exe=browserPath()
 check(exe,'没有找到浏览器。请下载网页版，再打印为文件。',503)
 const folder=mkdtempSync(join(tmpdir(),'brief-paper-'))
 busy=true
 const proc=spawn(exe,['--headless=new','--remote-debugging-pipe','--no-default-browser-check','--no-first-run','--disable-extensions','--disable-sync','--disable-background-networking','--disable-component-update','--user-data-dir='+folder,'about:blank'],{stdio:['ignore','ignore','ignore','pipe','pipe'],windowsHide:true})
 const wire=proc.stdio[3],lines=proc.stdio[4]
 const pending=new Map()
 let i=0,buf='',dead=false
 const stop=()=>{dead=true;for(const {reject,t} of pending.values()){clearTimeout(t);reject(Error('close'))}pending.clear()}
 proc.on('error',stop);proc.on('exit',stop);wire.on('error',stop);lines.on('error',stop)
 lines.setEncoding('utf8')
 lines.on('data',d=>{
  buf+=d
  let idx
  while((idx=buf.indexOf('\0'))!==-1){
   const line=buf.slice(0,idx);buf=buf.slice(idx+1)
   let r
   try{r=JSON.parse(line)}catch{continue}
   const item=pending.get(r.id)
   if(!item)continue
   clearTimeout(item.t);pending.delete(r.id)
   if(r.error)item.reject(Error('print'));else item.resolve(r.result)
  }
 })
 function send(method,params={},sessionId){
  if(dead)return Promise.reject(Error('gone'))
  return new Promise((resolve,reject)=>{
   const id=++i
   const t=setTimeout(()=>{pending.delete(id);reject(Error('timeout'))},12000)
   pending.set(id,{t,resolve,reject})
   wire.write(JSON.stringify({id,method,params,sessionId})+'\0')
  })
 }
 try{
  const {targetId}=await send('Target.createTarget',{url:'about:blank'})
  const channel=await send('Target.attachToTarget',{targetId,flatten:true})
  const page=(name,p={})=>send(name,p,channel.sessionId)
  const {frameTree}=await page('Page.getFrameTree')
  await page('Emulation.setEmulatedMedia',{media:'print'})
  await page('Page.setDocumentContent',{frameId:frameTree.frame.id,html:markup})
  const size=await page('Runtime.evaluate',{expression:`(async()=>{
    await document.fonts.ready;
    const sheets=[...document.querySelectorAll('.sheet')]
    for(const s of sheets){
     for(let k=1;k<=3&&s.getBoundingClientRect().height>1122;k++)s.dataset.density=String(k)
    }
    return sheets.map(a=>a.getBoundingClientRect().height)
  })()`,awaitPromise:true,returnByValue:true})
  const heights=size.result?.value
  if(!heights||heights.some(h=>h>1122.5))throw Error('overflow')
  const result=await page('Page.printToPDF',{preferCSSPageSize:true,printBackground:true,displayHeaderFooter:false,marginTop:0,marginRight:0,marginLeft:0,marginBottom:0,generateTaggedPDF:true})
  const bytes=Buffer.from(result.data,'base64')
  if(bytes.length<8000||bytes.toString('ascii',0,4)!=='%PDF')throw Error('bad file')
  return bytes
 }catch{
  problem('暂时不能直接排版。可下载网页版报告，在浏览器里打印。',503)
 }finally{
  busy=false
  if(!dead)send('Browser.close').catch(()=>{})
  const remove=()=>{try{rmSync(folder,{recursive:true,force:true,maxRetries:5,retryDelay:120})}catch{}}
  if(proc.exitCode!=null)remove()
  else{
   const guard=setTimeout(()=>{if(proc.exitCode==null)proc.kill()},3000);guard.unref()
   proc.once('close',()=>{clearTimeout(guard);remove()})
  }
 }
}
