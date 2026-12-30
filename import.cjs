const fs = require('node:fs')
const Parse = require('./public/parser.js')
const tags = [], brands = [], coupons = []
const icons = { Jewellery:'Gem', "Women's clothing":'Dress', "Men's clothing":'Shirt', Health:'HeartPulse', Food:'CakeSlice', Beauty:'Scissors', Home:'BedDouble', Shopping:'ShoppingBag' }
const colors = { Jewellery:'pink', "Women's clothing":'purple', "Men's clothing":'blue', Health:'mint', Food:'peach', Beauty:'pink', Home:'blue', Shopping:'yellow' }
for (const row of Parse.batch(fs.readFileSync(process.argv[2],'utf8'))) {
  const {brand:name, url,...coupon}=row
  if(!name)continue
  let b = brands.find(item=>item.name===name)
  if(!b) {
    const label=Parse.suggest(name)||'Shopping'
    let t=tags.find(item=>item.name===label)
    if(!t){ t={id:'t'+tags.length,name:label,color:colors[label],icon:icons[label]};tags.push(t) }
    b={id:'b'+brands.length,name,url,tags:[t.id],color:t.color,icon:t.icon}
    brands.push(b)
  }
  coupons.push({...coupon,brand:b.id,id:'c'+coupons.length,tags:[],pending:true,used:false,created:Date.now()+coupons.length})
}
fs.mkdirSync('data',{recursive:true,mode:0o700})
fs.writeFileSync('data/preview.json',JSON.stringify({tags,brands,coupons}),{mode:0o600,flag:'wx'})
console.log(coupons.length,'drafts',brands.length,'brands')
