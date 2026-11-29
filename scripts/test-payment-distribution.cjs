const assert = require('node:assert/strict');
const fs = require('node:fs');
const sales = require('./sales-analytics-model.js');
const model = require('./product-metrics-model.js');
const {parseCsv} = require('./build-revenue-timeline.cjs');

const header = ['id сделки','id контакта','стадия','дата оплаты','сумма','источник','город','из лида','тип товара','описание'];
const fixture = [header];
function order(id,date,amount,{source='Сайт',stage='Сделка успешна',item='Подарок x1 — 1000 руб.'}={}){
  return [id,'42',stage,date,String(amount),source,'Москва','N','Электронный',item];
}
const bands = [1999.99,2000,4000,6000,8000,10000,20000];
bands.forEach((amount,i)=>fixture.push(order(String(i+1),'2025-12-31',amount)));
fixture.push(order('8','2026-01-01',200000));
fixture.push(order('8','2026-01-01',300000)); // repeated deal ID
fixture.push(order('9','2026-01-01',100,{item:'Доплата x1 — 100 руб.'}));
fixture.push(order('10','2026-01-01',100,{source:'Ozon'}));
fixture.push(order('11','2026-01-01',0));
fixture.push(order('12','2026-01-01',500,{stage:'Ожидает оплаты'}));
fixture.push(order('13','2026-01-02',0));
fixture.push(order('14','2026-01-03',1500)); // after cutoff
const data = model.fromRows(fixture,'2026-01-02');
const day = model.paymentSummary(data,'2025-12-31','2025-12-31');
assert.deepEqual(day.bands,bands.map(amount=>[1,Math.round(amount*100)]));
assert.equal(model.paymentSummary(data,'2026-01-02','2026-01-02').payments,0);
assert.equal(model.paymentSummary(data,'2026-01-03','2026-01-03'),null);
const week = model.paymentSeries(data,'2025-12-01','2026-01-02','week');
assert.deepEqual(week.map(p=>[p.from,p.to,p.payments]),[['2025-12-31','2026-01-02',8]]);
assert.deepEqual(model.paymentSeries(data,'2025-12-31','2026-01-02','year').map(p=>p.payments),[7,1]);
const old = {...data};
delete old.paymentDistribution;
assert(model.valid(old));
assert.deepEqual(model.paymentSeries(old,'2025-12-31','2026-01-02','month'),[]);
if(process.argv[2]){
  const rows = parseCsv(fs.readFileSync(process.argv[2],'utf8').replace(/^\uFEFF/,''));
  const snapshot = model.fromRows(rows,process.argv[3]||'2026-11-28');
  const from = snapshot.sourceStart,to = snapshot.sourceEnd;
  const rawOrders = sales.successful(rows).filter(r=>r.source==='Сайт'&&r.date>=from&&r.date<=to&&sales.isPaidOrder(r));
  let checks=0;
  for(const step of ['day','week','month','year']){
    const periods = model.paymentSeries(snapshot,from,to,step);
    for(const p of periods){
      const orders = rawOrders.filter(r=>r.date>=p.from&&r.date<=p.to);
      const control = [0,2000,4000,6000,8000,10000,20000].map((low,i,bounds)=>{
        const high=bounds[i+1]??Infinity;
        const values=orders.map(r=>Math.round(r.revenue*100)).filter(cents=>cents>=low*100&&cents<high*100);
        return [values.length,values.reduce((sum,cents)=>sum+cents,0)];
      });
      assert.deepEqual(p.bands,control,p.from+' '+step);
      assert.equal(p.payments,orders.length);
      assert.equal(p.cents,orders.reduce((sum,r)=>sum+Math.round(r.revenue*100),0));
      if(step==='month'||step==='day'){
        const known=step==='month'?snapshot.months[p.from.slice(0,7)]:snapshot.days[p.from];
        assert.equal(p.payments,known.payments);
        assert.equal(p.cents,Math.round(known.revenue*100));
      }
      checks++;
    }
  }
  console.log(`Verified each price band in ${checks} calendar intervals, ${rawOrders.length} orders, ${from}–${to}`);
}
console.log('Payment distribution boundary, deduplication, scope, cross-year coverage and legacy snapshot checks passed');
