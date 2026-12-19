import {readFileSync} from 'node:fs'
import {run,receive,reply,check} from './serve.mjs'
import {stopClaude,inspect,proxyFromEnv} from './claude.mjs'
import {speech} from './speech.mjs'
import {validBrief,consult,checkedPlan} from './engine.mjs'
import {htmlFile} from './public/report.mjs'
import {makePDF} from './print.mjs'
import {examples} from './public/brief.mjs'
const css=readFileSync(new URL('./public/report.css',import.meta.url),'utf8')
proxyFromEnv()
await run({name:'diagnosis31',title:'见微诊断',port:34361,files:['brief.mjs','report.mjs','report.css','listen.mjs','case-factory.png','case-bakery.png','case-repair.png'],close:stopClaude,async action({p,post,req,res,signal}){
 if(!post){
  if(p==='/api/check')return inspect()
  const sample=examples.find(v=>p==='/api/example/'+v.id)
  if(sample){
   const data=JSON.parse(readFileSync(new URL('./reports/'+sample.id+'.json',import.meta.url),'utf8'))
   return {...checkedPlan(validBrief(data),data),engine:data.engine,example:true}
  }
  return
 }
 if(p==='/api/voice')return speech(req)
 const body=await receive(req)
 if(p==='/api/ask')return consult(body,signal)
 if(p==='/api/checkdata'){validBrief(body);return {ok:true}}
 if(p==='/api/pdf'||p==='/api/html'){
  const plan=checkedPlan(validBrief(body),body)
  const html=htmlFile(plan,css)
  const pdf=p==='/api/pdf'
  res.setHeader('content-disposition','attachment; filename="brief.'+(pdf?'pdf':'html')+'"')
  reply(res,pdf?await makePDF(html):html,pdf?'application/pdf':'text/html; charset=utf-8')
 }
}})
