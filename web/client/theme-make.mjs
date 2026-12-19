// 明暗模式：按原样式逐条生成深色覆盖，三站共用。
// 做法：每条带颜色的样式按用途换色（底色变深、文字变浅、边框居中、阴影变黑），
// 选择器前加 html[data-theme="dark"]，同一类属性整组重写，保持原来的层叠先后。
// 原样式文件不动；离线电脑版不受影响。打印（@media print）不套深色。
import assert from 'node:assert/strict'

// ---------- 颜色换算（OKLab） ----------
const named={white:'#ffffff',black:'#000000',gray:'#808080',grey:'#808080',red:'#ff0000',green:'#008000',blue:'#0000ff',orange:'#ffa500',yellow:'#ffff00',silver:'#c0c0c0',whitesmoke:'#f5f5f5',gainsboro:'#dcdcdc',lightgray:'#d3d3d3',lightgrey:'#d3d3d3',darkgray:'#a9a9a9',darkgrey:'#a9a9a9',dimgray:'#696969',ivory:'#fffff0',snow:'#fffafa',linen:'#faf0e6',beige:'#f5f5dc',navy:'#000080',teal:'#008080',maroon:'#800000',crimson:'#dc143c',tomato:'#ff6347',gold:'#ffd700'}
const toLin=c=>c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4
const toSrgb=c=>c<=0.0031308?12.92*c:1.055*c**(1/2.4)-0.055
function oklab([r,g,b]){
 r=toLin(r);g=toLin(g);b=toLin(b)
 const l=Math.cbrt(0.4122214708*r+0.5363325363*g+0.0514459929*b)
 const m=Math.cbrt(0.2119034982*r+0.6806995451*g+0.1073969566*b)
 const s=Math.cbrt(0.0883024619*r+0.2817188376*g+0.6299787005*b)
 return [0.2104542553*l+0.7936177850*m-0.0040720468*s,1.9779984951*l-2.4285922050*m+0.4505937099*s,0.0259040371*l+0.7827717662*m-0.8086757660*s]
}
function fromLab([L,A,B]){
 const l=(L+0.3963377774*A+0.2158037573*B)**3
 const m=(L-0.1055613458*A-0.0638541728*B)**3
 const s=(L-0.0894841775*A-1.2914855480*B)**3
 return [4.0767416621*l-3.3077115913*m+0.2309699292*s,-1.2684380046*l+2.6097574011*m-0.3413193965*s,-0.0041960863*l-0.7034186147*m+1.7076147010*s]
}
function lch2rgb(L,C,h){
 // 超出色域时降低彩度，保住亮度和色相。
 for(let i=0;i<40;i++){
  const rgb=fromLab([L,C*Math.cos(h),C*Math.sin(h)])
  if(rgb.every(v=>v>=-0.0005&&v<=1.0005))return rgb.map(v=>toSrgb(Math.min(1,Math.max(0,v))))
  C*=0.9
 }
 return fromLab([L,0,0]).map(v=>toSrgb(Math.min(1,Math.max(0,v))))
}
function parseColor(t){
 t=t.trim().toLowerCase()
 if(named[t])t=named[t]
 let m=t.match(/^#([0-9a-f]{3,8})$/)
 if(m){
  let h=m[1]
  if(h.length===3||h.length===4)h=[...h].map(c=>c+c).join('')
  if(h.length!==6&&h.length!==8)return null
  const n=[0,2,4,6].map(i=>i<h.length?parseInt(h.slice(i,i+2),16)/255:1)
  return {rgb:n.slice(0,3),a:n[3]}
 }
 m=t.match(/^rgba?\(([^)]*)\)$/)
 if(m){
  const parts=m[1].replace(/\//,' ').replace(/,/g,' ').split(/\s+/).filter(Boolean)
  if(parts.length<3)return null
  const ch=parts.slice(0,3).map(p=>p.endsWith('%')?parseFloat(p)/100:parseFloat(p)/255)
  const a=parts[3]===undefined?1:parts[3].endsWith('%')?parseFloat(parts[3])/100:parseFloat(parts[3])
  if(ch.some(Number.isNaN)||Number.isNaN(a))return null
  return {rgb:ch,a}
 }
 m=t.match(/^hsla?\(([^)]*)\)$/)
 if(m){
  const p=m[1].replace(/\//,' ').replace(/,/g,' ').split(/\s+/).filter(Boolean)
  const h=parseFloat(p[0])/360,s=parseFloat(p[1])/100,l=parseFloat(p[2])/100
  const a=p[3]===undefined?1:p[3].endsWith('%')?parseFloat(p[3])/100:parseFloat(p[3])
  const f=n=>{const k=(n+h*12)%12,q=s*Math.min(l,1-l);return l-q*Math.max(-1,Math.min(k-3,9-k,1))}
  return {rgb:[f(0),f(8),f(4)],a}
 }
 return null
}
const hex=v=>Math.round(v*255).toString(16).padStart(2,'0')
function fmt(rgb,a){
 if(a>=0.999)return '#'+rgb.map(hex).join('')
 return 'rgba('+rgb.map(v=>Math.round(v*255)).join(',')+','+(+a.toFixed(3))+')'
}
// 底色：浅底变深（纯白卡片比米白页面略亮，保留层次），深底稍提亮，半透明深色遮罩保持原样。
function mapBg(L,C){
 // 彩色按钮、色块：保持鲜明，只略压暗，白字照样看得清。
 if(C>0.1&&L<0.8)return [Math.max(0.40,Math.min(L,L*0.88)),Math.min(C,0.17)]
 if(L>=0.9)return [0.215+(L-0.9)*0.55,Math.min(C*0.8,0.05)]
 if(L>=0.5)return [0.215+(0.9-L)*0.55,Math.min(C*0.8,0.09)]
 return [0.435-(0.5-L)*0.28,Math.min(C,0.13)]
}
// 文字：深字变浅，浅字保持。
const mapFg=(L,C)=>[Math.min(0.955,Math.max(L,1-0.42*L)),Math.min(C,0.15)]
// 边框：浅线变成比卡片稍亮的线，深线变浅。
const mapBd=(L,C)=>L>=0.5?[0.355+(1-L)*0.32,Math.min(C,0.06)]:[0.52+(0.5-L)*0.78,Math.min(C,0.14)]
function mapColor(text,role){
 const c=parseColor(text)
 if(!c)return text
 const [L,A,B]=oklab(c.rgb),C=Math.hypot(A,B),h=Math.atan2(B,A)
 if(c.a===0)return text
 let out
 if(role==='sh'){
  if(L<0.5)return fmt([0,0,0],Math.min(0.85,c.a*1.6))
  out=mapBg(L,C)
 }else if(role==='bg'){
  if(c.a<1&&L<0.35)return text
  out=mapBg(L,C)
 }else if(role==='fill')out=L>=0.8?mapBg(L,C):mapFg(L,C)
 else if(role==='bd')out=mapBd(L,C)
 else out=mapFg(L,C)
 return fmt(lch2rgb(out[0],out[1],h),c.a)
}

// ---------- 样式解析 ----------
function stripComments(css){
 let out='',i=0
 while(i<css.length){
  const ch=css[i]
  if(ch==='"'||ch==="'"){
   let j=i+1
   while(j<css.length&&css[j]!==ch){if(css[j]==='\\')j++;j++}
   out+=css.slice(i,j+1);i=j+1;continue
  }
  if(ch==='/'&&css[i+1]==='*'){const j=css.indexOf('*/',i+2);i=j<0?css.length:j+2;continue}
  out+=ch;i++
 }
 return out
}
// 在顶层（不在括号和引号里）找字符。
function scan(text,from,stopChars){
 let depth=0
 for(let i=from;i<text.length;i++){
  const ch=text[i]
  if(ch==='"'||ch==="'"){let j=i+1;while(j<text.length&&text[j]!==ch){if(text[j]==='\\')j++;j++}i=j;continue}
  if(ch==='('||ch==='[')depth++
  else if(ch===')'||ch===']')depth--
  else if(depth===0&&stopChars.includes(ch))return i
 }
 return -1
}
function splitTop(text,sep){
 const out=[];let start=0
 for(;;){const i=scan(text,start,sep);if(i<0){out.push(text.slice(start));break}out.push(text.slice(start,i));start=i+1}
 return out
}
function parse(css){
 css=stripComments(css)
 let i=0
 function block(){
  const nodes=[]
  while(i<css.length){
   while(i<css.length&&/\s/.test(css[i]))i++
   if(i>=css.length)break
   if(css[i]==='}'){i++;break}
   const open=scan(css,i,'{;}')
   if(open<0){i=css.length;break}
   if(css[open]===';'){nodes.push({at:css.slice(i,open).trim()});i=open+1;continue}
   if(css[open]==='}'){i=open;continue}
   const head=css.slice(i,open).trim()
   i=open+1
   if(head.startsWith('@')){
    const name=head.match(/^@([\w-]+)/)[1].toLowerCase()
    if(['media','supports','container','layer','document'].includes(name))nodes.push({at:head,name,kids:block()})
    else{
     // @keyframes、@font-face 等原样跳过。
     let depth=1
     while(i<css.length&&depth){const ch=css[i];if(ch==='{')depth++;else if(ch==='}')depth--;i++}
    }
    continue
   }
   const close=scan(css,i,'}')
   const body=css.slice(i,close<0?css.length:close)
   i=close<0?css.length:close+1
   nodes.push({sel:head,decls:splitTop(body,';').map(d=>{
    const c=d.indexOf(':')
    if(c<0)return null
    let prop=d.slice(0,c).trim(),value=d.slice(c+1).trim(),imp=false
    if(!prop.startsWith('--'))prop=prop.toLowerCase()
    const m=value.match(/\s*!\s*important\s*$/i)
    if(m){imp=true;value=value.slice(0,m.index).trim()}
    return prop?{prop,value,imp}:null
   }).filter(Boolean)})
  }
  return nodes
 }
 return block()
}

// ---------- 属性分组 ----------
function family(prop){
 if(prop==='color'||prop==='-webkit-text-fill-color'||prop==='caret-color'||prop==='accent-color')return {fam:prop,role:'fg'}
 if(prop.startsWith('text-decoration'))return {fam:'text-decoration',role:'fg'}
 if(prop.startsWith('column-rule'))return {fam:'column-rule',role:'fg'}
 if(/^outline(-color|-style|-width)?$/.test(prop))return {fam:'outline',role:'fg'}
 if(prop==='background'||prop.startsWith('background-'))return {fam:'background',role:'bg'}
 if(prop.startsWith('border')&&!/radius|collapse|spacing/.test(prop))return {fam:'border',role:'bd'}
 if(prop==='box-shadow')return {fam:prop,role:'sh'}
 if(prop==='text-shadow')return {fam:prop,role:'sh'}
 if(prop==='filter')return {fam:prop,role:'sh'}
 if(prop==='fill'||prop==='stroke')return {fam:prop,role:'fill'}
 if(prop==='scrollbar-color')return {fam:prop,role:'bd'}
 return null
}
const colorToken=/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\([^()]*\)|var\(\s*(--[\w-]+)\s*(?:,|\))|\b[a-zA-Z]+\b/g
// 换一段取值里的颜色；url(...) 原样保留。回传 [新值, 是否有颜色]。
function transform(value,role,colorVars){
 let changed=false
 const parts=[];let last=0
 const urlRe=/url\((?:[^()"']|"[^"]*"|'[^']*')*\)/gi
 let m
 while((m=urlRe.exec(value))){parts.push([value.slice(last,m.index),true]);parts.push([m[0],false]);last=m.index+m[0].length}
 parts.push([value.slice(last),true])
 const out=parts.map(([chunk,live])=>!live?chunk:chunk.replace(colorToken,(tok,varName)=>{
  if(varName){
   if(!colorVars.has(varName))return tok
   changed=true
   return tok.replace(varName,varName+'--'+role)
  }
  if(/^[a-zA-Z]+$/.test(tok)&&!named[tok.toLowerCase()])return tok
  if(/^(?:transparent|currentcolor|inherit|initial|unset)$/i.test(tok))return tok
  // 只要出现颜色就算（浅字按文字用途换色后可能不变，但仍要参与整组重写）。
  changed=true
  return mapColor(tok,role)
 }))
 return [out.join(''),changed]
}
const hasColor=(value,colorVars)=>transform(value,'fg',colorVars)[1]

function walk(nodes,fn,ctx=[]){
 for(const n of nodes){
  if(n.kids){if(!/^@media\s+print\b/i.test(n.at))walk(n.kids,fn,[...ctx,n.at])}
  else if(n.decls)fn(n,ctx)
 }
}
const prefixSel=(sel,scope)=>splitTop(sel,',').map(s=>{
 s=s.trim()
 if(/^:root\b/.test(s))return scope+s.slice(5)
 if(/^html(?![\w-])/.test(s))return scope+s.slice(4)
 return scope+' '+s
}).join(',')

/**
 * sources: [{css, when}]，按页面里真实的加载先后排列。
 * when：可选，只在这个元素还在页面上时生效（比如首屏临时样式），写成 :has() 条件。
 */
export function darkSheet(sources){
 const trees=sources.map(s=>({...s,tree:parse(s.css)}))
 // 1. 找出取值是颜色的变量（含引用别的颜色变量）。
 const defs=new Map()
 for(const t of trees)walk(t.tree,n=>{for(const d of n.decls)if(d.prop.startsWith('--')){if(!defs.has(d.prop))defs.set(d.prop,[]);defs.get(d.prop).push(d.value)}})
 const colorVars=new Set()
 for(let grew=true;grew;){
  grew=false
  for(const [name,values] of defs)if(!colorVars.has(name)&&values.some(v=>hasColor(v,colorVars))){colorVars.add(name);grew=true}
 }
 // 2. 变量的用途（同一个变量可能既当底色又当文字色）。
 const roles=new Map([...colorVars].map(v=>[v,new Map()]))
 const note=(value,role)=>{for(const m of value.matchAll(/var\(\s*(--[\w-]+)/g))if(roles.has(m[1]))roles.get(m[1]).set(role,(roles.get(m[1]).get(role)||0)+1)}
 const fams=new Set()
 for(const t of trees)walk(t.tree,n=>{for(const d of n.decls){const f=family(d.prop);if(f){note(d.value,f.role);if(hasColor(d.value,colorVars))fams.add(f.fam)}}})
 for(let grew=true;grew;){
  grew=false
  for(const [name,values] of defs){
   if(!colorVars.has(name))continue
   for(const role of roles.get(name).keys())for(const v of values)for(const m of v.matchAll(/var\(\s*(--[\w-]+)/g)){
    const r=roles.get(m[1])
    if(r&&!r.has(role)){r.set(role,1);grew=true}
   }
  }
 }
 // 3. 按原顺序输出。
 const out=[]
 for(const t of trees){
  const scope='html[data-theme="dark"]'+(t.when?':has('+t.when+')':'')
  walk(t.tree,(n,ctx)=>{
   const lines=[]
   for(const d of n.decls){
    const imp=d.imp?' !important':''
    if(d.prop.startsWith('--')){
     if(!colorVars.has(d.prop))continue
     const used=roles.get(d.prop)
     if(!used.size)continue
     for(const role of used.keys())lines.push(d.prop+'--'+role+':'+transform(d.value,role,colorVars)[0]+imp)
     const main=[...used].sort((a,b)=>b[1]-a[1])[0][0]
     lines.push(d.prop+':'+transform(d.value,main,colorVars)[0]+imp)
     continue
    }
    const f=family(d.prop)
    if(!f||!fams.has(f.fam))continue
    lines.push(d.prop+':'+transform(d.value,f.role,colorVars)[0]+imp)
   }
   if(!lines.length)return
   let rule=prefixSel(n.sel,scope)+'{'+lines.join(';')+'}'
   for(const at of [...ctx].reverse())rule=at+'{'+rule+'}'
   out.push(rule)
  })
 }
 return out.join('\n')
}

// 页头切换按钮的样式（两种模式都用）和通用深色规则。
export const toggleCss=`
:root #theme-toggle#theme-toggle{display:inline-flex;align-items:center;justify-content:center;gap:.35rem;flex:none;width:auto;min-height:40px;min-width:40px;margin:0;padding:.35rem .75rem;border-radius:999px;border:1px solid rgba(128,128,128,.55);background:transparent;box-shadow:none;color:inherit;font:inherit;font-size:.86rem;font-weight:600;line-height:1.2;letter-spacing:normal;white-space:nowrap;cursor:pointer;transform:none}
:root #theme-toggle#theme-toggle:hover{background:rgba(128,128,128,.16)}
:root #theme-toggle#theme-toggle svg{width:18px;height:18px;flex:none;display:inline-block}
:root #theme-toggle#theme-toggle .theme-sun,:root #theme-toggle#theme-toggle .theme-to-light{display:none}
:root[data-theme="dark"] #theme-toggle#theme-toggle .theme-sun,:root[data-theme="dark"] #theme-toggle#theme-toggle .theme-to-light{display:inline-block}
:root[data-theme="dark"] #theme-toggle#theme-toggle .theme-moon,:root[data-theme="dark"] #theme-toggle#theme-toggle .theme-to-dark{display:none}
:root[data-theme="dark"] #theme-toggle#theme-toggle{border-color:rgba(190,190,190,.5)}
html[data-theme="dark"]{color-scheme:dark}
@media print{html[data-theme="dark"]{color-scheme:light}#theme-toggle{display:none!important}}
`

export function themeCss(sources,fix=''){
 const dark=darkSheet(sources)
 assert(!dark.includes(String.fromCharCode(0xFFFD)))
 return '/* 明暗模式：由 client/theme-make.mjs 按本站原样式生成，原样式不动。打印不套深色。 */\n'+toggleCss.trim()+'\n@media screen{\n'+dark+'\n'+fix.trim()+'\n}\n'
}

// 取出网页里写在 <style> 里的样式，按出现顺序。
export function inlineStyles(html){
 return [...html.matchAll(/<style([^>]*)>([\s\S]*?)<\/style>/gi)].map(m=>({id:m[1].match(/id="([^"]+)"/)?.[1]||'',css:m[2]}))
}
