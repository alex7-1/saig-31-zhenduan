import qr from './qrcode.mjs'
export function paint(element,url){
 const q=qr(0,'M')
 q.addData(url);q.make()
 const n=q.getModuleCount(),ctx=element.getContext('2d')
 element.width=element.height=(n+8)*10
 ctx.fillStyle='#fff';ctx.fillRect(0,0,element.width,element.height);ctx.fillStyle='#0c332d'
 for(let i=0;i<n;++i)for(let k=0;k<n;++k)if(q.isDark(i,k))ctx.fillRect((k+4)*10,(i+4)*10,10,10)
}
