// Exercise the bundled paste dialog without connecting to a wallet or AI service.
const {chromium}=require('playwright')
const {execFileSync}=require('node:child_process')
const assert=require('node:assert/strict')
const bundle=execFileSync('python3',['-B','-c','import server,sys; sys.stdout.buffer.write(server.bundle())'])
const voucher='Thanks for your interest in the Example Co e-voucher worth Rs. 5,000.\nCoupon Code: DEMO7\nThe coupon code mentioned above is valid for one year.\nRedeem at www.example.org and in stores.\nThe coupon code must be utilised in a single transaction.'
const partial='Example coupon code: OFFER5\nMinimum spend ₹3000. Voucher amount 500 from Example Company.\nShop at www.example.org.'

;(async()=>{
 const browser=await chromium.launch({channel:'chrome'})
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},serviceWorkers:'block'})
  const requests=[],errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(5000)
  await page.route('**/*',route=>{
   const request=route.request(),path=new URL(request.url()).pathname
   if(path==='/')return route.fulfill({body:bundle,contentType:'text/html; charset=utf-8'})
   if(path==='/api/wallet'&&request.method()==='GET'){
    return route.fulfill({json:{ai:'Test provider',rev:1,wallet:{coupons:[],brands:[],tags:[]}}})
   }
   if(path==='/api/analyse'){
    const body=request.postDataJSON()
    requests.push(body)
    if(body.message===voucher)return route.fulfill({status:502,json:{}})
    return route.fulfill({json:{rows:[{code:'OFFER5',brand:'Example Company',value:'500',channel:'online',note:'Minimum spend ₹3000.'}]}})
   }
   return route.abort()
  })
  await page.goto('http://couponly.test/')
  const field=name=>page.locator('#review [name='+name+']').inputValue()
  const close=()=>page.locator('#review [data-action=close]').first().click()
  async function paste(message,ai=true){
   await page.locator('#add:enabled').click()
   await page.locator('#paste textarea').fill(message)
   if(!ai)await page.locator('[name=ai]').uncheck()
   await page.locator('#paste .primary').click()
   await page.waitForSelector('#review')
   assert.equal(await page.locator('.editor').count(),1)
  }
  await paste('Example Co voucher worth ₹500\nCode: DEMO1\nExpires 20 May 2028\nIn-store only')
  await close()
  await paste(voucher,false)
  assert.equal(await field('brand'),'Example Co')
  assert.equal(await field('value'),'5000')
  assert.equal(await field('channel'),'both')
  await close()
  assert.deepEqual(requests,[])
  await paste(partial)
  assert.equal(await field('brand'),'Example Company')
  assert.equal(await field('value'),'500')
  assert.equal(await field('url'),'https://www.example.org')
  assert.match(await page.innerText('#review'),/AI checked all fields/)
  await close()
  await paste(voucher)
  assert.match(await page.innerText('#review'),/AI unavailable/)
  assert.equal(await field('code'),'DEMO7')
  assert.equal(await field('value'),'5000')
  assert.equal(await field('expiry'),'')
  assert.match(await field('note'),/one year.*single transaction/)
  assert.deepEqual(requests,[{message:partial},{message:voucher}])
  assert.deepEqual(errors,[])
  console.log('Complete, opted-out, AI-corrected and unavailable-provider reviews passed')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
