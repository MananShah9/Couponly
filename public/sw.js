const name='couponly-shell-3'
const files=['/','/logo.svg','/manifest.webmanifest','/icon-192.png','/icon-512.png','/apple-touch-icon.png']
self.addEventListener('install',event=>{
  const requests=files.map(path=>new Request(path,{cache:'reload'}))
  event.waitUntil(caches.open(name).then(cache=>cache.addAll(requests)).then(()=>self.skipWaiting()))
})
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    for(const key of await caches.keys()){
      if(key.startsWith('couponly-shell-')&&key!==name)await caches.delete(key)
    }
    await self.clients.claim()
  })())
})
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url)
  if(url.origin!==location.origin||!files.includes(url.pathname)||event.request.method!=='GET')return
  event.respondWith((async()=>{
    const cache=await caches.open(name)
    const saved=await cache.match(url.pathname)
    if(saved&&!self.navigator.onLine)return saved
    const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),4000)
    try{
      const response=await fetch(event.request,{cache:'no-cache',signal:ctrl.signal})
      if(response.ok){
        await cache.put(url.pathname,response.clone())
        return response
      }
      return saved||response
    }catch{
      return saved||Response.error()
    }finally{clearTimeout(timer)}
  })())
})
