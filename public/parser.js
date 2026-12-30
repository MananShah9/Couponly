// Strict calendar dates. Never silently roll a bad date into a different month.
const Parse = (() => {
  const months = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ')
  const iso = (y,m,d) => [y, String(m).padStart(2,'0'), String(d).padStart(2,'0')].join('-')
  function calendar(y,m,d) {
    const date = new Date(+y,+m-1,+d,12)
    return date.getFullYear()===+y && date.getMonth()===m-1 && date.getDate()===+d ? iso(+y,+m,+d) : ''
  }
  function readDate(part) {
    const s=part.replace(/(\d)(?:st|nd|rd|th)\b/gi,'$1').replaceAll(',','').trim()
    let m, value
    const month=x=>months.indexOf(x.toLowerCase().slice(0,3))+1
    const year=x=>x.length===2?'20'+x:x
    if((m=s.match(/^(\d{4})-(\d\d?)-(\d\d?)\b/))) value=calendar(m[1],m[2],m[3])
    else if((m=s.match(/^(\d\d?)[ .\/-]+([a-zA-Z]+|\d\d?)[ .\/-]+(\d{4}|\d\d)\b/))) value=calendar(year(m[3]),+m[2]||month(m[2]),m[1])
    else if((m=s.match(/^([a-z]+)\s+(\d\d?)\s+(\d{4})\b/i))) value=calendar(m[3],month(m[1]),m[2])
    else if((m=s.match(/^([a-z]+)\s+(\d{4})\b/i)) && month(m[1])) {
      value=iso(m[2],month(m[1]),new Date(+m[2],month(m[1]),0).getDate())
      return {date:value,warning:'Only '+m[0]+' was given. Check the last day.'}
    } else return
    return {date:value,warning:value?'':'Invalid expiry “'+m[0]+'”. Check with the brand.'}
  }
  const counts='zero one two three four five six seven eight nine ten eleven twelve'.split(' ')
  function expiry(text,base) {
    const labels=/\b(?:valid(?:ity)?(?:\s+of\s+(?:the )?(?:gift cards?|vouchers?|coupons?))?|expir(?:y|es?|ation)|redeem by|use by|till|until)\b(?:\s+(?:date|on|till|until|through|by|upto|for|is|to)\b)*\s*[:.–-]?\s*/gi
    let duration
    for(const label of text.matchAll(labels)){
      const part=text.slice(label.index+label[0].length,label.index+label[0].length+55)
      const absolute=readDate(part)
      if(absolute)return absolute
      duration ||= part.match(/^(\d{1,4}|[a-z]+)[ -]*(days?|weeks?|months?|years?)\b/i)
    }
    if(!duration)return
    const [span,number,unit]=duration
    const n=Number(number)||(/^an?$/i.test(number)?1:counts.indexOf(number.toLowerCase()))
    if(n<1)return
    const validity='Valid for '+span+'.'
    if(!base)return {date:'',validity,warning:validity+' Check the start date.'}
    const [y,mo,d]=base.split('-').map(Number)
    const date=new Date(y,mo-1,d,12)
    if(/^(day|week)/i.test(unit))date.setDate(d+n*(/^week/i.test(unit)?7:1))
    else {
      date.setDate(1)
      date.setMonth(mo-1+n*(/^year/i.test(unit)?12:1))
      date.setDate(Math.min(d,new Date(date.getFullYear(),date.getMonth()+1,0).getDate()))
    }
    return {date:iso(date.getFullYear(),date.getMonth()+1,date.getDate()),validity,
      warning:'Estimated from '+base+' plus '+span+'. Verify issue date.'}
  }
  const cash=/(?:₹|\brs\.?|\binr)\s*(\d[\d,]*(?:\.\d+)?)|\b(\d+(?:\.\d+)?)\s*%/i
  function amount(x) {
    const m=x.replace(/\bmin(?:imum|\.)?\s+(?:order(?: value)?|spend|purchase|transaction)(?: of| is)?\s*[:–-]?\s*(?:₹|rs\.?|inr)\s*[\d,.]+/gi,'').match(cash)
    if (!m) return ''
    return m[2]?m[2]+'%':m[1].replaceAll(',','')
  }
  function labelledCodes(line) {
    const pattern=/\b(code(?:s| no)?|gift card number|voucher no\.?|(?:use|apply)(?:\s+(?:promo|coupon|discount|voucher))?(?:\s+code)?)\b\s*(?:(is\b(?:\s*[:#=–-])?|[:#=–-])\s*)?([A-Za-z0-9][A-Za-z0-9_-]{2,59})\b/gi
    const reserved=/^(the|your|for|and|below|above|mentioned|must|should|this|can|will|has|off|valid|worth|online|offline|in-store|coupon|code|voucher|promo|redeem|here|our|gift|card)$/i
    const codes=[]
    for(const match of line.matchAll(pattern)){
      const [,label,separator='',code]=match
      if(reserved.test(code)||/^\d{1,3}$/.test(code))continue
      // Allow lowercase codes in “Code: summer” or “Use code summer”.
      // In running prose, require a stronger signal than the word “code”.
      const explicit=/[:#=–-]/.test(separator)||/^(?:use|apply) .*code$/i.test(label)
      const standalone=/^is$/i.test(separator)&&/^\s*(?:[.,!;]|$)/.test(line.slice(match.index+match[0].length))
      if(explicit||standalone||/\d|[A-Z].*[A-Z]/.test(code))codes.push(code)
    }
    return codes
  }
  const brandRules=[
    [/palmonas/i,'Jewellery'],[/soch|fashor/i,"Women's clothing"],[/cambridge|hasbro|jade blue/i,"Men's clothing"],
    [/salon|spa\b/i,'Beauty'],[/springfit/i,'Home'],[/diagnostic|pharma/i,'Health'],
    [/chitale|foods/i,'Food'],[/mittstore/i,'Shopping']
  ]
  function suggest(name) {return brandRules.find(([re])=>re.test(name))?.[1]||''}
  function extract(source, known=[], base='') {
    const text=source.trim().replace(/[\u200e\u200f*]/g,'').replace(/\\(?=\.|\s*$)/gm,'')
    const issued=text.match(/\b(?:issue date|date of issue|issued on)\s*[:–-]?\s*([^\n]{1,40})/i)
    if(issued){
      const start=readDate(issued[1])
      if(start)base=start.warning?'':start.date
    }
    let url=text.match(/(?:https?:\/\/|www\.)[\w.\-]+[^\s)]*|\b[\w-]+\.(?:com|in|net|org)\b(?:\/[^\s)]*)?/i)?.[0]?.replace(/[,.!]+$/,'') || ''
    if(url&&!/^http/i.test(url))url='https://'+url
    let brand=text.match(/\bbrand\s*[:=-]\s*([^\n,;]+)/i)?.[1] ||
      text.match(/\binterest (?:in|for) (?:(?:the|an?) )?([^\n,;]{1,75}?)\s+(?:(?:e[-‐‑ ]?)?(?:gift )?(?:vouchers?|cards?|coupons?)\b|[–—-]\s+)/i)?.[1] ||
      text.match(/^your (?!(?:gift|promo|discount|coupon|voucher)\b)([\w&'. -]{1,75}?)\s+(?:e[-‐‑ ]?)?(?:gift )?(?:vouchers?|cards?|coupons?)\b/im)?.[1] ||
      known.slice().sort((a,b)=>b.length-a.length).find(n=>text.toLowerCase().includes(n.toLowerCase())) ||
      text.match(/^(?:your |from )?(?!(?:use|apply|promo|voucher|gift|coupon|discount|enter|your|the|please|redeem)\b)([A-Za-z][\w&'. -]{1,40}?)\s+(?:(?:discount |promo |coupon |voucher )?code\b|(?:e[-‐‑ ]?)?(?:gift )?(?:cards?|coupons?|vouchers?)\b)/i)?.[1] ||
      text.match(/\b(?:at|on|from|for)\s+(?!(?:Online|Offline|In-store|Physical|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b)([A-Z][\w&'-]*(?: [A-Z][\w&'-]*){0,2})\b/)?.[1] ||
      text.match(/^(?!(?:(?:gift|promo|coupon|voucher) )?code\b)([A-Za-z][\w&'. ]{1,32})\s*[:–-]\s*(?:₹|Rs|(?:Get|Use|Save|Flat|Code)\b)/i)?.[1] || ''
    const checks={}
    if(!brand&&url){
      brand=url.replace(/^https?:\/\/(?:(?:www|store|shop)\.)?/i,'').split('.')[0]
      checks.brand='Check the brand guessed from the website.'
    }
    brand=brand.trim()
    const lines=text.split('\n').map(s=>s.trim()).filter(Boolean), entries=[]
    // Repeating a code in the redemption instructions must not divide its value.
    const seenCodes=new Set()
    function addCode(code,line,index){
      const id=code.toLowerCase()
      if(seenCodes.has(id))return
      seenCodes.add(id)
      entries.push({code,line,index})
    }
    let channel=/\bonline\b|website|https?:\/\/|www\./i.test(text)?'online':''
    if(/offline|in[ -]?store|nearest store|physical store|appointment is mandatory|retail outlet/i.test(text))channel=channel?'both':'store'
    if(/offline only|in[ -]?store only|not (?:available |valid )?online/i.test(text))channel='store'
    if(/online only|not (?:available |valid )?in[ -]?store/i.test(text))channel='online'
    const phone=/tagged to .*contact number|registered mobile number|linked to .*phone/i.test(text)
    const parts=lines.flatMap(s=>s.split(/[,;]\s*(?=(?:(?:voucher|coupon|promo)\s+)?code\b|[\w-]*\d[\w-]*\s*[:–=-]\s*(?:₹|rs|inr))/i))
    for (const [index,line] of parts.entries()) {
      const listed=line.replace(/^(?:\d+[.)]|[-•·])\s*/,'')
      const numbered=listed.match(/^(?:coupon|voucher|code)\s+\d+\s*[:–=-]\s*([\w-]{3,})/i)
      if(numbered)addCode(numbered[1],line,index)
      if(/^(?:[a-z\d]{4} ){3}[a-z\d]{4}$/i.test(listed))addCode(listed,line,index)
      else {
        for(const code of labelledCodes(listed))addCode(code,line,index)
        const simple=listed.match(/^([a-z\d][a-z\d_-]{3,59})(?:\s*[-:=(–]\s*(?:₹|rs|inr|\d)|$)/i)?.[1]
        const pairs=listed.matchAll(/\b([a-z\d][\w-]{3,})\s*[:–=-]\s*(?:₹|rs\.?\s*\d|inr)/gi)
        for(const m of pairs)if(/\d/.test(m[1])&&/[a-z]/i.test(m[1]))addCode(m[1],line,index)
        if(simple && (/\d/.test(simple)&&/[a-z]/i.test(simple)||/^\d{6,24}$/.test(simple)||(/^[A-Z]{4,}$/.test(simple)&&listed!==line)))addCode(simple,line,index)
      }
    }
    if(entries.length>1){
      // Repeated field blocks can give each voucher its own amount and date.
      const sections=entries.map((e,i)=>parts.slice(e.index,entries[i+1]?.index).join('\n'))
      if(sections.filter(amount).length>1||sections.filter(s=>expiry(s,base)).length>1){
        entries.forEach((e,i)=>e.line=sections[i])
      }
    }
    if(entries.length===1&&/codes?\s*[:=-]/i.test(entries[0].line)){
      const more=entries[0].line.split(/codes?\s*[:=-]/i).pop().split(/,\s*|\s+and\s+/i).slice(1)
      for(const part of more){
        const code=part.match(/^([A-Za-z0-9][a-zA-Z0-9_-]{3,})\b/)?.[1]
        if(code&&/\d/.test(code)&&/[a-z]/i.test(code))addCode(code,part,entries[0].index)
      }
    }
    if(!entries.length)entries.push({code:'',line:''})
    const exp=expiry(text,base)
    const denom=amount(text.match(/denomination[^\n]*/i)?.[0]||'')
    let value=denom||amount(text.match(/\b(?:worth|face value|voucher value)\b[^\n]{1,32}/i)?.[0]||'')||amount(text)
    if(entries.length>1 && value&&!denom&&!/\beach\b|per (?:voucher|coupon|code)/i.test(text)&& !value.endsWith('%')) {
      if(entries.some(e=>!amount(e.line))) {
        checks.value='₹'+value+' across '+entries.length+' codes. Verify each share.'
        value=String(+(+value/entries.length).toFixed(2))
      }
    }
    const dates=entries.map(e=>expiry(e.line,base))
    const perCodeExpiry=entries.length>1&&dates.some(Boolean)
    const terms=lines.flatMap(l=>l.split(/(?<=[.!?])\s+(?=[A-Z])/)).filter(l=>/only applicable|^offer:|must be utili[sz]ed|single transaction|partial(?:ly)? redeem|prior appointment|blackout period|minimum (?:order|spend)/i.test(l))
    const note=[phone?'Linked to registered mobile. Redeem with OTP.':'',...terms].filter(Boolean).join(' ')
    return entries.map(({code,line},i)=>{
      const date=perCodeExpiry?dates[i]:exp
      const issues={...checks}
      if(date?.warning)issues.expiry=date.warning
      const individual=entries.length>1?amount(line):''
      return {brand,code,value:individual||value,expiry:date?.date||'',channel,url,note,phone,issues,validity:date?.validity}
    })
  }
  function reviewRow({issues={},validity,...row}) {
    const warnings=Object.values(issues)
    if(!row.brand)warnings.push('Check brand.')
    if(!row.code&&!row.phone)warnings.push('No code found.')
    if(!row.value)warnings.push('Check value.')
    if(!row.expiry&&!issues.expiry)warnings.push('Check the expiry date.')
    if(!row.channel)warnings.push('Check where it can be used.')
    if(!row.url&&['online','both'].includes(row.channel))warnings.push('Check the website.')
    // Warnings disappear after saving. Keep relative validity in the notes too.
    if(validity&&!row.note.toLowerCase().includes(validity.slice(0,-1).toLowerCase())){
      row.note=(validity+' '+row.note).trim()
    }
    return {...row,warnings}
  }
  function reconcile(local,items) {
    const rows=local.map(r=>({...r,issues:{...r.issues}}))
    let matched=false
    for(const item of items){
      const code=item.code||''
      const candidates=rows.filter(r=>r.code===code)
      let row=candidates.length===1?candidates[0]:candidates.find(r=>r.brand.toLowerCase()===item.brand?.toLowerCase())
      if(!row&&candidates.length)continue // Same code at different brands is ambiguous.
      if(!row&&rows.length===1&&items.length===1&&!rows[0].phone&&(!code||!rows[0].code))row=rows[0]
      if(!row){
        if(!code)continue
        row={brand:'',value:'',expiry:'',channel:'',url:'',note:'',phone:false,issues:{}}
        rows.push(row)
      }
      if(code)row.code=code
      // The provider re-reads the entire offer. A supported correction can
      // replace a guess, but empty fields never erase a usable local result.
      for(const key of ['brand','value','expiry','url','channel','note']){
        const value=item[key]
        if(!value)continue
        if(key==='expiry'&&(row.validity||!/^\d{4}-\d{2}-\d{2}$/.test(value)||!calendar(...value.split('-'))))continue
        row[key]=value
        delete row.issues[key]
      }
      matched=true
    }
    if(!matched)return
    const hasCodes=rows.some(r=>r.code)
    return rows.filter(r=>!hasCodes||r.code||r.phone).map(reviewRow)
  }
  function scan(source,known=[]) {
    const clean=source.replace(/[\u200e\u200f\r]/g,'')
    const blocks=clean.split(/(?=^\[\d{1,2}\/\d{1,2}\/\d{2,4},)/m)
    const seen=new Set(),local=[]
    for(const block of blocks){
      let h=block.match(/^\[(\d+)\/(\d+)\/(\d{2,4}),[^\]]+\] [^:\n]+:\s*/)
      let msg=block.slice(h?.[0].length||0).trim()
      if(!msg || (blocks.length>1&&!/gift card|voucher|code|₹|Rs\.?\s*\d/i.test(msg))) continue
      for(const row of extract(msg,known,h?calendar(h[3].length===2?'20'+h[3]:h[3],h[2],h[1]):'')){
        const id=(row.brand+'|'+row.code).toLowerCase()
        if(row.code&&seen.has(id))continue
        seen.add(id)
        local.push(row)
      }
    }
    const rows=local.map(reviewRow)
    return {rows,needsAI:!rows.length||rows.some(row=>row.warnings.length),withAI:items=>reconcile(local,items)}
  }
  const batch=(source,known)=>scan(source,known).rows
  return {batch,scan,suggest,calendar}
})()
if(typeof module!=='undefined')module.exports=Parse
