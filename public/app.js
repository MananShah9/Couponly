'use strict'
const $=s=>document.querySelector(s)
const all=s=>Array.from(document.querySelectorAll(s))
const main=$('main'), modal=$('dialog')
const html=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const icon=(name,size=20)=>`<svg class="ico" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round">${paths[name]||paths.Ticket}</svg>`
paths.Dress='<path d="M8 2l-1 5 2.5 2.5L4 20q8 4 16 0l-5.5-10.5L17 7l-1-5M7 6q5-2 10 0M9.5 10h5"/>'
// Paint the solid shapes underneath the original line art.
for(const name of ['ShoppingBag','CakeSlice','BedDouble','Gift','ShoppingCart','Coffee']){
  paths[name]=paths[name]+'<g fill="none">'+paths[name]+'</g>'
}
const uid=()=>Array.from(crypto.getRandomValues(new Uint8Array(10)),v=>v.toString(16).padStart(2,'0')).join('')
const clone=o=>JSON.parse(JSON.stringify(o))
const store={get(k){try{return localStorage.getItem('couponly:'+k)}catch{}},set(k,v){try{localStorage.setItem('couponly:'+k,v);return true}catch{return false}},del(k){try{localStorage.removeItem('couponly:'+k)}catch{}}}
const pages={wallet:['Wallet','My wallet'],brands:['Store','Brands'],tags:['Tags','Tags'],about:['Info','About']}
const {version,committedAt}=document.documentElement.dataset
const channels={online:'Online',store:'In-store',both:'Both'}
const colors=['pink','purple','mint','peach','blue','yellow']
const symbols=['ShoppingBag','Shirt','Dress','Gem','HeartPulse','Scissors','CakeSlice','BedDouble','Flower2','Gift','Utensils','Plane','Dumbbell','Laptop','Coffee','Footprints','Pill','BookOpen','Baby','Car','Palette','ShoppingCart','TicketPercent','Heart']
const types=['Active','Expiring soon','Used','Expired']
const blankFilters=()=>({brand:'',tag:'',channel:'',days:'',q:''})
const money=n=>'₹'+Number(n).toLocaleString('en-IN',{maximumFractionDigits:2})
const amount=v=>!v?'Value unknown':v.endsWith('%')?v+' off':money(v)
const value=c=>Number(c.value)||0
const dateText=d=>new Date(d+'T12:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})
const today=()=>{const d=new Date();return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())}
const days=c=>c.expiry?Math.round((Date.parse(c.expiry)-today())/86400000):Infinity
const status=c=>c.used?'Used':days(c)<0?'Expired':'Active'
const soon=c=>status(c)==='Active'&&days(c)<=30
const matches=(c,t)=>t==='Expiring soon'?soon(c):status(c)===t
const brand=c=>db.brands.find(b=>b.id===c.brand)
const tags=c=>[...new Set([...(brand(c)?.tags||[]),...c.tags])].map(id=>db.tags.find(t=>t.id===id)).filter(Boolean)
const order=(a,b)=>a.name.localeCompare(b.name)
const urlOf=s=>{if(!s)return '';try{const u=new URL(/^https?:\/\//i.test(s)?s:'https://'+s);return /^(https?|http):$/.test(u.protocol)&&u.hostname.includes('.')&&!u.username&&!u.password?u.href:''}catch{return ''}}
const go=(action,id='')=>`data-action="${action}" data-id="${html(id)}"`
const btn=(action,id,symbol,label,cls='sq')=>`<button type="button" class="${cls}" ${go(action,id)} title="${html(label)}" aria-label="${html(label)}">${icon(symbol)}</button>`
const opt=(v,k,current)=>`<option value="${html(v)}" ${v===current?'selected':''}>${html(k)}</option>`
const options=(obj,v)=>Object.entries(obj).map(([k,label])=>opt(k,label,v)).join('')
const library=(kind,id)=>db[kind].slice().sort(order).map(b=>opt(b.id,b.name,id)).join('')
let page='wallet',tab='Active',layout=store.get('layout')||'grid',sort=store.get('sort')||'default',filters=blankFilters()
let db, rev, serverVersion, model='',online=false,loading=false,saving=false,updated='',cacheOK=true
const snapshot=window.offlineWallet
const worker=window.isSecureContext?navigator.serviceWorker:null
// Remove obsolete sign-in data from devices upgrading from the previous release.
store.del('key')
if(location.hash.startsWith('#access='))history.replaceState(null,'',location.pathname)
const notification=$('#toast')
let timer
function toast(text,undo){
  clearTimeout(timer)
  const el=notification
  ;(modal.open?modal:document.body).append(el)
  el.replaceChildren(document.createTextNode(text))
  if(undo){
    const b=document.createElement('button');b.textContent='Undo';b.onclick=()=>{el.className='';undo()};el.append(b)
  }
  el.className='visible'
  timer=setTimeout(()=>el.className='',undo?6500:3400)
}
function cache(){
  updated=new Date().toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'})
  cacheOK=store.set('wallet',JSON.stringify({wallet:db,rev,updated,ai:model}))
  updateOfflineStatus()
}
function updateOfflineStatus(){
  const message=$('#offline-status')
  if(!message)return
  if(!worker)message.textContent='Use the HTTPS address to reopen Couponly offline. You can also download a read-only copy.'
  else if(!cacheOK)message.textContent='Device storage is full or blocked. Download an offline copy.'
  else if(worker.controller&&store.get('wallet'))message.textContent='Ready to open offline. You can browse your last synced coupons without Wi-Fi.'
  else message.textContent='Keep Couponly open while connected until it is ready to open offline.'
}
async function api(path,body){
  const ctrl=new AbortController()
  const timer=setTimeout(()=>ctrl.abort(),path==='analyse'?34000:6500)
  try{
    const r=await fetch('/api/'+path,{method:body?(path==='analyse'?'POST':'PUT'):'GET',cache:'no-store',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,signal:ctrl.signal})
    if(!r.ok)throw Object.assign(Error(),{status:r.status})
    return await r.json()
  }finally{clearTimeout(timer)}
}
function syncIcon(){
  $('#sync').innerHTML=icon(online?'CloudCheck':'CloudOff',23)
  $('#sync').classList.toggle('offline',!online)
  $('#sync').title=online?'Synced · Offline access':'Offline · View saved copy'
}
async function refresh(force=false){
  if(snapshot||saving||loading||(!force&&modal.open))return
  loading=true
  const previous=rev
  try{
    const result=await api('wallet')
    if(saving||previous!==rev||(!force&&modal.open))return
    const changed=!db||rev!==result.rev||!online||serverVersion!==result.version
    db=result.wallet;rev=result.rev;model=result.ai;serverVersion=result.version
    online=true;cache()
    if(changed||force)render()
    if(force)toast('Wallet synced')
  }catch(e){
    online=false
    if(!db)main.innerHTML=empty('CloudOff','Can’t reach your wallet','Connect to your home network and try again.','retry','Try again')
    else render()
  }finally{loading=false;syncIcon()}
}
async function save(mutate,message,undo){
  if(saving||!db)return
  if(!online){
    try{await api('wallet');online=true;syncIcon()}catch{return toast('Reconnect to save changes.')}
  }
  const next=clone(db)
  mutate(next)
  saving=true
  modal.setAttribute('aria-busy','true')
  try{
    const result=await api('wallet',{rev,wallet:next})
    db=next;rev=result.rev;cache()
    modal.close();render();toast(message,undo)
    return true
  }catch(e){
    if(e.status===409){
      modal.close();saving=false;await refresh(true)
      toast('Wallet changed on another device. Check it and retry.')
    }else{
      if(!e.status){online=false;syncIcon()}
      toast(e.status===413?'Wallet is too large to save.':'Couldn’t save. Reconnect and try again.')
    }
  }finally{saving=false;modal.removeAttribute('aria-busy')}
}
function empty(symbol,title,description,action,label){
  return `<div class="empty">${icon(symbol,38)}<h2>${title}</h2><p>${description}</p>${action?`<button class="secondary" ${go(action)}>${label}</button>`:''}</div>`
}
function medallion(b){
  return `<span class="medallion ${html(b.color)}">${icon(b.icon,28)}</span>`
}
function hero(){
  const active=db.coupons.filter(c=>status(c)==='Active'),count=active.filter(soon).length
  return `<section class="hero">
    <div class="summary"><h1>My wallet</h1>
    <div class="stats"><button ${go('stat','Active')}>${icon('Ticket',21)}<span><b>${active.length}</b> active coupon${active.length===1?'':'s'}</span></button>
    <i></i><button ${go('stat','Expiring soon')} title="Next 30 days">${icon('Clock3',19)}<span><b>${count}</b> expiring soon</span></button></div></div>
    ${$('#art').innerHTML}</section>`
}
function about(){
  const commit=version==='local'?'':version
  const date=new Date(committedAt)
  const stamp=Number.isFinite(date.getTime())?date.toLocaleString('en-IN',{
    day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit',timeZoneName:'short'
  }):''
  const update=online&&serverVersion&&serverVersion!==version
  return `<section class="about" aria-label="About Couponly">
    <div class="hero"><div class="summary"><h1>Couponly</h1>
      <p>Made by <strong>Manan Shah</strong></p></div>${$('#art').innerHTML}</div>
    <dl>
      <div><dt>Commit SHA ${commit?`<button class="link" ${go('copySHA')} aria-label="Copy commit SHA">${icon('Copy',16)}Copy</button>`:''}</dt>
        <dd>${commit?`<code>${html(commit)}</code>`:'Unavailable for this local build'}</dd></div>
      <div><dt>Commit time</dt>
        <dd>${stamp?`<time datetime="${html(committedAt)}">${html(stamp)}</time>`:'Unavailable'}</dd></div>
    </dl>
    ${update?`<div class="release-update">The server has a different version.<button class="link" ${go('reload')}>${icon('RefreshCw',17)} Reload Couponly</button></div>`:''}
  </section>`
}
function render(){
  if(!db)return
  const wallet=page==='wallet',name=page==='brands'?'brand':page==='tags'?'tag':'coupon'
  document.title='Couponly · '+pages[page][1]
  $('.tools').hidden=false
  $('nav').innerHTML=Object.entries(pages).map(([id,[img,label]])=>`<button ${go('page',id)} aria-current="${page===id?'page':'false'}">${icon(img)}${label}</button>`).join('')
  $('nav').insertAdjacentHTML('beforeend',installButton('mobile-install'))
  $('#add').hidden=page==='about'
  $('#add').innerHTML=icon('Plus',22)+'Add '+name
  $('#add').disabled=!online
  syncIcon()
  const notice=!online?`<button class="notice" ${go('sync')}>${icon('CloudOff')} Offline copy · ${html(updated)} ${snapshot?'':' · Reconnect'}</button>`:''
  if(page==='about'){
    main.innerHTML=notice+about()
    return
  }
  const pending=db.coupons.filter(c=>c.pending).length
  main.innerHTML=notice+
    (wallet?hero():`<h1>${pages[page][1]} <span class="count">${db[page].length}</span></h1>`)+
    (wallet?`<div class="tabline"><div class="tabs">${types.map(t=>`<button ${go('tab',t)} class="${tab===t?'chosen':''}" ${t==='Expiring soon'?'title="Next 30 days"':''}>${t}<span class="count">${db.coupons.filter(c=>matches(c,t)).length}</span></button>`).join('')}</div>
    ${pending?`<button class="review" ${go('review')}>${icon('ListChecks')} Review import (${pending})</button>`:''}</div>`:'')+
    `<div class="toolbar">
      <div class="search">${icon('Search',22)}<input type="search" aria-label="Search ${page}" placeholder="${wallet?'Search coupons, brands or tags':'Search '+page}" value="${html(filters.q)}"></div>
      ${wallet?`<label class="select">${icon('Store')}<select id="brand" aria-label="Brand">${opt('','All brands',filters.brand)}${library('brands',filters.brand)}</select>${icon('ChevronDown',17)}</label>
      <label class="select">${icon('Tag')}<select id="tag" aria-label="Tag">${opt('','All tags',filters.tag)}${library('tags',filters.tag)}</select>${icon('ChevronDown',17)}</label>
      <button class="secondary ${filters.channel||filters.days?'on':''}" ${go('filter')}>${icon('SlidersHorizontal')} Filters</button>
      <button class="secondary sort ${sort!=='default'?'on':''}" ${go('sort')} aria-label="Sort coupons">${icon('ArrowDownUp')}<span>Sort</span></button>
      <div class="switch">${btn('view','grid','LayoutGrid','Card view',layout==='grid'?'sq selected':'sq')}${btn('view','list','List','List view',layout==='list'?'sq selected':'sq')}</div>`:''}
    </div><div id="results"></div>`
  results()
}
function results(){
  const target=$('#results'), query=filters.q.trim().toLowerCase()
  const f=filters
  const chips=[['brand',db.brands.find(b=>b.id===f.brand)?.name],['tag',db.tags.find(t=>t.id===f.tag)?.name],['channel',channels[f.channel]],['days',f.days==='none'?'No expiry date':f.days?'Next '+f.days+' days':'']].filter(p=>p[1])
  target.innerHTML=chips.length?`<div class="chips">${chips.map(([k,v])=>`<button ${go('removeFilter',k)}>${html(v)} ${icon('X',16)}</button>`).join('')}<button class="link" ${go('reset')}>Clear all</button></div>`:''
  if(page!=='wallet'){
    const items=db[page].filter(x=>x.name.toLowerCase().includes(query)).sort(order)
    target.innerHTML+=items.length?`<div class="grid library">${items.map(libraryCard).join('')}</div>`:empty(page==='tags'?'Tags':'Store','No '+page+' found',query?'Try a different search.':'Add your first '+page.slice(0,-1)+'.',query?'reset':'add',query?'Clear search':'Add '+page.slice(0,-1))
    return
  }
  let rows=db.coupons.filter(c=>matches(c,tab)&&(!f.brand||c.brand===f.brand)&&(!f.tag||tags(c).some(t=>t.id===f.tag))&&(!f.channel||c.channel===f.channel||c.channel==='both'&&f.channel!=='both')&&(!f.days||(f.days==='none'?!c.expiry:days(c)>=0&&days(c)<=+f.days))&&[brand(c).name,c.code,c.note,c.value,...tags(c).map(t=>t.name)].join(' ').toLowerCase().includes(query))
  if(sort==='expiry'||sort==='default'&&tab==='Expiring soon')rows.sort((a,b)=>days(a)-days(b))
  else if(sort==='amount')rows.sort((a,b)=>value(b)-value(a))
  else if(sort==='recent')rows.sort((a,b)=>b.created-a.created)
  else if(sort==='brand')rows.sort((a,b)=>order(brand(a),brand(b)))
  else {
    // Show one code per brand before repeating a brand.
    const counts=new Map(),rank=new Map()
    for(const c of rows){let n=counts.get(c.brand)||0;counts.set(c.brand,n+1);rank.set(c,n)}
    rows.sort((a,b)=>rank.get(a)-rank.get(b))
  }
  if(!rows.length){
    const filtered=chips.length||query
    target.innerHTML+=filtered?empty('Search','No matching coupons','Try another search or clear your filters.','reset','Clear filters'):
      tab==='Expiring soon'?empty('CalendarClock','Nothing expiring in the next 30 days','You can check a wider date range using Filters.','stat','See active coupons'):
      tab==='Active'?empty('TicketPercent','Your wallet is ready','Paste a message or add your first coupon by hand.','add','Add coupon'):
      empty('Tickets','No '+tab.toLowerCase()+' coupons','Your '+tab.toLowerCase()+' coupons will appear here.','stat','See active coupons')
    return
  }
  target.innerHTML+=`<div class="${layout} coupons">${rows.map(card).join('')}</div>`
}
function libraryCard(item){
  const isTag=page==='tags'
  const list=db.coupons.filter(c=>status(c)==='Active'&&(isTag?tags(c).some(t=>t.id===item.id):c.brand===item.id))
  const sub=isTag?db.brands.filter(b=>b.tags.includes(item.id)).length+' brands':tags(item).map(t=>t.name).join(', ')||'No tags'
  return `<article class="libcard ${html(item.color)}"><div class="cardtop">${medallion(item)}<div class="identity"><h2>${html(item.name)}</h2><small>${html(sub)}</small></div>${btn('manage',item.id,'Pencil','Edit '+item.name)}</div>
   <button class="libfoot" ${go('browse',item.id)}>${list.length} active · ${money(list.reduce((s,c)=>s+value(c),0))} ${icon('ArrowRight')}</button></article>`
}
function expiryLabel(c){
  const d=days(c)
  const text=c.used?'Used'+(c.usedOn?' '+dateText(c.usedOn):''):!c.expiry?'No expiry date':d===0?'Expires today':d===1?'Expires tomorrow':(d<0?'Expired ':'Expires ')+dateText(c.expiry)
  return `<span class="expiry ${!c.used&&d<=30?'urgent':''}">${icon(c.used?'CheckCheck':d<=30?'Clock3':'CalendarDays',17)}${text}</span>`
}
function channel(c){
  const url=urlOf(c.url||brand(c).url)
  const text=channels[c.channel]||'Unspecified'
  const content=icon(c.channel==='store'?'Store':c.channel==='both'?'MonitorSmartphone':c.channel==='online'?'Globe':'CircleHelp',16)+text
  return url?`<a class="badge" href="${html(url)}" target="_blank" rel="noopener noreferrer" title="Visit ${html(new URL(url).hostname)}">${content}${icon('ArrowUpRight',15)}</a>`:`<span class="badge">${content}</span>`
}
function copyButton(c){
  return c.code?`<button class="code" ${go('copy',c.id)} aria-label="Copy ${html(c.code)}" title="Copy code"><span>${html(c.code)}</span>${icon('Copy',18)}</button>`:`<span class="nocode">${icon(c.phone?'Smartphone':'Ticket',18)}${c.phone?'Mobile linked':'No code'}</span>`
}
function usedButton(c){
  return `<button class="use" ${go('use',c.id)} ${online?'':'disabled'}>${icon(c.used?'RotateCcw':'CircleCheck',19)}${c.used?'Restore':'Mark used'}</button>`
}
function card(c){
  const b=brand(c), label=tags(c).map(t=>t.name).join(' · ')
  return `<article class="coupon ${html(b.color)}" data-card="${html(c.id)}">
   <div class="cardtop">${medallion(b)}<div class="identity"><h2><button ${go('detail',c.id)}>${html(b.name)}</button></h2><small>${html(label||'Untagged')}</small></div>${btn('detail',c.id,'Ellipsis','Details for '+b.name,'sq more')}</div>
   <div class="middle"><div class="worth ${c.value?'':'unknown'}">${html(amount(c.value))}</div>${channel(c)}${expiryLabel(c)}</div>
   <div class="tear"></div>
   <div class="cardfoot">${copyButton(c)}${usedButton(c)}</div>
  </article>`
}
function dialog(title,content,foot='',id='',wide=false){
  if(modal.contains(notification)){notification.remove();notification.className=''}
  modal.className=wide?'wide':''
  modal.innerHTML=`<form id="${id||'popup'}"><div class="dialoghead"><h2 id="title">${html(title)}</h2>${btn('close','','X','Close')}</div>
  <div class="dialogbody">${content}</div>${foot?`<div class="dialogfoot">${foot}</div>`:''}</form>`
  if(!modal.open)modal.showModal()
  $('.dialogbody').scrollTop=0
}
function submit(label,extra=''){
  return `${extra}<button type="button" class="secondary" ${go('close')}>Cancel</button><button class="primary">${label}</button>`
}
function detail(c){
  const b=brand(c),url=urlOf(c.url||b.url)
  dialog(b.name,`<div class="detail ${html(b.color)}">
    <div class="cardtop">${medallion(b)}<div><div class="worth">${html(amount(c.value))}</div>${expiryLabel(c)}</div>${channel(c)}</div>
    <div class="cardfoot">${copyButton(c)}${usedButton(c)}</div></div>
    ${c.pending?'<p class="warning">Import preview · Check the details before saving. '+html(c.warnings.join(' '))+'</p>':''}
    <div class="chips">${tags(c).map(t=>`<button type="button" ${go('tag',t.id)}>${icon('Tag',15)} ${html(t.name)}</button>`).join('')}</div>
    ${url?`<p><a target="_blank" rel="noopener noreferrer" href="${html(url)}">${icon('ExternalLink',18)} ${html(new URL(url).hostname)}</a></p>`:''}
    ${c.note?`<h3>Notes</h3><div class="note">${html(c.note)}</div>`:''}
    <button type="button" class="link" ${go('brand',b.id)}>View all from ${html(b.name)} ${icon('ArrowRight',17)}</button>`,
    online?`${btn('delete',c.id,'Trash2','Delete coupon','sq danger')}<button type="button" class="primary" ${go('edit',c.id)}>${icon('Pencil',17)} ${c.pending?'Review coupon':'Edit coupon'}</button>`:'')
}
function showFilter(){
  dialog('Filter coupons',`<div class="fields">
    <label>Brand<select name="brand">${opt('','All brands',filters.brand)}${library('brands',filters.brand)}</select></label>
    <label>Tag<select name="tag">${opt('','All tags',filters.tag)}${library('tags',filters.tag)}</select></label>
    <label>Where to use<select name="channel">${options({'':'All channels',online:'Online, including both',store:'In-store, including both',both:'Both only'},filters.channel)}</select></label>
    <label>Expiry<select name="days">${options({'':'Any date','7':'Next 7 days','30':'Next 30 days','90':'Next 90 days','180':'Next 6 months',none:'No expiry date'},filters.days)}</select></label>
    </div>`,`<button type="button" class="link push" ${go('reset')}>Clear filters</button><button class="primary">Apply filters</button>`,'filter')
}
function sortDialog(){
  dialog('Sort coupons',Object.entries({default:'Default order',expiry:'Expiry date · soonest first',recent:'Recently added',amount:'Value · highest first',brand:'Brand · A to Z'}).map(([k,label])=>`<button type="button" class="row" ${go('sortBy',k)}>${label}${sort===k?icon('Check'):''}</button>`).join(''))
}
function input(name,label,val='',extra='',cls=''){
  return `<label class="${cls}">${label}<input name="${name}" value="${html(val)}" ${extra}></label>`
}
function tagPick(current=[],inherited=[]){
  return `<fieldset class="span"><legend>Tags</legend><div class="picks">${db.tags.map(t=>`<label class="${html(t.color)}"><input type="checkbox" name="tags" value="${html(t.id)}" ${current.includes(t.id)||inherited.includes(t.id)?'checked':''} ${inherited.includes(t.id)?'disabled':''}><span>${icon(t.icon,16)} ${html(t.name)}${inherited.includes(t.id)?' · Brand':''}</span></label>`).join('')}</div>
  <input name="newTags" placeholder="New tags, separated by commas" aria-label="New tags" maxlength="160"></fieldset>`
}
let manageId
function manage(id){
  if(!online)return syncDialog()
  manageId=id
  const isB=page==='brands',item=db[page].find(x=>x.id===id)||{tags:[],color:colors[db[page].length%6],icon:'ShoppingBag'}
  const name=isB?'brand':'tag'
  dialog((id?'Edit ':'Add ')+name,`<div class="fields">
    ${input('name',isB?'Brand name':'Tag name',item.name,'required maxlength="75" autocomplete="off"','span')}
    ${isB?input('url','Website',item.url,'inputmode="url" placeholder="https://…"','span'):''}
    <fieldset class="span"><legend>Colour</legend><div class="picks colors">${colors.map(color=>`<label class="${color}"><input type="radio" name="color" value="${color}" aria-label="${color}" ${item.color===color?'checked':''}><span></span></label>`).join('')}</div></fieldset>
    <fieldset class="span"><legend>Icon</legend><div class="picks symbols">${symbols.map(s=>`<label><input type="radio" name="symbol" value="${s}" aria-label="${s}" ${item.icon===s?'checked':''}><span>${icon(s,22)}</span></label>`).join('')}</div></fieldset>
    ${isB?tagPick(item.tags):''}</div>`,online?submit('Save '+name,id?btn('deleteItem',id,'Trash2','Delete '+name,'sq danger'):''):'','manage')
}
function newTag(name,n){
  return {id:uid(),name,icon:'Tag',color:colors[n%colors.length]}
}
function applyTags(form,next){
  const ids=form.getAll('tags')
  for(let name of (form.get('newTags')||'').split(',').map(x=>x.trim()).filter(Boolean)){
    let t=byName(next.tags,name)
    if(!t){t=newTag(name,next.tags.length);next.tags.push(t)}
    ids.push(t.id)
  }
  return [...new Set(ids)]
}
const byName=(arr,s)=>arr.find(o=>o.name.toLowerCase()===s.toLowerCase())
function saveItem(form){
  const name=form.get('name').trim(), url=(form.get('url')||'').trim()
  if(!name)return toast('Enter a name.')
  if(url&&!urlOf(url))return toast('Enter a valid website address.')
  if(db[page].some(o=>o.id!==manageId&&o.name.toLowerCase()===name.toLowerCase()))return toast('That name already exists.')
  save(next=>{
    const obj={id:manageId||uid(),name,color:form.get('color'),icon:form.get('symbol')}
    if(page==='brands')Object.assign(obj,{url:urlOf(url),tags:applyTags(form,next)})
    if(manageId)Object.assign(next[page].find(x=>x.id===manageId),obj)
    else next[page].push(obj)
  },page==='brands'?'Brand saved':'Tag saved')
}
function confirmDelete(kind,id){
  if(kind==='brands'&&db.coupons.some(c=>c.brand===id))return toast('Move or remove this brand’s coupons first.')
  const obj=db[kind].find(x=>x.id===id)
  const what=kind==='coupons'?brand(obj).name+' coupon':obj.name
  dialog('Delete '+kind.slice(0,-1)+'?',`Remove ${html(what)}${kind==='tags'?' from all coupons and brands':''}?`,
    `<button type="button" class="secondary" ${go('close')}>Cancel</button><button type="button" class="primary red" ${go('confirmDelete',id)} data-kind="${kind}">Delete</button>`)
}
function remove(kind,id){
  save(next=>{
    next[kind]=next[kind].filter(o=>o.id!==id)
    if(kind==='tags')for(const item of [...next.brands,...next.coupons])item.tags=item.tags.filter(t=>t!==id)
  },'Deleted')
}
function pasteDialog(){
  dialog('Add coupons',`<label>Paste a message<textarea name="message" placeholder="Paste a coupon message or a WhatsApp chat export here…" rows="7" maxlength="30000" required autofocus></textarea></label>
    <div class="inline"><button type="button" class="link" ${go('file')}>${icon('FileText',18)} Import .txt</button>
    <input hidden type="file" id="file" accept=".txt,text/plain">
    <button type="button" class="link" ${go('manual')}>${icon('Pencil',17)} Enter manually</button></div>
    ${model?`<label class="check"><input type="checkbox" name="ai" checked> Use ${html(model)} for missing or uncertain details</label>`:''}
    <p class="helper">${model?'We check on this device first. If needed, AI receives the full message and rechecks every field.':'Messages are analysed on this device.'} You’ll review each coupon before saving.</p>`,
    submit('Find coupons '+icon('ArrowRight',18)),'paste')
}
async function analyse(form,el){
  const text=form.get('message').trim()
  if(!text)return toast('Paste a message first.')
  const scan=Parse.scan(text,db.brands.map(b=>b.name))
  let rows=scan.rows,info=''
  if(form.has('ai')&&scan.needsAI){
    const b=el.querySelector('.primary')
    b.disabled=true;b.textContent='Checking with AI…'
    try{
      const result=await api('analyse',{message:text})
      const checked=scan.withAI(result.rows)
      if(checked){
        rows=checked
        info='AI checked all fields. Verify the details before saving.'
      }else info='AI found no matching coupons. Showing local results.'
    }catch{info='AI unavailable. Showing local results.'}
    if(!modal.open||!el.isConnected)return
  }
  const count=rows.length
  rows=rows.filter(r=>!duplicate(r,db))
  if(!rows.length&&count)return pasteDialogWithError('These codes are already in your wallet.')
  if(rows.length<count)info+=' Already saved codes were skipped.'
  review(rows.length?rows:[{}],info)
}
function pasteDialogWithError(msg){pasteDialog();toast(msg)}
function duplicate(r,next){
  return r.code&&next.coupons.some(c=>c.id!==r.id&&c.code.toLowerCase()===r.code.toLowerCase()&&next.brands.find(b=>b.id===c.brand)?.name.toLowerCase()===r.brand.toLowerCase())
}
const draft=c=>({...c,brand:brand(c).name,url:c.url||brand(c).url})
let edits=[],isImport=false
function editor(r,i){
  const b=byName(db.brands,r.brand||'')
  const warnings=r.warnings||[]
  return `<div class="editor" data-index="${i}">
    ${warnings.length?`<div class="warning">${icon('CircleAlert',18)}<span>${html(warnings.join(' '))}</span></div>`:''}
    <div class="fields">
    ${input('brand','Brand',r.brand,'required list="brands" maxlength="75" placeholder="Select or type a brand" autocomplete="off"')}
    ${input('value','Value (₹ or %)',r.value,'placeholder="500 or 15%" maxlength="15"')}
    ${input('code','Coupon code',r.code,'placeholder="Optional" autocomplete="off" spellcheck="false" maxlength="140"','span')}
    ${input('expiry','Expiry date',r.expiry,'type="date"')}
    <label>Where to use<select name="channel">${options({'':'Unspecified',...channels},r.channel)}</select></label>
    ${input('url','Website',r.url,'inputmode="url" placeholder="https://…"','span')}
    ${tagPick(r.tags,b?.tags)}
    <label class="span">Notes<textarea name="note" rows="2" maxlength="2000" placeholder="Minimum spend, conditions or redemption steps">${html(r.note)}</textarea></label>
    <label class="check"><input name="phone" type="checkbox" ${r.phone?'checked':''}> Mobile linked</label>
    <label class="check"><input name="used" type="checkbox" ${r.used?'checked':''}> Already used</label>
    </div></div>`
}
function review(rows,info='',fromImport=false){
  edits=rows;isImport=fromImport
  const multi=rows.length>1
  dialog(fromImport?'Review import':rows[0]?.id?'Edit coupon':multi?'Review coupons':'Review coupon',`
  <datalist id="brands">${db.brands.map(b=>opt(b.name,b.name)).join('')}</datalist>
  ${info?`<p class="helper">${html(info)}</p>`:''}
  ${multi?`<p class="helper">Expand each row to check its details. ${fromImport?'Unchecked drafts will be discarded when you confirm.':'Only checked coupons will be saved.'}</p>`:''}
  <div id="editors">${rows.map((r,i)=>multi?`<div class="reviewrow">
  <input type="checkbox" aria-label="Include coupon ${i+1}" checked class="include">
  <details><summary><span><b>${html(r.brand||'New coupon')} · ${html(amount(r.value))}</b>
  <small>${html(r.code||'No code')} · ${r.expiry?dateText(r.expiry):'No expiry date'}</small>
  ${r.warnings?.length?`<small class="warntext">${html(r.warnings.join(' '))}</small>`:''}</span>${icon('ChevronDown')}</summary>${editor(r,i)}</details></div>`:editor(r,i)).join('')}</div>
  <button type="button" ${online?'':'disabled'} class="link addrow" ${go('addrow')}>${icon('Plus')} Add another code</button>`,
  online?submit(multi?'Confirm '+rows.length+' coupons':'Save coupon'):'','review',true)
  $('#review').noValidate=true
}
function readEditor(el){
  const data=new FormData()
  for(const x of el.querySelectorAll('input,select,textarea')){
    if(x.disabled||x.type==='checkbox'&&!x.checked)continue
    data.append(x.name,x.value.trim())
  }
  return data
}
function updateCount(){
  const n=all('.editor').filter(el=>!el.closest('.reviewrow')||el.closest('.reviewrow').querySelector('.include').checked).length
  $('#review .primary').textContent=n?'Confirm '+n+' coupon'+(n===1?'':'s'):'Discard drafts'
  $('#review .primary').disabled=!n&&!isImport
}
async function confirmRows(){
  const next=clone(db)
  if(isImport)next.coupons=next.coupons.filter(c=>!c.pending)
  let n=0
  for(const el of all('.editor')){
    if(el.closest('.reviewrow')&&!el.closest('.reviewrow').querySelector('.include').checked)continue
    const data=readEditor(el)
    const r=edits[+el.dataset.index]
    const val=k=>data.get(k)||''
    const name=val('brand'),code=val('code'),url=urlOf(val('url')),v=val('value').replace(/[₹, ]/g,'')
    const fail=(field,text)=>{
      if(el.closest('details'))el.closest('details').open=true
      el.querySelector('[name="'+field+'"]').focus();toast(text)
    }
    if(!name)return fail('brand','Enter a brand name.')
    if(val('url')&&!url)return fail('url','Enter a valid website.')
    if(v&&(!/^\d{1,10}(?:\.\d{1,2})?%?$/.test(v)||v.endsWith('%')&&parseFloat(v)>100))return fail('value','Use an amount like 500 or 15%.')
    if(el.querySelector('[name="expiry"]').validity.badInput)return fail('expiry','Check the date.')
    if(duplicate({brand:name,code,id:r.id},next))return fail('code','This brand already has that code.')
    let b=byName(next.brands,name)
    if(!b){
      const t=byName(next.tags,Parse.suggest(name))
      b={name,id:uid(),url,tags:t?[t.id]:[],color:t?.color||colors[next.brands.length%colors.length],icon:t?.icon||'ShoppingBag'}
      next.brands.push(b)
    }
    const used=data.has('used')
    const obj={id:r.id||uid(),created:r.created||Date.now()+n,brand:b.id,tags:applyTags(data,next),expiry:val('expiry'),value:v,code,url:url===urlOf(b.url)?'':url,channel:val('channel'),used,usedOn:used&&r.used?r.usedOn:'',phone:data.has('phone'),note:val('note'),pending:false}
    const at=next.coupons.findIndex(c=>c.id===obj.id)
    if(at>=0)next.coupons[at]=obj
    else next.coupons.push(obj)
    n++
  }
  if(!n&&isImport){
    dialog('Discard all drafts?','This removes all unconfirmed coupons from the import.',submit('Discard all'),'discard')
    return
  }
  if(!n)return
  if(await save(w=>Object.assign(w,next),n===1?'Coupon saved':n+' coupons saved')){
    if(!edits[0].id){
      const added=next.coupons.slice(-n)
      home('wallet',added.every(c=>status(c)===status(added[0]))?status(added[0]):'Active')
    }
  }
}
const shell=document.documentElement.cloneNode(true)
modal.addEventListener('close',()=>{if(modal.contains(notification)){notification.className='';document.body.append(notification)}})
function download(){
  const copy=shell.cloneNode(true)
  copy.querySelectorAll('link').forEach(e=>e.remove())
  copy.querySelector('#snapshot').textContent='window.offlineWallet='+JSON.stringify({wallet:db,updated}).replace(/</g,'\\u003c')
  const url=URL.createObjectURL(new Blob(['<!doctype html>',copy.outerHTML],{type:'text/html'}))
  const a=document.createElement('a')
  a.download='Couponly-'+new Date(today()).toISOString().slice(0,10)+'.html';a.href=url;a.click()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}
let installPrompt,installed=window.matchMedia('(display-mode: standalone)').matches||navigator.standalone
window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault()
  installPrompt=event
})
window.addEventListener('appinstalled',()=>{
  installed=true
  installPrompt=null
  all('[data-action=install]').forEach(el=>el.remove())
  toast('Couponly installed')
})
function installButton(cls){
  return installed||snapshot?'':`<button type="button" class="${cls}" ${go('install')}>${icon('Download',19)}Install app</button>`
}
async function installApp(){
  if(installPrompt){
    const prompt=installPrompt
    installPrompt=null
    modal.close()
    try{
      await prompt.prompt()
      await prompt.userChoice
      return
    }catch{} // The browser can withdraw eligibility before the tap.
  }
  const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)
  const android=/Android/i.test(navigator.userAgent)
  const appleSteps=`<h3>iPhone & iPad</h3><ol><li>Open Couponly in <b>Safari</b> and tap <b>Share</b>.</li><li>Choose <b>Add to Home Screen</b>.</li><li>Turn on <b>Open as Web App</b> if shown, then tap <b>Add</b>.</li></ol>`
  const chromeSteps=`<h3>Android</h3><ol><li>Open Couponly in <b>Chrome</b> and tap the <b>⋮</b> menu.</li><li>Tap <b>Add to Home screen</b>.</li><li>Choose <b>Install</b> if offered, or <b>Create shortcut</b>.</li></ol>
    `
  dialog('Install Couponly',`<div class="install-guide">
    <div class="syncstate"><img alt="" width="56" height="56" src="/icon-192.png"><div><b>Couponly</b><small>Open your wallet from your Home Screen.</small></div></div>
    ${worker?'<p class="helper">After installing, open Couponly from your Home Screen once while connected. Check the cloud menu for offline readiness.</p>':'<p class="helper">Install from the HTTPS address to reopen Couponly offline.</p>'}
    ${ios?appleSteps:android?chromeSteps:appleSteps+chromeSteps}
    </div>`,`<button type="button" class="primary" ${go('close')}>Got it</button>`)
}
function syncDialog(){
  dialog('Sync & offline access',`<div class="syncstate">${icon(online?'CloudCheck':'CloudOff',33)}<div><b>${snapshot?'Offline file':online?'Wallet synced':'Offline · read only'}</b><small>${html(updated)}</small></div></div>
  ${snapshot?'<p>Open your regular wallet to edit or get the latest data.</p>':`
    <p id="offline-status" role="status"></p>
    <button type="button" class="secondary" ${go('download')}>${icon('Download',19)} Download offline copy</button>
    <p class="helper">This private HTML file includes all codes, works without a connection and won’t update automatically.</p>
    <p class="helper">Message analysis · ${model?'Local, then '+html(model):'Local only'}</p>
    ${installButton('link')}`}`,
    snapshot?'':`<button type="button" class="primary" ${go('retry')}>${icon('RefreshCw',18)} Sync now</button>`)
  updateOfflineStatus()
}
async function copyText(text,el,label){
  let ok=false
  try{await navigator.clipboard.writeText(text);ok=true}catch{
    const t=document.createElement('textarea')
    t.className='copyhelper';t.value=text;t.readOnly=true
    ;(modal.open?modal:document.body).append(t)
    t.select();t.setSelectionRange(0,t.value.length)
    try{ok=document.execCommand('copy')}catch{}
    t.remove()
  }
  if(ok){
    const old=el.innerHTML
    el.innerHTML=icon('Check',18)+'Copied'
    setTimeout(()=>{el.innerHTML=old},1350)
    toast(label+' copied')
  }else{
    dialog('Copy '+label.toLowerCase(),input('copy','Select and copy',text,'readonly autofocus'))
    modal.querySelector('input').select()
  }
}
function use(c){
  const used=!c.used
  if(c.pending){
    const row=draft(c);row.used=used;row.usedOn=used?new Date(today()).toISOString().slice(0,10):''
    return review([row],'Confirm the imported details to mark this coupon as used.')
  }
  const flip=(used,when,undo)=>save(w=>Object.assign(w.coupons.find(o=>o.id===c.id),{used,usedOn:when}),used?'Marked as used':'Coupon restored',undo)
  flip(used,used?new Date(today()).toISOString().slice(0,10):'',()=>flip(c.used,c.usedOn))
}
function home(dest='wallet',selected='Active'){
  modal.close();filters=blankFilters();page=dest;tab=selected||'Active';render();scrollTo(0,0)
}
document.addEventListener('click',e=>{
  const button=e.target.closest('[data-action]')
  if(!button){
    if(!e.target.closest('a,button,input,select,label')&&e.target.closest('[data-card]')){
      const id=e.target.closest('[data-card]').dataset.card
      detail(db.coupons.find(c=>c.id===id))
    }
    return
  }
  e.preventDefault()
  if(saving)return
  const {action,id}=button.dataset
  if(action==='retry'){modal.close();return refresh(true)}
  if(!db)return
  const c=db.coupons.find(c=>c.id===id)
  switch(action){
    case 'home':return home()
    case 'page':return home(id)
    case 'stat':return home('wallet',id)
    case 'tab':tab=id;if(tab!=='Active')filters.days='';render();break
    case 'view':layout=id;store.set('layout',id);render();break
    case 'sort':return sortDialog()
    case 'sortBy':sort=id;store.set('sort',id);modal.close();render();break
    case 'reset':filters=blankFilters();modal.close();render();break
    case 'removeFilter':filters[id]='';render();break
    case 'filter':return showFilter()
    case 'sync':return syncDialog()
    case 'download':return download()
    case 'install':return installApp()
    case 'close':return modal.close()
    case 'detail':return detail(c)
    case 'copy':return copyText(c.code,button,'Code')
    case 'copySHA':return copyText(version,button,'Commit SHA')
    case 'reload':return location.reload()
    case 'use':return use(c)
    case 'add':if(!online)return syncDialog();return page==='wallet'?pasteDialog():manage('')
    case 'manual':return review([{}])
    case 'file':return $('#file').click()
    case 'review':if(!online)return syncDialog();return review(db.coupons.filter(x=>x.pending).map(draft),'Check split values, estimated dates and which codes you’ve used.',true)
    case 'edit':return review([draft(c)])
    case 'delete':return confirmDelete('coupons',id)
    case 'manage':return manage(id)
    case 'deleteItem':return confirmDelete(page,id)
    case 'confirmDelete':return remove(button.dataset.kind,id)
    case 'tag':case 'brand':case 'browse':{
      const field=action==='browse'?page.slice(0,-1):action
      home();filters[field]=id;render();break
    }
    case 'addrow':{
      const last=readEditor(all('.editor').at(-1))
      edits.push({...Object.fromEntries(last),code:'',tags:last.getAll('tags')})
      $('#editors').insertAdjacentHTML('beforeend','<div class="reviewrow"><input class="include" aria-label="Include new coupon" type="checkbox" checked><details open><summary>New coupon</summary>'+editor(edits.at(-1),edits.length-1)+'</details></div>')
      updateCount();all('.editor [name=code]').at(-1).focus();break
    }
  }
})
document.addEventListener('input',e=>{
  if(e.target.matches('input[type=search]')){filters.q=e.target.value;results()}
})
document.addEventListener('change',async e=>{
  const x=e.target
  if(x.id==='brand'||x.id==='tag'){filters[x.id]=x.value;render()}
  if(x.matches('.include'))updateCount()
  if(x.id==='file'&&x.files[0]){
    if(x.files[0].size>30000)return toast('Choose a text file under 30 KB.')
    const text=await x.files[0].text()
    if(x.isConnected)$('#paste textarea').value=text
  }
  if(x.name==='brand'&&x.closest('.editor')){
    const editor=x.closest('.editor'), b=byName(db.brands,x.value.trim())
    const url=editor.querySelector('[name=url]')
    if(!url.value||db.brands.some(b=>b.url===url.value))url.value=b?.url||''
    editor.querySelectorAll('[name=tags]').forEach(t=>{
      if(t.disabled)t.checked=false
      t.disabled=!!b?.tags.includes(t.value)
      if(t.disabled)t.checked=true
      t.nextElementSibling.lastChild.textContent=' '+db.tags.find(tag=>tag.id===t.value).name+(t.disabled?' · Brand':'')
    })
  }
})
document.addEventListener('submit',e=>{
  e.preventDefault()
  const el=e.target, data=new FormData(el)
  switch(el.id){
    case 'filter':Object.assign(filters,Object.fromEntries(data));if(filters.days)tab='Active';modal.close();render();break
    case 'manage':saveItem(data);break
    case 'paste':analyse(data,el);break
    case 'review':confirmRows();break
    case 'discard':save(w=>w.coupons=w.coupons.filter(c=>!c.pending),'Drafts discarded');break
  }
})
modal.addEventListener('click',e=>{if(e.target===modal&&!saving)modal.close()})
if(snapshot){
  db=snapshot.wallet;updated=snapshot.updated;render()
}else{
  const cached=store.get('wallet')
  if(cached){
    try{({wallet:db,rev,updated,ai:model}=JSON.parse(cached));render()}catch{store.del('wallet');db=null}
  }
  refresh()
  if(worker){
    worker.addEventListener('controllerchange',updateOfflineStatus)
    worker.register('/sw.js').catch(()=>{
      const message=$('#offline-status')
      if(message)message.textContent='The offline cache could not be prepared. Reopen Couponly while connected or download an offline copy.'
    })
  }
  window.addEventListener('online',()=>refresh())
  window.addEventListener('offline',()=>{online=false;if(db)render()})
  let current=today()
  setInterval(()=>{if(!document.hidden){if(current!==today()&&db){current=today();render()}refresh()}},45000)
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()})
}
