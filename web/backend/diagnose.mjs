import {join} from 'node:path'
import {readFileSync} from 'node:fs'
import {check,problem,reply} from './base.mjs'
import {checkedPlan,validBrief,interviewInput,checkedInterview} from '../31/engine.mjs'
import {examples} from '../31/public/brief.mjs'
import {htmlFile} from '../31/public/report.mjs'
import {clientDesk} from './clients31.mjs'
// 浏览器生成的中文字体有时会把“长”“人”等映射到形似的部首，导致搜索失败。
// 只修正本站报告里确实出现的汉字。原文含该部首就保留，不改图形或正文。
import {inflateSync,deflateSync} from 'node:zlib'
const altRadicals=new Map(Array.from('⺁厂⺂乛⺃乚⺄乙⺅亻⺆冂⺈刀⺉刂⺊卜⺋㔾⺌小⺍小⺎兀⺏尣⺐尢⺒巳⺓幺⺔彑⺖忄⺗心⺘扌⺙攵⺛旡⺜日⺝月⺞歺⺟母⺠民⺡氵⺢氺⺣灬⺤爫⺥爫⺦丬⺧牛⺨犭⺩王⺫目⺬示⺭礻⺯糹⺰纟⺱罓⺲罒⺳㓁⺴冗⺶羊⺹耂⺺肀⺻聿⺼肉⺾艹⺿艹⻀艹⻁虎⻂衤⻃覀⻄西⻅见⻆角⻈讠⻉贝⻋车⻌辶⻍辶⻎辶⻏邑⻐钅⻑長⻒镸⻓长⻔门⻖阝⻗雨⻘青⻙韦⻚页⻛风⻜飞⻝食⻟飠⻠饣⻢马⻣骨⻤鬼⻥鱼⻦鸟⻧卤⻨麦⻩黄⻪黾⻫斉⻬齐⻭歯⻮齿⻯竜⻰龙⻱龜⻲亀⻳龟'.matchAll(/(.)(.)/gu),m=>[m[1],m[2]]))
function readableMaps(input,chars){
 const hex=(v,n=4)=>v.toString(16).toUpperCase().padStart(n,'0')
 function han(code){
  const symbol=String.fromCharCode(code)
  if(code<0x2e80||code>0x2fd5||chars.has(symbol))return code
  const plain=altRadicals.get(symbol)||symbol.normalize('NFKC')
  return plain.length===1&&chars.has(plain)?plain.charCodeAt(0):code
 }
 return input.replace(/^<([0-9A-Fa-f]{2,4})> <([0-9A-Fa-f]{4})>$/gm,(line,id,value)=>{
  const v=parseInt(value,16),k=han(v)
  return k===v?line:'<'+id+'> <'+hex(k)+'>'
 }).replace(/^<([0-9A-Fa-f]{2,4})> <([0-9A-Fa-f]{2,4})> <([0-9A-Fa-f]{4})>$/gm,(line,a,b,base)=>{
  const start=parseInt(base,16),distance=parseInt(b,16)-parseInt(a,16)
  if(distance<0||distance>255||start>0x2fd5||start+distance<0x2e80)return line
  const values=Array.from({length:distance+1},(_,i)=>han(start+i))
  return values.some((k,i)=>k!==start+i)?'<'+a+'> <'+b+'> ['+values.map(k=>'<'+hex(k)+'>').join(' ')+']':line
 })
}
// 仅处理本项目打印服务输出的单段、明文 Skia PDF。其它文件原样交付。
function searchableReport(pdf,markup){
 try{
  if(pdf.length>6*1024*1024||!pdf.includes('/Producer (Skia/PDF'))return pdf
  const end=/\nstartxref\n([0-9]{1,9})\n%%EOF\n?$/.exec(pdf.subarray(-128).toString('latin1'))
  if(!end)return pdf
  const xref=Number(end[1]),table=pdf.subarray(xref).toString('latin1')
  const rows=/^xref\n0 ([0-9]{1,5})\n((?:\d{10} \d{5} [nf] \n)+)(trailer\n<<\/Size \1\n\/Root \d+ 0 R\n\/Info \d+ 0 R>>\nstartxref\n)/.exec(table)
  if(!rows||rows[2].length!==Number(rows[1])*20||Number(rows[1])>12000)return pdf
  const index=rows[2].trimEnd().split('\n'),ordering=[]
  if(index[0]!=='0000000000 65535 f ')return pdf
  for(let id=1;id<index.length;id++){
   if(!/^\d{10} 00000 n ?$/.test(index[id]))return pdf
   const at=Number(index[id].slice(0,10))
   if(at>=xref||!pdf.toString('latin1',at,at+24).startsWith(id+' 0 obj\n'))return pdf
   ordering.push({at,id})
  }
  ordering.sort((a,b)=>a.at-b.at)
  const maps=new Set()
  for(const {at} of ordering){
   if(!pdf.toString('latin1',at,at+41).includes('\n<</Type /Font\n'))continue
   const header=pdf.toString('latin1',at,at+16384).split('endobj',1)[0]
   const ref=/\/ToUnicode (\d+) 0 R\b/.exec(header)
   if(ref)maps.add(Number(ref[1]))
  }
  if(!maps.size||maps.size>1200)return pdf
  const source=new Set(markup),pieces=[pdf.subarray(0,ordering[0].at)]
  let size=pieces[0].length,edits=0
  for(let k=0;k<ordering.length;k++){
   const {at,id}=ordering[k]
   let part=pdf.subarray(at,ordering[k+1]?.at??xref)
   if(maps.has(id)){
    const header=/^(\d+ 0 obj\n<<\/Filter \/FlateDecode\n\/Length )(\d+)(>> stream\n)/.exec(part.toString('latin1',0,100))
    if(header){
     const a=header[0].length,b=a+Number(header[2])
     if(part.toString('latin1',b)!=='\nendstream\nendobj\n')return pdf
     const raw=inflateSync(part.subarray(a,b),{maxOutputLength:65536}).toString('latin1')
     if(!raw.includes('begincmap')||!raw.includes('endcmap'))return pdf
     const fix=readableMaps(raw,source)
     if(fix!==raw){
      const body=deflateSync(Buffer.from(fix,'latin1'))
      part=Buffer.concat([Buffer.from(header[1]+body.length+header[3]),body,part.subarray(b)])
      edits++
     }
    }
   }
   index[id]=String(size).padStart(10,'0')+' 00000 n '
   pieces.push(part)
   size+=part.length
  }
  if(!edits)return pdf
  pieces.push(Buffer.from('xref\n0 '+index.length+'\n'+index.join('\n')+'\n'+rows[3]+size+'\n%%EOF\n'))
  return Buffer.concat(pieces)
 }catch{return pdf}
}
/* 部首对应表节选自 https://www.unicode.org/Public/17.0.0/ucd/EquivalentUnifiedIdeograph.txt
UNICODE LICENSE V3

COPYRIGHT AND PERMISSION NOTICE

Copyright © 1991-2026 Unicode, Inc.

NOTICE TO USER: Carefully read the following legal agreement. BY
DOWNLOADING, INSTALLING, COPYING OR OTHERWISE USING DATA FILES, AND/OR
SOFTWARE, YOU UNEQUIVOCALLY ACCEPT, AND AGREE TO BE BOUND BY, ALL OF THE
TERMS AND CONDITIONS OF THIS AGREEMENT. IF YOU DO NOT AGREE, DO NOT
DOWNLOAD, INSTALL, COPY, DISTRIBUTE OR USE THE DATA FILES OR SOFTWARE.

Permission is hereby granted, free of charge, to any person obtaining a
copy of data files and any associated documentation (the "Data Files") or
software and any associated documentation (the "Software") to deal in the
Data Files or Software without restriction, including without limitation
the rights to use, copy, modify, merge, publish, distribute, and/or sell
copies of the Data Files or Software, and to permit persons to whom the
Data Files or Software are furnished to do so, provided that either (a)
this copyright and permission notice appear with all copies of the Data
Files or Software, or (b) this copyright and permission notice appear in
associated Documentation.

THE DATA FILES AND SOFTWARE ARE PROVIDED "AS IS", WITHOUT WARRANTY OF ANY
KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT OF
THIRD PARTY RIGHTS.

IN NO EVENT SHALL THE COPYRIGHT HOLDER OR HOLDERS INCLUDED IN THIS NOTICE
BE LIABLE FOR ANY CLAIM, OR ANY SPECIAL INDIRECT OR CONSEQUENTIAL DAMAGES,
OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS,
WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION,
ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THE DATA
FILES OR SOFTWARE.

Except as contained in this notice, the name of a copyright holder shall
not be used in advertising or otherwise to promote the sale, use or other
dealings in these Data Files or Software without prior written
authorization of the copyright holder.
*/

export function diagnose({dir,db,identity}){
 const customers=clientDesk({db,identity})
 const css=readFileSync(join(dir,'public','report.css'),'utf8')
 const cases=new Map(examples.map(v=>{
  const data=JSON.parse(readFileSync(join(dir,'reports',v.id+'.json'),'utf8'))
  return [v.id,checkedPlan(validBrief(data),data)]
 }))
 async function action(c,device,body,bridge){
  const {p,post,res,signal}=c
  if(!post&&p.startsWith('/api/example/')){
   const plan=cases.get(p.slice('/api/example/'.length))
   check(plan,'没有这个样例。',404)
   return {...plan,example:true}
  }
  check(post,'找不到此页。',404)
  if(p==='/api/account')return customers.account(device,body)
  if(p==='/api/customers')return customers.admin(device,body)
  if(p==='/api/checkdata'){validBrief(body);return {ok:true}}
  if(p==='/api/ask'){
   if(body.mode==='interview'){
    check(device.space==='owner'||customers.allow(device,'ask',body),'请先扫专用体验码。',403)
    const input=interviewInput(body)
    const result=await bridge.enqueue('ask',input,device,signal)
    return checkedInterview(input,result)
   }
   const brief=validBrief(body)
   const answers=brief.answers.slice();answers[7]='预算待定'
   const matched=[...cases.values()].find(s=>s.answers.every((v,k)=>k===7||v===answers[k]))
   if(device.space!=='owner'&&matched)return {...checkedPlan(brief,matched),example:true}
   const result=await bridge.enqueue('ask',{name:'本次访谈',answers},device,signal)
   check(result?.engine?.model==='claude-opus-5-5'&&result.engine.effort==='high','指定模型没有连接。',503)
   return {...checkedPlan(brief,result),engine:result.engine}
  }
  if(p==='/api/pdf'||p==='/api/html'){
   const plan=checkedPlan(validBrief(body),body)
   if(p==='/api/html'){
    res.setHeader('content-disposition','attachment; filename="brief.html"')
    return reply(res,htmlFile(plan,css),'text/html; charset=utf-8')
   }
   const match=[...cases].find(([,v])=>JSON.stringify(plan)===JSON.stringify(v))
   let pdf
   if(match)pdf=readFileSync(join(dir,'reports',match[0]+'.pdf'))
   else{
    check(device.space==='owner'||customers.allow(device,'pdf'),'试算后的报告可用「存网页」下载，再打印成文件。',403)
    const result=await bridge.enqueue('pdf',plan,device,signal)
    pdf=Buffer.from(result?.bytes||'','base64')
    check(pdf.length>8000&&pdf.subarray(0,4).toString()==='%PDF','请稍后再试，或先下载网页。')
   }
   res.setHeader('content-disposition','attachment; filename="brief.pdf"')
   return reply(res,searchableReport(pdf,htmlFile(plan,css)),'application/pdf')
  }
  problem('没有这个页面。',404)
 }
 return {action,allow:customers.allow}
}
