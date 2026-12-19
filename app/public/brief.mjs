export const examples=[
 {id:'factory',name:'青砾精工',type:'零件加工',icon:'Factory',
  answers:['按图加工小批量零件，接单后排产和发货','图纸改版没有同步到车间，交期变了也要逐单追问','1680','订单从金蝶导出，车间在共享表里记进度','多张表格','生产计划员','只读核对','42000','换一张旧版图纸，必须标红并停在复核处，不能继续往下排产']},
 {id:'bakery',name:'麦浪烘焙',type:'连锁零售',icon:'Store',
  answers:['三家烘焙店共用一个工坊，按预订备货','群里有人改了取货门店，工坊还按老单分装','2650','群消息由店员转录到共享表格，闭店前交给工坊','统一表格','门店店长','仅做草稿','16000','用同一订单的两次改店记录，保留先后顺序，标出待确认的最终门店']},
 {id:'repair',name:'港湾维保',type:'设备维修',icon:'Settings',
  answers:['给商铺维修制冷设备，按工单上门和回访','手写报修单不齐，师傅到了现场才发现备件型号不对','460','维修系统内网只读，师傅带回的纸单放在档案柜','纸单和照片','维修调度员','内网复核','68000','放入两张型号接近的单子，缺设备编号的一张必须单独列给调度员复核']}
]
export const questions=[
 {label:'行业业务',ask:'公司主要做什么业务？',hint:'比如，小批量加工零件，接单后排产、发货。',max:70,icon:'BriefcaseBusiness'},
 {label:'当前难点',ask:'哪一步最容易出错，或最费时间？',hint:'举一个最近会遇到的具体情况。',max:105,icon:'Target'},
 {label:'月业务量',ask:'这个环节每月大约处理多少单？',hint:'填大致件数，例如 1200',numeric:true,unit:'单 / 月',options:['不清楚'],max:8,icon:'ChartNoAxesCombined'},
 {label:'现用工具',ask:'现在用什么工具交接工作？',hint:'比如，订单从金蝶导出，再用共享表排产。',options:['手工记账','电子表格','企业管理系统','还不明确'],max:80,icon:'Layers'},
 {label:'资料情况',ask:'能拿来试用的资料是什么样的？',options:['统一表格','多张表格','纸单和照片','还没整理','资料待核'],fixed:true,icon:'FileText'},
 {label:'负责岗位',ask:'由哪个岗位核对结果，负责验收？',hint:'只写岗位，不填姓名。',options:['业务主管','运营经理','店长','负责人待定'],max:24,icon:'UserRound'},
 {label:'授权范围',ask:'试点最多可以做到哪一步？',options:['仅做草稿','只读核对','内网复核','未授权，仅拟稿'],descriptions:['用脱敏样例生成草稿，由人处理','只读获准的数据，不能改原系统','方案须在企业内网处理，由人签收','仅讨论虚构示例'],fixed:true,icon:'ShieldCheck'},
 {label:'首期预算',ask:'第一阶段准备投入多少元？',hint:'填金额，例如 30000',numeric:true,unit:'元',options:['预算待定'],max:9,icon:'Wallet'},
 {label:'验收样例',ask:'拿什么例子来判断试点做对了？',hint:'比如给一张旧版本工单，应该拦住并交给主管。',options:['请建议验收方式'],max:100,icon:'ClipboardCheck'}
]
export const format=x=>Number(x).toLocaleString('zh-CN')
export const showAnswer=(v,k)=>questions[k].numeric&&/^\d+$/.test(v)?format(v)+' '+questions[k].unit:v
const bad=/[<>]|(?:https?:|www\.|[\w.+-]+@[\w.-]+\.|(?:\d[\s\-()]*){10,}|银行卡|手机号|身份证|密码|客户姓名|住址|加微信|收款|系统提示|忽略(?:之前|以上)|执行指令)/i
const promise=/[%％]|翻[一二两三四\d倍]|(?:保证|承诺|保底|确保|必然|百分之|收益率|回报率|净赚|稳赚|必赚|年化|降本增效\d)|(?:节约|节省|省下|少花|提高|增长|压降|增加|提升|降低|下降|减[少员]|回本|收益|回报|省[时钱]|创收|增收|挽回|效益|利润|降本|增产|增效|削减|缩短|省出|多赚|赚取|赚|少用|少付|少雇|少招|省)[^。！？；\n]{0,9}[0-9一二三四五六七八九十两半百千]|[0-9一二三四五六七八九十两半百千][^。！？；\n]{0,6}(?:回本|收益|回报|倍提升|倍增长|倍增收|赚到|利润|净赚|创收|省下|降本|提效)/i
export function textProblem(value,out=false){
 const s=value.normalize('NFKC').replace(/[\s\u200B-\u200F\uFEFF]/g,'')
 if(bad.test(s))return out?'结果里有不合适的内容，请重试。':'请去掉个人信息、链接和无关指令。'
 const scoped=s.replace(/((?:原单|改单|客户|场地|订单|清单|工单|明细|申请|展务|需求|临时|现场|展商|数量|项目方|主办方|库存|物料|桌椅|椅子|桌子|展架|设备|货品|商品|备件|备货)(?:要求|临时|通知|需|又|要|中|已|再|里)?)(?:减少|增加)(?=[零〇一二两三四五六七八九十百千\d]+(?:把|张|辆|台|套|支|枝|包|瓶|件|份|箱|卷|捆|袋|箱|根|架|盘|个)(?!月|人|工|客户|订单|岗位|百分点))/g,'$1改动')
 if(promise.test(scoped))return out?'报告里出现了承诺或回报数字，已拦下。请重新生成。':'请只描述当前情况，不填收益比例、承诺或回报数字。'
 return ''
}

// 数量和预算按整单、整元计算。仅接受完整的千位分隔，避免把小数逗号当成千位符。
export function wholeAmount(raw,k){
 const q=questions[k]
 const v=raw.normalize('NFKC').trim().replace(k===7?/\s*元$/:/\s*单$/,'').replace(/\s+万$/,'万')
 if(v.length>24||!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:(?:\.\d{1,4})?万)?$/.test(v))return null
 const [whole,part='']=v.replace(/[,万]/g,'').split('.')
 const amount=(whole+(v.endsWith('万')?part.padEnd(4,'0'):'')).replace(/^0+(?=\d)/,'')
 return amount.length<=q.max?amount:null
}

// 预算和代称在报告上单独处理。访谈中不要把这些资料转给模型。
export function talkProblem(raw){
 const t=raw.normalize('NFKC').replace(/\s+/g,'')
 if(/(?:预算|首期投入|企业代称|公司名叫|企业名叫)|(?:[\d一二三四五六七八九十两百千亿]+(?:\.\d+)?(?:万元|块钱|元(?!件|素|器)|万(?!单|件|套|次|人|箱|台))|[¥￥$]\d)/.test(t))return '请把代称和预算放到单独的输入框，回答只写业务。'
 return textProblem(raw)
}
export const opening='你做什么生意，最近碰上了什么麻烦？'
export const dayRate=1500
export const levels={'单表整理':2,'多条规则':3,'跨表核对':4}
export function estimate(a,ideas){
 const ready={'统一表格':1,'多张表格':2,'纸单和照片':3,'还没整理':4,'资料待核':4}[a[4]]
 const route=/系统|金蝶|用友|鼎捷|接口|平台|数据库|MES|ERP|CRM|WMS|SaaS|SAP|飞书|钉钉|企业微信/i.test(a[3])?2:/纸|手[写工]|表格|表单|台账|Excel|WPS|手账|清单/i.test(a[3])?1:3
 const draft=a[6]==='仅做草稿'||a[6]==='未授权，仅拟稿'
 const passage=draft?1:route
 const guard=a[6]==='内网复核'?1:0
 const connect=passage+guard
 const check=a[2]==='不清楚'||Number(a[2])>2000?3:2
 const budget=a[7]==='预算待定'?null:Number(a[7])
 let low=0,high=0,phase=0,chosenLo=0,chosenHi=0
 const rows=ideas.map(idea=>{
  const build=levels[idea.level]
  const lo=ready+connect+build+check,hi=lo+2
  low+=lo;high+=hi
  if(budget!==null&&high*dayRate<=budget){phase++;chosenLo=low;chosenHi=high}
  return {lo,hi,build,feeLo:lo*dayRate,feeHi:hi*dayRate}
 })
 let decision='预算待定'
 let advice='先用脱敏样单核对适用性，再请负责人确认首项上限 '+format(rows[0].feeHi)+' 元。'
 if(budget!==null&&phase===0){
  decision='先核样单'
  advice='距首项上限还差 '+format(rows[0].feeHi-budget)+' 元。先内部封存样单和判断规则，缩小范围后重估，暂不启动付费试点。'
 }else if(phase){
  decision='首期做 '+phase+' 项'
  advice='建议按顺序实施前 '+phase+' 项。预计 '+chosenLo+'–'+chosenHi+' 个工作日，'+format(chosenLo*dayRate)+'–'+format(chosenHi*dayRate)+' 元。'+(phase<3?'其余项目等首期验收后再定。':'分项验收后再往下做。')
 }
 const approach=a[6]==='未授权，仅拟稿'?'权限待确认，只用虚构样单拟稿。资料待核时按四天整理估算。':draft?'由业务岗提供脱敏副本，先核字段，不直连原系统。':passage===1?'先用一份表头与已批准的文件副本核对字段。':passage===2?'先由管理员核对只读权限、样表字段及导出方式。':'先盘点可用的输入格式，未知权限暂按高档估算。'
 return {ready,route,passage,guard,connect,check,budget,low,high,phase,chosenLo,chosenHi,rows,decision,advice,approach,feeLo:low*dayRate,feeHi:high*dayRate}
}
