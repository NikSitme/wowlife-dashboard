const assert=require('node:assert/strict'),fs=require('node:fs'),Module=require('node:module');
const model=require('./product-metrics-model.js'),sales=require('./sales-analytics-model.js'),revenue=require('./revenue-dynamics.js'),{parseCsv}=require('./build-revenue-timeline.cjs');
const h=['id сделки','стадия','id контакта','тип товара','город','дата оплаты','сумма','источник','из лида','описание'];
const row=(id,contact,date,amount,src='Web-site',desc='Подарок x1 — 1000 руб.')=>[id,'Сделка успешна',contact,'Электронный','СПб',date,amount,src,'N',desc];
const rows=[h,row('1','a','2026-01-30',100),row('2','a','2026-01-31',900),row('3','a','2026-02-01',200),row('4','b','2026-02-01',400),row('5','','2026-02-01',300),row('6','b','2026-02-02',700),row('7','c','2026-02-08',800),row('8','zero','2026-02-04',0),row('9','extra','2026-02-04',99,'Web-site','Доплата x1 — 99 руб.'),row('10','market','2026-02-04',99,'Ozon')];rows.push(rows[1]);
const data=model.fromRows(rows,'2026-02-08');
const users={version:1,metric:'ym:s:users',step:'week',points:[{from:'2026-01-30',to:'2026-02-01',users:100},{from:'2026-02-02',to:'2026-02-08',users:50}]};
const weeks=model.rangeSeries(data,'2026-01-30','2026-02-08','week',users);
assert.equal(weeks[0].buyers,3);assert.equal(weeks[0].newBuyers,3);assert.equal(weeks[0].payments,5);assert.equal(weeks[0].revenue,1900);assert.equal(weeks[0].avgPrice,380);assert.equal(weeks[0].c1,.03);
assert.equal(weeks[1].buyers,2);assert.equal(weeks[1].newBuyers,1);assert.equal(weeks[1].avgPrice,750);
assert.equal(model.withConversions({...weeks[0],leads:20}).leadToPayingConversion,3/20,'weekly ratio uses three unique weekly buyers, not five summed daily buyers');
assert.equal(Object.values(data.days).filter(p=>p.from<='2026-02-01').reduce((n,p)=>n+p.buyers,0),5,'daily buyers must not be summed as weekly unique buyers');
const feb=model.rangeSeries(data,'2026-02-01','2026-02-08','week',{...users,points:[{from:'2026-02-01',to:'2026-02-01',users:10}]});
assert.equal(feb[0].buyers,3);assert.equal(feb[0].newBuyers,2);assert.equal(feb[0].c1,.2);assert.equal(feb[0].avgPrice,300);
assert.equal(model.rangeSeries(data,'2026-01-30','2026-02-08','week',{...users,step:'day'})[0].users,null);
assert.equal(model.rangeSeries(data,'2026-01-30','2026-02-08','week',{...users,points:[{from:'2026-01-29',to:'2026-02-01',users:999}]})[0].users,null);
assert.equal(model.rangeSeries({...data,weeks:undefined},'2026-01-30','2026-02-08','week',users)[0].buyers,null,'old snapshots never pretend to contain weekly uniqueness');
const selectedMonth=model.rangeSeries(data,'2026-02-01','2026-02-03','month')[0];
assert.deepEqual(model.rangeStats(rows,selectedMonth.from,selectedMonth.to),{buyers:3,payments:4,revenue:1600});
assert.equal(selectedMonth.buyers,3);
assert.equal(selectedMonth.newBuyers,2);
assert.equal(selectedMonth.payments,4);
assert.equal(selectedMonth.avgPrice,400);
const selectedWeek=model.rangeSeries(data,'2026-01-31','2026-02-03','week')[0];
assert.equal(selectedWeek.from,'2026-01-31');
assert.equal(selectedWeek.to,'2026-02-01');
assert.equal(selectedWeek.buyers,3);
assert.equal(selectedWeek.newBuyers,2);
assert.equal(selectedWeek.payments,4);
assert.equal(selectedWeek.avgPrice,450);
const cachedSelection=model.rangeSeries(JSON.parse(JSON.stringify(data)),'2026-02-01','2026-02-03','month')[0];
assert.equal(cachedSelection.buyers,null,'serialized snapshots do not store buyer-level ranges');
assert.equal(cachedSelection.payments,selectedMonth.payments);
assert.equal(cachedSelection.avgPrice,selectedMonth.avgPrice);
const zero=model.fromRows([h,row('a','a','2026-01-01',100),row('b','b','2026-01-21',300)],'2026-01-21');
const middle=model.rangeSeries(zero,'2026-01-01','2026-01-21','week')[1];assert.equal(middle.buyers,0);assert.equal(middle.avgPrice,null);
const tl={version:1,asOf:'2026-02-08',days:{'2026-01-31':{siteMsk:100},'2026-02-01':{siteSpb:200}},coverage:{siteMsk:{from:'2026-01-01',to:'2026-02-08'},siteSpb:{from:'2026-01-01',to:'2026-02-08'}}};
assert.equal(model.withAdeskRevenue(weeks,tl)[0].revenue,300,'cross-month Adesk weeks use the full same range');assert.equal(weeks[0].avgPrice,380,'Adesk revenue never substitutes CRM average order');
let baseline=null;if(process.argv[3]){const oldModule=new Module(__filename+'-before');oldModule.filename=__filename;oldModule.paths=module.paths;oldModule._compile(fs.readFileSync(process.argv[3],'utf8'),__filename);baseline=oldModule.exports;}
let rangeChecks=0,monthChecks=0,dayChecks=0;
if(process.argv[2]){
 const raw=parseCsv(fs.readFileSync(process.argv[2],'utf8').replace(/^\uFEFF/,'')),next=model.fromRows(raw,'2026-11-28'),before=baseline&&baseline.fromRows(raw,'2026-11-28');
 if(before){assert.deepEqual(next.months,before.months,'all monthly metrics preserved on the same snapshot');assert.deepEqual(next.days,before.days,'all daily metrics preserved on the same snapshot');}monthChecks=Object.keys(next.months).length;dayChecks=Object.keys(next.days).length;
 for(const stats of Object.values(next.weeks)){const exact=model.rangeStats(raw,stats.from,stats.to);assert.equal(stats.buyers,exact.buyers);assert.equal(stats.payments,exact.payments);assert.equal(stats.revenue,exact.revenue);assert.equal(stats.avgPrice,exact.payments?exact.revenue/exact.payments:null);rangeChecks++;}
 for(const [ym,m] of Object.entries(next.months)){const ww=model.rangeSeries(next,m.from,m.to,'week');assert.equal(ww.reduce((n,w)=>n+w.payments,0),m.payments);assert.equal(ww.reduce((n,w)=>n+Math.round(w.revenue*100),0),Math.round(m.revenue*100));assert.equal(ww.reduce((n,w)=>n+w.newBuyers,0),m.newBuyers);}
 assert(!JSON.stringify(next.weeks).includes('contact'),'public weeks contain no buyer identifiers');
 fs.writeFileSync('/private/tmp/wow-product-step-data.json',JSON.stringify(next));
}
const html=fs.readFileSync('index.html','utf8');assert(html.includes('id="pmStep"'));assert(html.includes('value="week">По неделям'));
console.log(JSON.stringify({passed:true,rangeChecks,monthChecks,dayChecks,previousSnapshotChecked:!!baseline,checks:['exact weekly buyers across month boundary','clipped month weeks','new and anonymous buyers follow shared rules','weighted average order','exact audience intervals only','missing weekly source is null','Adesk full cross-month amount','unchanged monthly and daily metrics']},null,2));
