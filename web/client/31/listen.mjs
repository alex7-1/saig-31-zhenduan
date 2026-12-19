import {api} from './ui.mjs'
function encode(chunks,sampleRate){
 const total=chunks.reduce((a,b)=>a+b.length,0)
 const samples=new Float32Array(total)
 let at=0
 for(const block of chunks){samples.set(block,at);at+=block.length;block.fill(0)}
 const stride=sampleRate/16000
 const frames=Math.floor(total/stride)
 const raw=new ArrayBuffer(44+frames*2),view=new DataView(raw)
 function letters(i,t){for(let j=0;j<t.length;j++)view.setUint8(i+j,t.charCodeAt(j))}
 function u32(i,n){view.setUint32(i,n,true)}
 function u16(i,n){view.setUint16(i,n,true)}
 letters(0,'RIFF');u32(4,36+frames*2);letters(8,'WAVEfmt ');u32(16,16);u16(20,1);u16(22,1);u32(24,16000);u32(28,32000);u16(32,2);u16(34,16);letters(36,'data');u32(40,frames*2)
 for(let i=0;i<frames;i++){
  const start=Math.floor(i*stride),end=Math.max(start+1,Math.floor((i+1)*stride))
  let v=0;for(let j=start;j<end;j++)v+=samples[j]
  view.setInt16(44+i*2,Math.max(-32768,Math.min(32767,Math.round(v/(end-start)*32767))),true)
 }
 samples.fill(0)
 return raw
}
// 31 的长访谈在跨网领取时可能超时。按低音量处切段，按顺序识别，全部完成后才填回。
async function transcribe(audio,signal,onState){
 const samples=new Int16Array(audio,44)
 const parts=[]
 let start=0
 while(start<samples.length){
  let end=samples.length
  if(end-start>26400){
   const maximum=Math.min(start+26400,end-12000)
   let best=Infinity
   for(let i=maximum;i>=start+13600;i-=160){
    let energy=0
    for(let k=i-480;k<i+480;k++)energy+=samples[k]**2
    if(energy<best){best=energy;end=i}
    if(energy<960*25**2)break
   }
  }
  parts.push([start,end]);start=end
 }
 const words=[]
 for(const [i,[a,b]] of parts.entries()){
  if(signal.aborted)return ''
  if(!samples.subarray(a,b).some(n=>Math.abs(n)>65))continue
  if(parts.length>1)onState('process',i+1,parts.length)
  const frame=new Uint8Array(44+2*(b-a))
  frame.set(new Uint8Array(audio,0,44))
  frame.set(new Uint8Array(audio,44+2*a,2*(b-a)),44)
  const header=new DataView(frame.buffer)
  header.setUint32(4,frame.length-8,true)
  header.setUint32(40,frame.length-44,true)
  try{
   // 中断表示本段未收到结果。只重传这段一次，停止、未授权与额度错误均不重发。
   const send=()=>api('/api/voice',frame.buffer,signal)
   const {text}=await send().catch(error=>{
    if(signal.aborted||error.kind!=='interrupted')throw error
    return send()
   })
   if(signal.aborted)return ''
   if(!text?.trim())throw Error('有一段没听清，请分句重说。')
   words.push(text.trim())
  }finally{frame.fill(0)}
 }
 return words.join('')
}
let stopNow
let approved=false
function deviceVoice(onState,limit){
 const Dictate=window.SpeechRecognition||window.webkitSpeechRecognition
 if(!Dictate)throw Error('本浏览器不支持语音，请用键盘或页面按钮。')
 if(!approved&&!confirm('浏览器会使用设备的听写服务，声音可能交给该服务处理。只说虚构资料。继续吗？'))return ''
 approved=true
 return new Promise((resolve,reject)=>{
  const engine=new Dictate()
  engine.lang='zh-CN';engine.continuous=false;engine.interimResults=false;engine.maxAlternatives=1
  let end=false,timer,cut
  function finish(data,error){
   if(end)return
   end=true;clearTimeout(timer);clearTimeout(cut)
   stopNow=null;onState('idle')
   if(error)reject(Error('未听清，请打开设备听写或使用键盘。'));else resolve(data||'')
  }
  engine.onstart=()=>{if(!end)onState('record')}
  engine.onresult=e=>{
   const words=Array.from(e.results||[]).map(t=>t[0].transcript).join('').trim()
   finish(words.replace(/[。！？.!?]+$/,''))
  }
  engine.onerror=()=>finish('',true)
  engine.onend=()=>finish('')
  stopNow=cancel=>{
   if(cancel){finish('');try{engine.abort()}catch{};return}
   if(end)return
   onState('process')
   try{engine.stop()}catch{}
   cut=setTimeout(()=>finish(''),3500)
  }
  onState('allow')
  timer=setTimeout(()=>stopNow?.(),1000*limit)
  try{engine.start()}catch{finish('',true)}
 })
}
export function cancelVoice(){stopNow?.(true)}
export async function listen({onState=()=>{},limit=18,autoEnd=false}={}){
 if(stopNow){stopNow();return null}
 if(document.documentElement.dataset.owner!=='yes'&&document.documentElement.dataset.trial!=='yes')return deviceVoice(onState,limit)
 if(!navigator.mediaDevices?.getUserMedia)throw Error('无法使用麦克风，可以继续用键盘。')
 let stream,ctx,source,node,timeout,finish,cancelled=false
 const chunks=[]
 const result=new Promise(res=>{finish=res})
 const request=new AbortController()
 const stop=ignore=>{if(ignore){cancelled=true;request.abort()}finish()}
 stopNow=stop
 const close=()=>{clearTimeout(timeout);node?.disconnect();source?.disconnect();stream?.getTracks().forEach(t=>t.stop());if(ctx&&ctx.state!=='closed')ctx.close().catch(()=>{});ctx=null;stream=null}
 try{
  onState('allow')
  try{
   ctx=new AudioContext()
   await ctx.resume()
   stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}})
  }catch{throw Error('未能使用麦克风。请允许访问或改用键盘。')}
  if(cancelled)return ''
  onState('record')
  const rate=ctx.sampleRate
  source=ctx.createMediaStreamSource(stream)
  node=ctx.createScriptProcessor(4096,1,1)
  let spoke=0,time=0
  node.onaudioprocess=e=>{
   const a=new Float32Array(e.inputBuffer.getChannelData(0))
   chunks.push(a)
   time+=a.length/rate
   if(autoEnd){
    let power=0;for(const x of a)power+=x*x
    if(Math.sqrt(power/a.length)>.016)spoke=time
    if(spoke>.1&&time-spoke>1.05)stop()
   }
  }
  source.connect(node);node.connect(ctx.destination)
  timeout=setTimeout(()=>stop(),limit*1000)
  await result
  close()
  if(cancelled)return ''
  onState('process')
  const audio=encode(chunks,rate)
  try{
   const text=await transcribe(audio,request.signal,onState)
   if(cancelled)return ''
   if(!text)throw Error('没听清，请靠近麦克风再试。')
   return text
  }catch(e){if(cancelled)return '';throw e}
  finally{new Uint8Array(audio).fill(0)}
 }finally{
  close();for(const a of chunks)a.fill(0)
  if(stopNow===stop)stopNow=null
  onState('idle')
 }
}
