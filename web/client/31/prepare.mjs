/* Build just the two 31 clients in a new local directory. Does not publish. */
import {mkdirSync,copyFileSync,constants,readFileSync} from 'node:fs'
import {dirname,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
import {strict as assert} from 'node:assert'

const here=dirname(fileURLToPath(import.meta.url))
const client=dirname(here)
const work=resolve(here,'../../..')
if(process.argv.length!==3)throw Error('请指定一个新的本地检查目录。')
const dest=resolve(process.argv[2])
mkdirSync(dest)
const offline=join(dest,'offline')
execFileSync(process.execPath,[join(work,'qa/build.mjs'),'31'],{
 env:{...process.env,BUILD_TO:offline},windowsHide:true,stdio:'inherit'
})
const base=join(offline,'31/public')
const web=join(dest,'web/31/public')
mkdirSync(web,{recursive:true})
const put=(dir,file,to=file)=>copyFileSync(join(dir,file),join(web,to),constants.COPYFILE_EXCL)
for(const file of ['app.mjs','customers.mjs','index.html','paper.css','listen.mjs','mini-factory.png','mini-bakery.png','mini-repair.png'])put(here,file)
for(const file of ['ui.mjs','boot.mjs','owner.mjs','code.mjs'])put(client,file)
for(const file of ['brief.mjs','report.mjs','report.css','base.css','logo.svg','icons.mjs',
 'case-factory.png','case-bakery.png','case-repair.png'])put(base,file)
put(join(work,'qa/node_modules/qrcode-generator/dist'),'qrcode.mjs')
assert(readFileSync(join(web,'paper.css')).equals(readFileSync(join(base,'style.css'))),'两个版本的界面样式不同，请核对。')
for(const dir of [base,web]){
 execFileSync(process.execPath,['--check',join(dir,'app.mjs')],{windowsHide:true})
 assert(!readFileSync(join(dir,'app.mjs'),'utf8').includes('\uFFFD'))
}
console.log('31 号桌面版和网页前端已准备好。')
