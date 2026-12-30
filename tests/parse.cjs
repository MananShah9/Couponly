const P=require('../public/parser.js')
const assert=require('node:assert/strict')
const test=require('node:test')
test('Separate amounts and dates for repeated fields',()=>{
 const rows=P.batch('Brand: Test Store\nCode: FIRST123\nValue: ₹500\nExpires: 20 May 2027\nCode: SECond456\nValue: Rs. 1,000\nExpires: 15/06/2027\nIn-store only. https://example.org')
 assert.deepEqual(rows.map(c=>[c.code,c.value,c.expiry,c.channel]),[['FIRST123','500','2027-05-20','store'],['SECond456','1000','2027-06-15','store']])
})
test('Inline offers',()=>{
 let rows=P.batch('Shop: Get two offers. SAVE20: ₹300, SAVE40: ₹400. Online only.')
 assert.deepEqual(rows.map(c=>[c.code,c.value]),[['SAVE20','300'],['SAVE40','400']])
 const [offer]=P.batch('Get 25% off at H&M. Use code FASHION25. Valid till 31st Dec 2027. Online only')
 assert.equal(offer.brand,'H&M')
 assert.equal(offer.code,'FASHION25')
 assert.equal(offer.expiry,'2027-12-31')
 assert.equal(offer.value,'25%')
})
test('Calendar and ambiguous splits',()=>{
 const rows=P.batch('Acme vouchers worth Rs. 4,000\n1. SAVE50\n2. SAVE51\nVoucher validity: November 31, 2027')
 assert.equal(rows.length,2)
 assert.equal(rows[0].expiry,'')
 assert.equal(rows[1].value,'2000')
 assert.equal(rows[1].warnings.length>=2,true)
 assert.equal(P.calendar(2028,2,29),'2028-02-29')
 assert.equal(P.calendar(2027,2,29),'')
})
test('Duplicate forwards, duration, mobile and spaced code',()=>{
 const header='[21/10/26, 12:55:15 PM] Sender: '
 const msg=header+'Acme gift card\nABCD EFGH IJKL 1XYZ\nVoucher validity: 6 Months'
 const rows=P.batch([msg,msg,header+'Example Salon gift card tagged to your contact number'].join('\n'))
 assert.equal(rows.length,2)
 assert.equal(rows[0].code,'ABCD EFGH IJKL 1XYZ')
 assert.equal(rows[0].expiry,'2027-04-21')
 assert.equal(rows[1].phone,true)
})

// Synthetic recipient and code. Real voucher details never belong in fixtures.
const voucher=[
 'Dear Example Customer,',
 'Thank you for expressing your interest in the Reid and Taylor e-voucher worth Rs. 5,000. Please find your coupon code below:',
 'Coupon Code: DEMO4X6X88',
 'Important details:',
 'The coupon code mentioned above is valid for one year.',
 'The coupon code can be redeemed at their website – www.reidandtaylor.in, and in stores. Please click here to check the pan-India list of stores: Reid and Taylor Stores.pdf',
 'The coupon code must be utilised in a single transaction and cannot be partially redeemed.',
 'Delivery, return, and exchange policies will be governed by the terms outlined on the Reid and Taylor website.'
].join('\n\n')
test('A prose e-voucher keeps its full value and terms with or without Markdown escaping',()=>{
 for(const text of [voucher,voucher.replaceAll('\n','\\\n').replace('www.','www\\.')]){
  const rows=P.batch(text)
  assert.equal(rows.length,1)
  const [r]=rows
  assert.equal(r.brand,'Reid and Taylor')
  assert.equal(r.code,'DEMO4X6X88')
  assert.equal(r.value,'5000')
  assert.equal(r.channel,'both')
  assert.equal(r.url,'https://www.reidandtaylor.in')
  assert.equal(r.expiry,'')
  assert.match(r.warnings.join(' '),/one year.*start date/i)
  assert.match(r.note,/one year/i)
  assert.match(r.note,/single transaction and cannot be partially redeemed/)
  assert.doesNotMatch(r.note,/Customer|DEMO4X6X88/)
 }
})
test('Written durations use the issue date or a flagged message date, never the paste date',()=>{
 const [dated]=P.batch('[29/02/28, 10:00 AM] Sender: '+voucher.replace('one year.','one year from date of issue.'))
 assert.equal(dated.expiry,'2029-02-28')
 assert.match(dated.warnings.join(' '),/Estimated/)
 const [issued]=P.batch('Issue date: 31 August 2027\nYour Example Co e-gift voucher worth ₹200\nCode: summer\nValid for six months')
 assert.equal(issued.brand,'Example Co')
 assert.equal(issued.expiry,'2028-02-29')
 assert.equal(issued.code,'summer')
})
test('Descriptive sentences after code labels do not produce more codes',()=>{
 const [r,...extra]=P.batch('Acme voucher worth INR 700. Use code SPRING. The code above expires 1 June 2028. The coupon code should be entered at checkout. Online only.')
 assert.equal(r.code,'SPRING')
 assert.equal(r.value,'700')
 assert.deepEqual(extra,[])
 assert.equal(P.batch('Use code summer at Acme for 15% off.')[0].code,'summer')
})
test('Repeated codes and minimum spend do not distort the face value',()=>{
 const text='Acme e-voucher\nCoupon code: SUMMER5\nMinimum spend ₹2,000.\nTo use in-store, redeem code SUMMER5. Expires 1 June 2028.'
 const scan=P.scan(text)
 assert.equal(scan.rows.length,1)
 assert.equal(scan.rows[0].value,'')
 assert.equal(scan.needsAI,true)
 const [offer]=P.batch(text.replace('e-voucher','e-voucher worth ₹500'))
 assert.equal(offer.value,'500')
 assert.match(offer.note,/Minimum spend ₹2,000/)
 assert.deepEqual(offer.warnings,[])
})
test('AI is needed for incomplete or uncertain details, including unfounded brand guesses',()=>{
 const complete='Acme gift card worth ₹500\nCode: ACME5\nExpires 20 May 2028\nIn-store only'
 assert.equal(P.scan(complete).needsAI,false)
 assert.equal(P.scan(complete.replace('Code: ACME5','Linked to registered mobile number')).needsAI,false)
 for(const missing of ['Acme gift card','worth ₹500','Code: ACME5','Expires 20 May 2028','In-store only']){
  assert.equal(P.scan(complete.replace(missing,'')).needsAI,true,missing)
 }
 assert.equal(P.scan(complete.replace('In-store only','Online only')).needsAI,true)
 assert.equal(P.scan(complete.replace('In-store only','Online at www.acme.in')).needsAI,false)
 assert.equal(P.scan(complete.replace('Acme gift card worth','www.acme.in')).needsAI,true)
 assert.equal(P.scan(voucher).needsAI,true)
 assert.equal(P.scan('').needsAI,true)
})
test('Full AI review corrects non-empty guesses and recomputes warnings',()=>{
 const scan=P.scan('Order total ₹3000. Code: DEAL55. See www.terms.in and shop at www.example.in. Voucher amount 500 from Example Co. Stores only.')
 assert.equal(scan.needsAI,true)
 const [r]=scan.withAI([{code:'DEAL55',brand:'Example Co',value:'500',channel:'store',url:'https://www.example.in',note:'Stores only.'}])
 assert.equal(r.brand,'Example Co')
 assert.equal(r.value,'500')
 assert.equal(r.channel,'store')
 assert.equal(r.url,'https://www.example.in')
 assert.equal(r.note,'Stores only.')
 assert.deepEqual(r.warnings,['Check the expiry date.'])
 assert.equal(scan.rows[0].value,'3000')
 assert.equal(scan.withAI([]),undefined)
})
test('AI cannot erase a useful local field or invent a start date for a duration',()=>{
 const scan=P.scan(voucher)
 const [local]=scan.rows
 const [r]=scan.withAI([{code:local.code,brand:'',url:'',expiry:'2030-01-01',value:'',note:'',channel:''}])
 assert.deepEqual(r,local)
 const [updated]=scan.withAI([{code:local.code,note:'Single transaction only. No partial redemption.'}])
 assert.match(updated.note,/one year/i)
 assert.match(updated.note,/No partial redemption/)
 const partial=P.scan('Coupon code: SAVE1')
 const [invalid]=partial.withAI([{code:'SAVE1',expiry:'2028-02-30'}])
 assert.equal(invalid.expiry,'')
})
test('AI can recover a missed code and reconcile multiple codes without discarding local results',()=>{
 const partial=P.scan('Acme voucher worth ₹500\nReference / XYZ9\nIn-store only')
 const [recovered]=partial.withAI([{code:'XYZ9',expiry:'2028-05-01'}])
 assert.equal(recovered.code,'XYZ9')
 assert.equal(recovered.value,'500')
 assert.deepEqual(recovered.warnings,[])
 const scan=P.scan('Acme vouchers worth ₹3000\n1. SAVE50\n2. SAVE51\nReference / SAVE52')
 const rows=scan.withAI([{code:'SAVE51',value:'2000'},{code:'SAVE52',brand:'Acme',value:'300'}])
 assert.deepEqual(rows.map(r=>r.code),['SAVE50','SAVE51','SAVE52'])
 assert.match(rows[0].warnings.join(' '),/Verify each share/)
 assert.doesNotMatch(rows[1].warnings.join(' '),/Verify each share/)
 assert.equal(rows[1].value,'2000')
 assert.ok(rows[2].warnings.length)
})
