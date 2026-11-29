const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const payroll=require('./opiu-payroll.js');
const html=fs.readFileSync('index.html','utf8'),months=JSON.parse(html.match(/var DATA = (\[{"date"[^\n]+);/)[1]);
const before=JSON.stringify(months),near=(a,b,msg)=>assert(Math.abs(a-b)<.000001,msg);
const number=s=>Number(String(s).replace(/[\s\u00a0]/g,'').replace(',','.'));
const raw=(m,label)=>{const row=m.source_pl.find(r=>r.label===label);assert(row,`${m.label}: missing source row ${label}`);return number(row.raw);};
let ranges=0;
for(const m of months){
 const v=payroll.channelPayroll(m);
 const care=-(raw(m,'ФОТ ОП')+raw(m,'Отдел активации')),admins=-raw(m,'ФОТ ОЗ:'),manager=-raw(m,'Отдел м-плейсов');
 near(v.carePayroll,care,'care uses sales and activation, without office admins');near(v.adminPayroll,admins,'office admins, not administrative department');near(v.managerPayroll,manager,'manager counted once, parent and leaf not both');
 const expected=manager+Math.round(care/2*100)/100+Math.round(admins/2*100)/100;
 near(v.marketplaces.payroll,expected,'independent source-row marketplace allocation');
 near(v.site.payroll+v.marketplaces.payroll,v.totalPayroll,'channel payroll reconciles to full payroll');
 near(v.totalPayroll,payroll.withCreators(m).personnel_total,'same management payroll as other tools');
 near(v.site.revenue,raw(m,'Wowlife МСК выручка')+raw(m,'Wowlife СПБ Выручка'),'site excludes B2B');
 const mp=m.source_pl.filter(r=>/^Выручка (ВБ|ОЗОН|ЯМ|Flowwow_)/.test(r.label)).reduce((s,r)=>s+number(r.raw),0);
 near(v.marketplaces.revenue,mp,'all marketplace sources, same P&L snapshot');
 near(v.site.revenue+v.marketplaces.revenue+raw(m,'B2B выручка'),m.revenue_total,'revenue reconciles including explicitly separate B2B');
 assert.deepEqual(payroll.channelPayroll(payroll.withCreators(m)),v,'repeat decoration is idempotent');
}
for(let from=0;from<months.length;from++)for(let to=from;to<months.length;to++){
 const points=months.slice(from,to+1).map(payroll.channelPayroll);
 for(const key of ['site','marketplaces']){
  const p=points.reduce((s,v)=>s+v[key].payroll,0),r=points.reduce((s,v)=>s+v[key].revenue,0);
  assert(Number.isFinite(p/r));
 }
 ranges++;
}
const oct=payroll.channelPayroll(months.find(m=>m.label==='2026-10'));
assert.equal(oct.site.payroll,1481714.5);assert.equal(oct.marketplaces.payroll,511479.5);
near(oct.site.ratio,1481714.5/5030250);near(oct.marketplaces.ratio,511479.5/3172948);
const fixture={personnel_total:100,personnel_breakdown:[{name:'Отдел м-плейсов',value:10.01},{name:'ФОТ ОП',value:20.01},{name:'ФОТ ОЗ:',value:10.01}],revenue_breakdown:[{name:'Wowlife СПБ Выручка',value:0},{name:'B2B выручка',value:999999}]};
const zero=payroll.channelPayroll(fixture);assert.equal(zero.site.ratio,null);assert.equal(zero.marketplaces.ratio,null);near(zero.site.payroll+zero.marketplaces.payroll,100,'odd cents reconcile');
assert.equal(payroll.channelPayroll({}),null);
assert.equal(JSON.stringify(months),before,'source unchanged');

const ids=['fotMarketplaceToggle','fotRevenueChart','fotRevenueTitle','fotRevenueMethod','fotRevenueValue','fotRevenueSummary','fotRevenueRows','fotRevenueTooltip','fotRevenueGuide','fotRevenueGuideX','fotRevenueGuideY','fotRevenueGuideYLine','fotRevenueAxisYBox','fotRevenueAxisY','fotRevenueAxisX','fotRevenueAxisMonth'];
function element(){return {checked:false,clientWidth:1090,scrollLeft:0,offsetWidth:320,textContent:'',innerHTML:'',hidden:true,style:{},attributes:{},events:{},addEventListener(k,fn){this.events[k]=fn;},setAttribute(k,v){this.attributes[k]=v;},removeAttribute(k){delete this.attributes[k];},querySelectorAll(){this.hits=Array.from(this.innerHTML.matchAll(/class="fot-ratio-hit" data-point="(\d+)"/g),m=>Object.assign(element(),{dataset:{point:m[1]}}));return this.hits;}};}
const nodes=Object.fromEntries(ids.map(id=>[id,element()]));
const context={window:{OpiuPayroll:payroll,SalesAnalytics:{today:()=> '2026-11-29'}},document:{getElementById:id=>nodes[id]}};
vm.runInNewContext(fs.readFileSync('scripts/fot-revenue-chart.js','utf8'),context);
const index=months.findIndex(m=>m.label==='2026-10'),render=context.window.FotRevenueChart.render;
render(months,{from:index,to:index});
assert(nodes.fotRevenueTitle.textContent.includes('сайта'));assert(nodes.fotRevenueValue.textContent.includes('29,46'));
assert(nodes.fotRevenueSummary.textContent.includes('1 481 714,50'));assert(nodes.fotRevenueMethod.textContent.includes('без B2B'));
nodes.fotRevenueChart.hits[index].events.pointermove();
assert.equal(nodes.fotRevenueTooltip.hidden,false);assert(nodes.fotRevenueTooltip.innerHTML.includes('29,46%'));assert(nodes.fotRevenueTooltip.innerHTML.includes('1 481 714,50'));
assert.equal(nodes.fotRevenueAxisY.textContent,'29,46%');assert.equal(nodes.fotRevenueAxisMonth.textContent,'окт 26');
assert.equal(nodes.fotRevenueGuideX.attributes.x1,nodes.fotRevenueGuideX.attributes.x2);assert.equal(nodes.fotRevenueGuideYLine.attributes.y1,nodes.fotRevenueGuideYLine.attributes.y2);
nodes.fotRevenueChart.onpointerleave();assert.equal(nodes.fotRevenueTooltip.hidden,true);assert('hidden' in nodes.fotRevenueGuide.attributes);
nodes.fotMarketplaceToggle.checked=true;nodes.fotMarketplaceToggle.events.change();
assert(nodes.fotRevenueTitle.textContent.includes('маркетплейсов'));assert(nodes.fotRevenueValue.textContent.includes('16,12'));
assert(nodes.fotRevenueSummary.textContent.includes('511 479,50'));assert(nodes.fotRevenueMethod.textContent.includes('Алина и Марина'));
nodes.fotRevenueChart.hits[index].events.focus();assert(nodes.fotRevenueTooltip.innerHTML.includes('16,12%'));assert(nodes.fotRevenueTooltip.innerHTML.includes('50% заботы'));assert(nodes.fotRevenueTooltip.innerHTML.includes('77 500,00'));
nodes.fotRevenueChart.hits[index].events.keydown({key:'Escape'});assert.equal(nodes.fotRevenueTooltip.hidden,true);
nodes.fotRevenueChart.hits[index].events.pointerdown();assert.equal(nodes.fotRevenueTooltip.hidden,false);nodes.fotRevenueChart.onscroll();assert.equal(nodes.fotRevenueTooltip.hidden,true);
assert(nodes.fotRevenueChart.innerHTML.includes('неполный месяц'));assert(!/NaN|Infinity/.test(nodes.fotRevenueChart.innerHTML));
render(months,{from:0,to:months.length-1});
const weighted=months.map(payroll.channelPayroll).reduce((s,v)=>[s[0]+v.marketplaces.payroll,s[1]+v.marketplaces.revenue],[0,0]);
assert(nodes.fotRevenueValue.textContent.includes((weighted[0]/weighted[1]*100).toLocaleString('ru-RU',{maximumFractionDigits:2})),'period ratio uses sums, not average monthly percentage');
nodes.fotRevenueChart.clientWidth=320;render(months,{from:0,to:0});assert(nodes.fotRevenueChart.innerHTML.includes('width="640"'),'narrow viewport scrolls inside chart');
render([{...fixture,date:'2026-10-01'}],{from:0,to:0});assert.equal(nodes.fotRevenueValue.textContent,'—');assert(!/NaN|Infinity/.test(nodes.fotRevenueChart.innerHTML));
nodes.fotRevenueChart.hits[0].events.focus();assert(nodes.fotRevenueTooltip.innerHTML.includes('Нет положительной выручки'));assert('hidden' in nodes.fotRevenueGuideY.attributes);
assert(html.indexOf('id="fotRevenueCard"')<html.indexOf('id="fotYearWrap"'));assert(html.includes('window.FotRevenueChart.render(data(),range())'));
assert(html.includes('id="fotMarketplaceToggle"> Маркетплейсы'));
console.log(JSON.stringify({passed:true,months:months.length,ranges,october:oct,checks:['P&L source-row parity','no double counting admins or manager','channel sum equals management payroll','B2B excluded explicitly','zero/missing/odd cents','weighted period ratio','checkbox changes numerator and denominator','full month hit areas / pointer / focus / tap','tooltip amounts and both axis guides','mouseleave / scroll / Escape hide hover','refresh selection and narrow chart','source unchanged']},null,2));
