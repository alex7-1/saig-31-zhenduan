import {spawn} from 'node:child_process'
import {readFileSync,existsSync} from 'node:fs'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import {join} from 'node:path'
import {receive,check,problem} from './serve.mjs'
const script=readFileSync(new URL('./recognize.ps1',import.meta.url),'utf8')
let running=false
let ear
const folder=fileURLToPath(new URL('./runtime/speech/',import.meta.url))
function transcribe(audio){
 if(!ear){
  const model=join(folder,'model.int8.onnx'),tokens=join(folder,'tokens.txt')
  const hash=file=>createHash('sha256').update(readFileSync(file)).digest('hex')
  if(hash(model)!=='12ca1a2ae7ecf3e0019ef2822307ee0b5cadc9196569e379b4c4026f8205276d'||hash(tokens)!=='f449eb28dc567533d7fa59be34e2abca8784f771850c78a47fb731a31429a1dc')throw Error('voice model')
  const {OfflineRecognizer}=createRequire(import.meta.url)('./runtime/speech/node_modules/sherpa-onnx-node')
  ear=new OfflineRecognizer({modelConfig:{senseVoice:{model,language:'zh',useInverseTextNormalization:1},tokens,numThreads:4,provider:'cpu',debug:false}})
 }
 const samples=new Float32Array((audio.length-44)/2)
 let energy=0
 for(let i=0;i<samples.length;i++){samples[i]=audio.readInt16LE(44+2*i)/32768;energy+=samples[i]*samples[i]}
 if(Math.sqrt(energy/samples.length)<.002)return ''
 const stream=ear.createStream()
 stream.acceptWaveform({samples,sampleRate:16000})
 ear.decode(stream);samples.fill(0)
 return ear.getResult(stream).text.replace(/<\|[^|]*\|>/g,'').trim().slice(0,480)
}
export async function speech(req,phrases=[]){
 const audio=await receive(req,true)
 check(!running,'请等上次识别结束。',429)
 check(audio.length>1000&&audio.toString('ascii',0,4)==='RIFF'&&audio.toString('ascii',8,16)==='WAVEfmt '&&audio.readUInt16LE(20)===1&&audio.readUInt16LE(22)===1&&audio.readUInt32LE(24)===16000&&audio.readUInt16LE(34)===16&&audio.toString('ascii',36,40)==='data'&&audio.readUInt32LE(40)===audio.length-44,'没听清，请再说一遍。')
 check(process.platform==='win32','本地听写需要 Windows 中文语音包。')
 running=true
 try{
  if(!phrases.length&&existsSync(join(folder,'model.int8.onnx')))return {text:transcribe(audio)}
  const result=await new Promise((resolve,reject)=>{
   const processFile=join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
   const ps=spawn(processFile,['-NoLogo','-NoProfile','-NonInteractive','-Command',script],{
    env:{SystemRoot:process.env.SystemRoot,WINDIR:process.env.WINDIR,TEMP:process.env.TEMP,TMP:process.env.TMP,USERPROFILE:process.env.USERPROFILE,LOCALAPPDATA:process.env.LOCALAPPDATA,APPDATA:process.env.APPDATA,PATH:process.env.PATH,DESK_MODE:phrases.length?'commands':'dictation',DESK_PHRASES:phrases.join('|')},
    shell:false,windowsHide:true,stdio:'pipe'})
   let out=''
   const timer=setTimeout(()=>ps.kill(),16000)
   ps.on('error',reject);ps.stdin.on('error',()=>{})
   ps.stderr.resume();ps.stdout.setEncoding('utf8');ps.stdout.on('data',d=>out+=d)
   ps.once('close',code=>{
    clearTimeout(timer)
    try{if(code)throw Error();resolve(JSON.parse(out.trim()))}catch{reject(Error())}
   })
   ps.stdin.end(audio)
  })
  const phrase=String(result.text||'').trim().slice(0,320)
  if(phrases.length&&(!phrases.includes(phrase)||result.confidence<0.42))return {text:''}
  return {text:phrase}
 }catch{problem('中文语音不可用。可用键盘操作，或检查本机中文语音包。',503)}
 finally{audio.fill(0);running=false}
}
