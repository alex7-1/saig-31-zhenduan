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
let stopNow
export function cancelVoice(){stopNow?.(true)}
export async function listen({onState=()=>{},limit=18,autoEnd=false}={}){
 if(stopNow){stopNow();return null}
 if(!navigator.mediaDevices?.getUserMedia)throw Error('无法使用麦克风，可以继续用键盘。')
 let stream,ctx,source,node,timeout,finish,cancelled=false
 const chunks=[]
 const result=new Promise(res=>{finish=res})
 const stop=ignore=>{if(ignore)cancelled=true;finish()}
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
   const {text}=await api('/api/voice',audio)
   if(cancelled)return ''
   if(!text)throw Error('没听清，请靠近麦克风再试。')
   return text
  }finally{new Uint8Array(audio).fill(0)}
 }finally{
  close();for(const a of chunks)a.fill(0)
  if(stopNow===stop)stopNow=null
  onState('idle')
 }
}
