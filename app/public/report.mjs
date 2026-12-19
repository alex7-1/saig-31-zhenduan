import {format as f,showAnswer,questions,estimate,dayRate} from './brief.mjs'
const e=t=>String(t??'').replace(/[<>"'&]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]))
const amount=(a,b)=>f(a)+'–'+f(b)
const phrase=(label,value)=>`<div class="rp-line"><strong>${label}</strong><span>${e(value)}</span></div>`
const yuan=(a,b)=>'¥'+amount(a,b)
const stamp=`<svg viewBox="0 0 34 31" width="31" height="28" fill="none" aria-hidden="true"><path d="M2 25 9 6h7L9 25zm11 0L20 6h7l-7 19z" fill="#2154db"/><circle cx="28.4" cy="21.4" r="4.3" fill="#1e6654"/></svg>`
export function reportHTML(r){
 const a=r.answers,q=estimate(a,r.items)
 const label=n=>q.phase>n?'首期':q.budget===null?'待定':'候选'
 const page=(num,title,body)=>`<article class="sheet report-${num}"><div class="rp-top"><span>${stamp}见微诊断</span><span>${e(r.name)}　/　虚构访谈</span></div>
 <div class="rp-title"><h2>${title}</h2><b>0${num}</b></div>${body}
 <div class="rp-foot"><span>初步建议 · 仅供试点讨论 · 不承诺收益</span><span>${num} / 3</span></div></article>`
 return `<div class="report">${page(1,'企业智能化诊断报告',`
 <div class="rp-overview"><b>现状判断</b><p>${e(r.summary)}</p></div>
 <div class="rp-decision"><b>${q.decision}</b><p>${e(q.advice)}</p></div>
 <h3>访谈记录</h3>
 <dl class="rp-facts">${a.map((v,k)=>`<div><dt>${questions[k].label}</dt><dd>${e(showAnswer(v,k))}</dd></div>`).join('')}</dl>
 <h3>三项试点，按建议顺序</h3>
 <div class="rp-stage">${r.items.map((row,k)=>`<div><span class="rp-index">0${k+1}</span><b>${e(row.title)}</b><span>${q.rows[k].lo}–${q.rows[k].hi} 个工作日</span><span>${yuan(q.rows[k].feeLo,q.rows[k].feeHi)}</span><strong>${label(k)}</strong></div>`).join('')}</div>
 <section class="rp-notes">${phrase('先做一步',r.start)}${phrase('待核条件',r.checkFirst)}</section>
 `)}
 ${page(2,'三个可落地的智能体',`
 <p class="rp-lead">每项先用脱敏样单演练，结果由指定岗位复核。遇到冲突，保留原始记录等待处理。</p>
 <div class="rp-proposals">${r.items.map((v,k)=>`<section class="rp-card">
 <div class="rp-cardhead"><span class="rp-number">0${k+1}</span><h3>${e(v.title)}</h3><span>${e(v.owner)}复核</span></div>
 ${phrase('触发与输入',v.source)}
 <div class="rp-line"><strong>执行步骤</strong><span class="rp-flow">${v.steps.map((s,i)=>`<span><b>${i+1}</b> ${e(s)}</span>`).join('')}</span></div>
 ${phrase('交付结果',v.out)}${phrase('交给人工',v.stop)}${phrase('验收样例',v.test)}
 </section>`).join('')}</div>
 <div class="rp-verify"><b>怎么验收</b><p>由${e(a[5]==='负责人待定'?'企业指定岗位':a[5])}另备 10 份脱敏样单，含 2 份异常。先封存人工答案，再核对输出、依据和异常处理。未通过就保留原流程，修正后换一批重测。</p></div>
 `)}
 ${page(3,'工期与报价依据',`
 <div class="rp-numbers"><div><small>三项合计 · 人民币</small><b>${yuan(q.feeLo,q.feeHi)}</b></div><div><small>依次实施</small><b>${q.low}–${q.high} 个工作日</b></div><div><small>假设单价</small><b>¥${f(dayRate)} / 人天</b></div></div>
 <h3>逐项核算</h3>
 <div class="rp-scroll"><table><thead><tr><th>建议</th><th>整理</th><th>接入</th><th>制作</th><th>验收</th><th>人天</th><th>金额（元）</th></tr></thead>
 <tbody>${q.rows.map((v,k)=>`<tr><th>${e(r.items[k].title)}</th><td>${q.ready}</td><td>${q.connect}</td><td>${v.build}–${v.build+2}</td><td>${q.check}</td><td>${v.lo}–${v.hi}</td><td>${amount(v.feeLo,v.feeHi)}</td></tr>`).join('')}</tbody>
 <tfoot><tr><th>合计</th><td>${q.ready*3}</td><td>${q.connect*3}</td><td>${q.rows.reduce((t,v)=>t+v.build,0)}–${q.rows.reduce((t,v)=>t+v.build,6)}</td><td>${q.check*3}</td><td>${q.low}–${q.high}</td><td>${amount(q.feeLo,q.feeHi)}</td></tr></tfoot></table></div>
 <p class="rp-example">首项下限　（${q.ready} ＋ ${q.connect} ＋ ${q.rows[0].build} ＋ ${q.check}）× ${f(dayRate)} ＝ ${f(q.rows[0].feeLo)} 元</p>
 <h3>为什么这样估</h3>
 <section class="rp-notes rp-cost">
 ${phrase('单价','内部演练假设每人每月综合成本 30,000 元，按 20 个工作日分摊，每天 8 小时。一人逐项实施，资料齐备后起算。')}
 ${phrase('整理',a[4]+'，每项 '+q.ready+' 天。统一表格 1 天，多表 2 天，纸单和照片 3 天，尚未整理 4 天。')}
 ${phrase('接入',q.approach+'每项按 '+q.passage+' 天计。草稿或文件 1 天，已知系统 2 天，未明 3 天。'+(q.guard?'内网权限额外核对 1 天。':''))}
 ${phrase('制作','单表整理 2 天，多条规则 3 天，跨表核对 4 天。下限按一个模板，上限每项加 2 天兼容第二个模板和边界情况。')}
 ${r.items.map((v,k)=>phrase('第'+(k+1)+'项',v.level+' · '+v.reason)).join('')}
 ${phrase('验收','每项 '+q.check+' 天。基础回放和修正 2 天，月量超 2,000 单或数量未知时增加 1 天批测。')}
 </section>
 <div class="rp-verify"><b>首期和边界</b><p>按建议顺序累加上限，预算够才纳入。${e(a[6])}，不自动对外发送、审批或回写。各项独立试点，不计复用折扣。未含税、硬件、外部软件、模型用量、差旅、运维或正式部署，等待审批另计。报价仅作演练。</p></div>
 `)}</div>`
}
export function htmlFile(r,css){
 return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>${e(r.name)} · 转型初诊</title><style>*{box-sizing:border-box}body{margin:0;background:#eef0f4;color:#17233c}${css}</style></head><body>${reportHTML(r)}</body></html>`
}
