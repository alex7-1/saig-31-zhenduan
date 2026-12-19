import {createHash,randomBytes} from 'node:crypto'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync,statSync} from 'node:fs'
import {join} from 'node:path'
export const homes={'30':'kaidian30.jidingding.cn','31':'zhenduan31.jidingding.cn','34':'paiban34.jidingding.cn'}
export const dayMs=86400e3
export const rand=(n=24)=>randomBytes(n).toString('base64url')
export const digest=raw=>createHash('sha256').update(raw).digest('hex')
export function problem(message,status=400){const e=new Error(message);e.status=status;throw e}
export function check(value,message,status=400){if(!value)problem(message,status);return value}
export function reply(res,data,type='application/json; charset=utf-8',status=200){
 if(res.writableEnded||res.destroyed)return
 res.statusCode=status
 res.setHeader('content-type',type)
 const raw=Buffer.isBuffer(data)?data:Buffer.from(typeof data==='string'?data:JSON.stringify(data))
 res.setHeader('content-length',raw.length)
 res.end(raw)
}
export async function collect(req,cap=50000,media='application/json'){
 check((req.headers['content-type']||'').split(';')[0]===media,'请检查发送格式。',415)
 check(Number(req.headers['content-length']||0)<=cap,'发送的内容太长。',413)
 const buffers=[]
 let size=0
 for await(const part of req){size+=part.length;check(size<=cap,'发送的内容太长。',413);buffers.push(part)}
 return Buffer.concat(buffers)
}
export function bodyOf(raw){
 let value
 try{value=JSON.parse(raw.toString('utf8'))}catch{}
 return check(value&&typeof value==='object'&&!Array.isArray(value)&&value,'资料格式不完整。')
}
export const json=async req=>bodyOf(await collect(req))
const mime={html:'text/html; charset=utf-8',mjs:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',svg:'image/svg+xml',png:'image/png'}
export function sendPublic(res,base,file){
 check(/^[A-Za-z0-9_-]+[.](?:html|mjs|css|svg|png)$/.test(file),'页面不存在。',404)
 const target=join(base,'public',file)
 check(statSync(target,{throwIfNoEntry:false})?.isFile(),'页面不存在。',404)
 const ext=file.split('.').pop()
 if(ext==='png'||ext==='svg')res.setHeader('cache-control','public, max-age=3600')
 return reply(res,readFileSync(target),mime[ext])
}
export function storage(dir){
 const db=new DatabaseSync(join(dir,'app.sqlite'))
 db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=2000; PRAGMA trusted_schema=OFF; PRAGMA temp_store=MEMORY; PRAGMA max_page_count=65536;')
 db.exec("CREATE TABLE IF NOT EXISTS spaces (id TEXT PRIMARY KEY, payload TEXT NOT NULL, changed INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS devices (tag TEXT PRIMARY KEY, space TEXT NOT NULL, until INTEGER NOT NULL, created INTEGER NOT NULL); CREATE INDEX IF NOT EXISTS byspace ON devices(space); CREATE TABLE IF NOT EXISTS links (kind TEXT NOT NULL, tag TEXT NOT NULL, space TEXT NOT NULL, item TEXT NOT NULL, until INTEGER NOT NULL, PRIMARY KEY(kind,tag), UNIQUE(kind,space,item));")
 const statements=new Map()
 const sql=s=>{if(!statements.has(s))statements.set(s,db.prepare(s));return statements.get(s)}
 const transaction=fn=>{
  db.exec('BEGIN IMMEDIATE')
  try{const x=fn();db.exec('COMMIT');return x}catch(e){db.exec('ROLLBACK');throw e}
 }
 function sweep(){
  const t=Date.now()
  transaction(()=>{
   sql('DELETE FROM devices WHERE until<?').run(t)
   sql('DELETE FROM links WHERE until<?').run(t)
   sql("DELETE FROM spaces WHERE id<>'owner' AND changed<? AND NOT EXISTS(SELECT 1 FROM devices WHERE space=spaces.id) AND NOT EXISTS(SELECT 1 FROM links WHERE space=spaces.id)").run(t-31*dayMs)
  })
 }
 sweep()
 const job=setInterval(()=>{try{sweep()}catch{}},3600000);job.unref()
 return {
  sql,transaction,
  read(space,fallback){const row=sql('SELECT payload FROM spaces WHERE id=?').get(space);return row?JSON.parse(row.payload):fallback()},
  save(space,value){
   const str=JSON.stringify(value)
   check(Buffer.byteLength(str)<=4*1024*1024,'这个试用空间的内容已满。',409)
   sql('INSERT INTO spaces VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,changed=excluded.changed').run(space,str,Date.now())
  },
  close(){clearInterval(job);db.close()}
 }
}
export function identity(id,store,dev=false){
 const name=dev?'dev-'+id:'__Host-wuhan'+id
 const {sql}=store
 const enrol=new Map()
 const ownerDays=90
 const cookie=(res,value,ttl)=>res.setHeader('Set-Cookie',name+'='+value+'; Path=/; Max-Age='+Math.floor(ttl/1000)+'; HttpOnly; SameSite=Lax'+(dev?'':'; Secure'))
 const identify=req=>{
  const part=(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(name+'='))
  const v=part?.slice(name.length+1)
  if(!v||!/^[A-Za-z0-9_-]{32}$/.test(v))return null
  const tag=digest(v)
  return sql('SELECT space,tag,until FROM devices WHERE tag=? AND until>?').get(tag,Date.now())||null
 }
 function open(req,res,body){
  const before=identify(req)
  if(body.action==='leave'){
   if(before){
    sql('DELETE FROM devices WHERE tag=?').run(before.tag)
    for(const [k,v] of enrol)if(v.issuer===before.tag)enrol.delete(k)
   }
   cookie(res,'',0);return {left:true}
  }
  const code=body.code
  if(!code&&before){
   if(before.space==='owner'&&before.until<Date.now()+60*dayMs){
    const raw=rand()
    before.until=Date.now()+ownerDays*dayMs
    sql('UPDATE devices SET tag=?, until=?, created=? WHERE tag=?').run(digest(raw),before.until,Date.now(),before.tag)
    cookie(res,raw,ownerDays*dayMs)
   }
   return {owner:before.space==='owner',until:before.until}
  }
  const owner=!!code
  if(owner){
   check(typeof code==='string'&&/^[a-zA-Z0-9_-]{32}$/.test(code),'请重新扫码。',403)
   const stamped=digest(code)
   const valid=enrol.get(stamped)
   check(valid?.until>Date.now()&&(!valid.issuer||sql("SELECT 1 FROM devices WHERE tag=? AND space='owner' AND until>?").get(valid.issuer,Date.now())),'本人码已用过或过期，请换个码。',403)
   enrol.delete(stamped)
  }
  const raw=rand(),space=owner?'owner':rand(18),ttl=dayMs*(owner?ownerDays:30),until=Date.now()+ttl
  if(!owner)check(sql('SELECT count(*) AS n FROM devices').get().n<12000,'试用人数较多，请稍后再试。',429)
  store.transaction(()=>{
   if(before&&before.space==='owner')sql('DELETE FROM devices WHERE tag=?').run(before.tag)
   sql('INSERT INTO devices VALUES(?,?,?,?)').run(digest(raw),space,until,Date.now())
   if(owner)sql("DELETE FROM devices WHERE space='owner' AND tag NOT IN (SELECT tag FROM devices WHERE space='owner' ORDER BY created DESC LIMIT 10)").run()
  })
  cookie(res,raw,ttl)
  return {owner,until}
 }
 return {
  open,
  who(req){return check(identify(req),'这台设备的连接已过期，请刷新页面。',401)},
  valid(tag){return !!sql('SELECT 1 FROM devices WHERE tag=? AND until>?').get(tag,Date.now())},
  create(issuer){
   const code=rand(),until=Date.now()+300000
   for(const [k,v] of enrol)if(v.until<Date.now()||(issuer&&v.issuer===issuer))enrol.delete(k)
   if(enrol.size>=12)enrol.delete(enrol.keys().next().value)
   enrol.set(digest(code),{until,issuer})
   return {code,until}
  },
  info(code){
   const n=sql("SELECT count(*) AS n FROM devices WHERE space='owner' AND until>?").get(Date.now()).n
   return {connected:n,unused:typeof code==='string'&&enrol.get(digest(code))?.until>Date.now()}
  },
  discard(code){if(typeof code==='string')enrol.delete(digest(code))},
  revoke(){enrol.clear();sql("DELETE FROM devices WHERE space='owner'").run();return {done:true}}
 }
}
