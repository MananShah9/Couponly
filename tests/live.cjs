// Read-only checks. A browser is never given deployment credentials.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const url=process.env.WALLET_URL||'http://127.0.0.1:18737'
;(async()=>{
 const browser=await chromium.launch({channel:'chrome'})
 const errors=[]
 try{
  for (const [platform,ua,width] of [
    ['iPhone','Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1',390],
    ['Android','Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/138.0.0.0 Mobile Safari/537.36',360]
  ]){
    const p=await browser.newPage({viewport:{width,height:844},isMobile:true,hasTouch:true,userAgent:ua})
    p.setDefaultTimeout(8000)
    p.on('pageerror',e=>errors.push(e.message))
    const health=await (await p.request.get(url+'/health')).json()
    assert.equal(health.ok,true)
    console.log('Release',health.version)
    for(const [path,status] of [['/api/wallet',200],['/.env',404],['/data/access-key',404],['/server.py',404]]){
      assert.equal((await p.request.get(url+path)).status(),status)
    }
    assert.equal((await p.request.get(url+'/api/wallet',{headers:{Origin:'https://example.org'}})).status(),403)
    const manifest=await (await p.request.get(url+'/manifest.webmanifest')).json()
    assert.equal(manifest.display,'standalone')
    for(const icon of manifest.icons){
      const res=await p.request.get(url+icon.src)
      assert.equal(res.status(),200)
      assert.equal(res.headers()['content-type'],'image/png')
      assert.equal((await res.body()).readUInt32BE(16),parseInt(icon.sizes))
    }
    await p.goto(url)
    await p.waitForSelector('#add:enabled')
    await p.waitForSelector('nav [data-action=install]')
    assert.equal(await p.locator('#login').count(),0)
    assert.equal(await p.evaluate(()=>document.body.scrollWidth),width)
    const about=p.locator('nav [data-id=about]')
    await about.click()
    assert.equal(await about.getAttribute('aria-current'),'page')
    assert.match(await p.innerText('.about'),/Made by Manan Shah/)
    assert.equal(await p.isVisible('#add'),false)
    if(health.version!=='local')assert.equal(await p.innerText('.about code'),health.version)
    if(health.committedAt)assert.equal(await p.getAttribute('.about time','datetime'),health.committedAt)
    assert.equal(await p.evaluate(()=>document.body.scrollWidth),width)
    await p.locator('nav [data-id=wallet]').click()
    await p.waitForSelector('#add:enabled')
    // Force the platform-specific manual instructions for this check.
    await p.evaluate(()=>{installPrompt=null})
    await p.locator('nav [data-action=install]').click()
    await p.waitForSelector('.install-guide')
    assert.match(await p.innerText('dialog'),platform==='iPhone'?/Open as Web App/:/Create shortcut/)
    if(process.env.PHONE_SCREENSHOTS){
      fs.mkdirSync('data/test',{recursive:true})
      await p.screenshot({path:'data/test/'+platform+'.png'})
    }
    await p.getByText('Got it').click()
    await p.evaluate(()=>{
      const prompt=new Event('beforeinstallprompt',{cancelable:true})
      prompt.prompt=async()=>{window.installRequested=true}
      prompt.userChoice=Promise.resolve({outcome:'accepted'})
      window.dispatchEvent(prompt)
    })
    await p.locator('nav [data-action=install]').click()
    assert.equal(await p.evaluate(()=>window.installRequested),true)
    await p.evaluate(()=>window.dispatchEvent(new Event('appinstalled')))
    assert.equal(await p.locator('[data-action=install]').count(),0)
    await p.reload()
    await p.waitForSelector('#add:enabled')
    await p.locator('#add').click()
    await p.locator('textarea[name=message]').fill('Brand: Orchard\nGift code: ABC1234\nIn-store only. Value ₹500. Expires 1 January 2027.')
    await p.locator('dialog .primary').click()
    await p.waitForSelector('#review')
    assert.equal(await p.inputValue('[name=code]'),'ABC1234')
    await p.locator('dialog [data-action=close]').first().click()
    const before=await p.locator('.coupon').count()
    await p.context().setOffline(true)
    await p.locator('.search input').fill('example-never-found-4143')
    await p.waitForSelector('.empty')
    await p.locator('.search input').fill('')
    assert.equal(await p.locator('.coupon').count(),before)
    await about.click()
    if(health.version!=='local')assert.equal(await p.innerText('.about code'),health.version)
    assert.deepEqual(errors,[])
    console.log(platform,'direct access, About, app icons, install help, simulated prompt, offline search passed')
    await p.close()
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e.message);process.exit(1)})
