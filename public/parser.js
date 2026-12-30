// Strict calendar dates. Never silently roll a bad date into a different month.
const Parse = (() => {
  const months = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ')
  const iso = (y,m,d) => [y, String(m).padStart(2,'0'), String(d).padStart(2,'0')].join('-')
  function calendar(y,m,d) {
    const date = new Date(+y,+m-1,+d,12)
    return date.getFullYear()===+y && date.getMonth()===m-1 && date.getDate()===+d ? iso(+y,+m,+d) : ''
  }
  function expiry(text,base,issues) {
    const part = text.match(/(?:valid(?:ity)?(?:\s+of\s+(?:the )?(?:gift cards?|vouchers?|coupons?))?|expir(?:y|es?|ation)|redeem by|use by|till|until)(?:\s+(?:date|on|till|until|through|by|upto|for|is|to))*\s*[:.–-]?\s*([^\n]{1,55})/i)?.[1]
    if (!part) return ''
    let s=part.replace(/(\d)(?:st|nd|rd|th)\b/gi,'$1').replace(/[,]/g,'').trim()
    let m, value
    const month=x=>months.indexOf(x.toLowerCase().slice(0,3))+1
    const year=x=>x.length===2?'20'+x:x
    if((m=s.match(/^(\d+)\s*(days?|months?|years?)\b/i))) {
      if(!base) { issues.push('Valid for '+m[0]+'. Check the start date.'); return '' }
      let [y,mo,d]=base.split('-').map(Number)
      let date=new Date(y,mo-1,d,12)
      if(/^day/i.test(m[2])) date.setDate(d+Number(m[1]))
      else {
        date.setDate(1)
        date.setMonth(mo-1+Number(m[1])*(/^year/i.test(m[2])?12:1))
        date.setDate(Math.min(d,new Date(date.getFullYear(),date.getMonth()+1,0).getDate()))
      }
      issues.push('Estimated from '+base+' plus '+m[0]+'. Verify issue date.')
      return iso(date.getFullYear(),date.getMonth()+1,date.getDate())
    }
    if((m=s.match(/^(\d{4})-(\d\d?)-(\d\d?)\b/))) value=calendar(m[1],m[2],m[3])
    else if((m=s.match(/^(\d\d?)[ .\/-]+([a-zA-Z]+|\d\d?)[ .\/-]+(\d{4}|\d\d)\b/))) value=calendar(year(m[3]),+m[2]||month(m[2]),m[1])
    else if((m=s.match(/^([a-z]+)\s+(\d\d?)\s+(\d{4})\b/i))) value=calendar(m[3],month(m[1]),m[2])
    else if((m=s.match(/^([a-z]+)\s+(\d{4})\b/i)) && month(m[1])) {
      issues.push('Only '+m[0]+' was given. Check the last day.')
      value=iso(m[2],month(m[1]),new Date(+m[2],month(m[1]),0).getDate())
    } else return ''
    if(!value) issues.push('Invalid expiry “'+m[0]+'”. Check with the brand.')
    return value
  }
  const cash=/(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d+)?)|\b(\d+(?:\.\d+)?)\s*%/i
  function amount(x) {
    const m=x.match(cash)
    if (!m) return ''
    return m[2]?m[2]+'%':m[1].replaceAll(',','')
  }
  const brandRules=[
    [/palmonas/i,'Jewellery'],[/soch|fashor/i,"Women's clothing"],[/cambridge|hasbro|jade blue/i,"Men's clothing"],
    [/salon|spa\b/i,'Beauty'],[/springfit/i,'Home'],[/diagnostic|pharma/i,'Health'],
    [/chitale|foods/i,'Food'],[/mittstore/i,'Shopping']
  ]
  function suggest(name) {return brandRules.find(([re])=>re.test(name))?.[1]||''}
  function extract(source, known=[], base='') {
    let text=source.trim().replace(/[\u200e\u200f*]/g,'')
    let url=text.match(/(?:https?:\/\/|www\.)[\w.\-]+[^\s)]*|\b[\w-]+\.(?:com|in|net|org)\b(?:\/[^\s)]*)?/i)?.[0]?.replace(/[,.!]+$/,'') || ''
    if(url&&!/^http/i.test(url))url='https://'+url
    let brand=text.match(/interest in (.+?)\s+[–—-]\s+/i)?.[1] ||
      text.match(/interest for (?:an? )?(.+?) voucher/i)?.[1] ||
      text.match(/\bbrand\s*[:=-]\s*([^\n,;]+)/i)?.[1] ||
      known.slice().sort((a,b)=>b.length-a.length).find(n=>text.toLowerCase().includes(n.toLowerCase())) ||
      text.match(/^(?:your |from )?(?!(?:use|apply|promo|voucher|gift|coupon|discount|enter|your|the|please|redeem)\b)([A-Za-z][\w&'. ]{1,40}?)\s+(?:gift card|(?:discount |promo |coupon |voucher )?code\b|coupon\b|voucher\b)/i)?.[1] ||
      text.match(/\b(?:at|on|from|for)\s+(?!(?:Online|Offline|In-store|Physical|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b)([A-Z][\w&'-]*(?: [A-Z][\w&'-]*){0,2})\b/)?.[1] ||
      text.match(/^([A-Za-z][\w&'. ]{1,32})\s*[:–-]\s*(?:₹|Rs|Get|Use|Save|Flat|Code)/i)?.[1] || ''
    if(!brand&&url)brand=url.replace(/^https?:\/\/(?:(?:www|store|shop)\.)?/i,'').split('.')[0]
    brand=brand.trim()
    let lines=text.split('\n').map(s=>s.trim()).filter(Boolean), entries=[]
    let channel=/\bonline\b|website|https?:\/\//i.test(text)?'online':''
    if(/offline|in[ -]?store|nearest store|physical store|appointment is mandatory|retail outlet/i.test(text))channel=channel?'both':'store'
    if(/offline only|in[ -]?store only|not (?:available |valid )?online/i.test(text))channel='store'
    if(/online only|not (?:available |valid )?in[ -]?store/i.test(text))channel='online'
    const phone=/tagged to .*contact number|registered mobile number|linked to .*phone/i.test(text)
    const parts=lines.flatMap(s=>s.split(/[,;]\s*(?=(?:(?:voucher|coupon|promo)\s+)?code\b|[\w-]*\d[\w-]*\s*[:–=-]\s*(?:₹|rs|inr))/i))
    for (const [index,line] of parts.entries()) {
      const listed=line.replace(/^(?:\d+[.)]|[-•·])\s*/,'')
      let codes=[]
      const numbered=listed.match(/^(?:coupon|voucher|code)\s+\d+\s*[:–=-]\s*([\w-]{3,})/i)
      if(numbered)codes.push(numbered[1])
      if(/^(?:[a-z\d]{4} ){3}[a-z\d]{4}$/i.test(listed)) codes.push(listed)
      else {
        for (const match of listed.matchAll(/\b(?:code(?:s| no)?|gift card number|voucher no\.?|(?:use|apply)(?:\s+(?:promo|coupon|discount|voucher))?(?:\s+code)?)\b\s*(?:is\s+|[:#=–-]\s*)?([A-Za-z0-9][A-Za-z0-9_-]{2,59})\b/gi)) {
          if(!/^(the|your|for|and|below|this|can|will|has|off|valid|worth|online|coupon|code|voucher|promo|redeem|here|our|gift|card)$/i.test(match[1]) && !/^\d{1,3}$/.test(match[1]))codes.push(match[1])
        }
        let simple=listed.match(/^([a-z\d][a-z\d_-]{3,59})(?:\s*[-:=(–]\s*(?:₹|rs|inr|\d)|$)/i)?.[1]
        const pairs=[...listed.matchAll(/\b([a-z\d][\w-]{3,})\s*[:–=-]\s*(?:₹|rs\.?\s*\d|inr)/gi)]
        for(const m of pairs)if(/\d/.test(m[1])&&/[a-z]/i.test(m[1]))codes.push(m[1])
        if(simple && (/\d/.test(simple)&&/[a-z]/i.test(simple)||/^\d{6,24}$/.test(simple)||(/^[A-Z]{4,}$/.test(simple)&&listed!==line))) codes.push(simple)
      }
      for(const code of new Set(codes))entries.push({code,line,index})
    }
    if(entries.length>1){
      // Repeated field blocks can give each voucher its own amount and date.
      const sections=entries.map((e,i)=>parts.slice(e.index,entries[i+1]?.index).join('\n'))
      if(sections.filter(amount).length>1||sections.filter(s=>expiry(s,base,[])).length>1){
        entries.forEach((e,i)=>e.line=sections[i])
      }
    }
    if(entries.length===1&&/codes?\s*[:=-]/i.test(entries[0].line)){
      const more=entries[0].line.split(/codes?\s*[:=-]/i).pop().split(/,\s*|\s+and\s+/i).slice(1)
      for(const part of more){
        const code=part.match(/^([A-Za-z0-9][a-zA-Z0-9_-]{3,})\b/)?.[1]
        if(code&&/\d/.test(code)&&/[a-z]/i.test(code))entries.push({code,line:part})
      }
    }
    if(!entries.length)entries.push({code:'',line:''})
    const issues=[], exp=expiry(text,base,issues)
    const denom=amount(text.match(/denomination[^\n]*/i)?.[0]||'')
    let value=denom||amount(text)
    if(entries.length>1 && value&&!denom&&!/\beach\b|per (?:voucher|coupon|code)/i.test(text)&& !value.endsWith('%')) {
      if(entries.some(e=>!amount(e.line))) {
        issues.push('₹'+value+' across '+entries.length+' codes. Verify each share.')
        value=String(+(+value/entries.length).toFixed(2))
      }
    }
    const perCodeExpiry=entries.some(e=>expiry(e.line,base,[]))
    const note=[phone?'Linked to registered mobile. Redeem with OTP.':'', ...lines.filter(l=>/only applicable|^offer:|must be utilised|prior appointment|blackout period|minimum (?:order|spend)/i.test(l))].filter(Boolean).join(' ')
    return entries.map(({code,line})=>{
      let warnings=[...issues]
      const date=expiry(line,base,[])||(entries.length>1&&perCodeExpiry?'':exp)
      if(!brand)warnings.push('Check brand.')
      if(!code&&!phone)warnings.push('No code found.')
      if(!value)warnings.push('Check value.')
      if(!channel)warnings.push('Check where it can be used.')
      return {brand,code,value:amount(line)||value,expiry:date,channel,url,note,phone,warnings}
    })
  }
  function batch(source,known=[]) {
    const clean=source.replace(/[\u200e\u200f\r]/g,'')
    const blocks=clean.split(/(?=^\[\d{1,2}\/\d{1,2}\/\d{2,4},)/m)
    const seen=new Set(),rows=[]
    for(const block of blocks){
      let h=block.match(/^\[(\d+)\/(\d+)\/(\d{2,4}),[^\]]+\] [^:\n]+:\s*/)
      let msg=block.slice(h?.[0].length||0).trim()
      if(!msg || (blocks.length>1&&!/gift card|voucher|code|₹|Rs\.?\s*\d/i.test(msg))) continue
      for(const row of extract(msg,known,h?calendar(h[3].length===2?'20'+h[3]:h[3],h[2],h[1]):'')){
        const id=(row.brand+'|'+row.code).toLowerCase()
        if(row.code&&seen.has(id))continue
        seen.add(id)
        rows.push(row)
      }
    }
    return rows
  }
  return {batch,suggest,calendar}
})()
if(typeof module!=='undefined')module.exports=Parse
