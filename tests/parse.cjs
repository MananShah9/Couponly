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
