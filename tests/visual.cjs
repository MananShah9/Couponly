const {chromium}=require('playwright')
;(async()=>{
 const b=await chromium.launch({channel:'chrome',args:['--no-sandbox']})
 const p=await b.newPage({viewport:{width:1440,height:1000}})
 p.on('pageerror',e=>console.log(e))
 await p.goto('http://127.0.0.1:18737/')
 await p.waitForSelector('.coupon',{timeout:4000})
 await p.evaluate(()=>document.fonts.ready)
 for(const [width,height] of [[1440,1000],[390,844],[820,1120],[1024,800],[360,870]]){
  await p.setViewportSize({width,height})
  await p.screenshot({path:'data/test/coupon'+width+'.png'})
  console.log(width,await p.evaluate(()=>[document.body.scrollWidth,document.querySelector('.tabs').scrollWidth,document.querySelector('.tabs').offsetWidth]))
 }
 await b.close()
})().catch(e=>{console.log(e);process.exit(1)})
