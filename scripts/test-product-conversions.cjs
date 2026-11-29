const assert=require('node:assert/strict'),fs=require('node:fs');
const vm=require('node:vm');
const model=require('./product-metrics-model.js'),leads=require('./lead-metrics.js');
const original={users:100,leads:20,buyers:7,payments:10,newBuyers:3,c1:.03};
const calculated=model.withConversions(original);
assert.equal(calculated.leadConversion,.2);assert.equal(calculated.payingConversion,.07);
assert.equal(calculated.leadToPayingConversion,.35,'all seven paying buyers divided by twenty lead events, not ten orders');
assert.equal(calculated.c1,.03,'first-purchase conversion remains independent of all paying users');
assert.equal(original.leadConversion,undefined,'source point is not mutated');
assert.equal(model.withConversions({...original,buyers:0,leads:0}).payingConversion,0);
assert.equal(model.withConversions({...original,buyers:0,leads:0}).leadConversion,0);
for(const users of [null,undefined,0,-1,NaN,Infinity]){const p=model.withConversions({...original,users});assert.equal(p.leadConversion,null);assert.equal(p.payingConversion,null);}
assert.equal(model.withConversions({...original,leads:null}).leadConversion,null);
assert.equal(model.withConversions({...original,buyers:undefined}).payingConversion,null);
assert.equal(model.withConversions({...original,leads:200}).leadConversion,2,'aggregate lead events are not capped or disguised as unique visitors');
assert.equal(model.withConversions({...original,users:null}).leadToPayingConversion,.35,'lead-to-paying does not depend on Metrika');
assert.equal(model.withConversions({...original,buyers:0}).leadToPayingConversion,0);
for(const leadCount of [null,undefined,0,-1,NaN,Infinity])assert.equal(model.withConversions({...original,leads:leadCount}).leadToPayingConversion,null,'missing or zero leads is not zero conversion');
for(const buyerCount of [null,undefined,-1,NaN,Infinity])assert.equal(model.withConversions({...original,buyers:buyerCount}).leadToPayingConversion,null);
assert.equal(model.withConversions({...original,leadsPartial:true}).leadToPayingConversion,null,'do not divide full-period buyers by partial leads');
assert.equal(model.withConversions({...original,leads:2}).leadToPayingConversion,3.5,'a period ratio may exceed 100%; never cap it');
const data=JSON.parse(fs.readFileSync('data/product-metrics.json','utf8')),leadData=JSON.parse(fs.readFileSync('data/lead-metrics.json','utf8'));
let monthly=0,daily=0;
function check(p,users){const count=leads.rangeStats(leadData,p.from,p.to);const x=model.withConversions({...p,users,leads:count?count.leads:null});assert.equal(x.payingConversion,p.buyers/users);assert.equal(x.leadConversion,count?count.leads/users:null);assert.equal(x.leadToPayingConversion,count&&count.leads>0?p.buyers/count.leads:null);assert.equal(x.revenue,p.revenue);assert.equal(x.payments,p.payments);return x;}
for(const p of Object.values(data.months)){check(p,37787);monthly++;}
for(const p of Object.values(data.days)){check(p,1361);daily++;}
const october=check(data.months['2026-10'],37787);
assert.equal(october.payingConversion,639/37787);assert.equal(october.leadConversion,leads.rangeStats(leadData,'2026-10-01','2026-10-31').leads/37787);
assert.equal(october.leadToPayingConversion,639/2913);
const ui=fs.readFileSync('scripts/product-metrics-ui.js','utf8'),html=fs.readFileSync('index.html','utf8');
assert(ui.includes('model.withConversions(Object.assign({},p,'));assert(html.includes('Конверсия в платящего = все платящие пользователи / пользователи сайта'));
const tableKeys=Array.from(html.slice(html.indexOf('id="pmTableHead"'),html.indexOf('id="pmTableBody"')).matchAll(/data-metric="([^"]+)"/g),m=>m[1]);
const uiKeys=Array.from(ui.slice(ui.indexOf('var metrics='),ui.indexOf('var leadData=')).matchAll(/id:'([^']+)'/g),m=>m[1]);
assert.equal(tableKeys.indexOf('medianPrice'),tableKeys.indexOf('avgPrice')+1,'median stays beside average check');
assert.equal(tableKeys.indexOf('leadConversion'),tableKeys.indexOf('leads')+1,'lead conversion stays beside lead counts');
assert(tableKeys.includes('leadToPayingConversion'));assert(!tableKeys.includes('c1'));assert(!uiKeys.includes('c1'));
assert(html.includes('все платящие пользователи / лиды × 100%'));
assert(!html.includes('C1 = новые покупатели'));
assert(ui.includes("saved.selected.filter"));assert(ui.includes('tableMetrics.length+1'));
const savedContext={storageKey:'test',window:{MetrikaUsers:{client:()=>null}},localStorage:{getItem:()=>JSON.stringify({selected:['users','c1','leadToPayingConversion','unknown'],from:'2026-01',to:'2026-10',mode:'index',step:'week'})}};
const savedCode=ui.slice(ui.indexOf('  var metrics='),ui.indexOf('  function $(id)'));
vm.runInNewContext(savedCode+';result=JSON.stringify(state);tableOrder=JSON.stringify(tableMetrics);',savedContext);
assert.deepEqual(tableKeys,JSON.parse(savedContext.tableOrder),'monthly and daily cells use the same metric order as the grouped headers');
const savedState=JSON.parse(savedContext.result);assert.deepEqual(savedState.selected,['users','leadToPayingConversion'],'old C1 selection migrates once to new graph metric');assert.equal(savedState.step,'week');assert.equal(savedState.mode,'index');
console.log(JSON.stringify({passed:true,monthly,daily,october:{users:october.users,leads:october.leads,buyers:october.buyers,leadConversion:october.leadConversion,payingConversion:october.payingConversion,leadToPayingConversion:october.leadToPayingConversion},checks:['same-period numerator and leads','all buyers, not new buyers or payments','zero versus missing/partial values','no source mutation','no cap for aggregate period ratio','shared monthly/daily/weekly conversion function','C1 removed from headers and graph']},null,2));

const modelVersion=html.match(/product-metrics-model\.js\?v=([^"]+)/)?.[1];
const uiVersion=html.match(/product-metrics-ui\.js\?v=([^"]+)/)?.[1];
assert(modelVersion && modelVersion===uiVersion,'Product scripts share a cache version');
