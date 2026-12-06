(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./sales-analytics-model.js'),require('./revenue-dynamics.js'));else root.ProductMetrics=factory(root.SalesAnalytics,root.RevenueDynamics);})(typeof globalThis!=='undefined'?globalThis:this,function(sales,timelineModel){
  'use strict';
  function end(ym){return new Date(Date.UTC(+ym.slice(0,4),+ym.slice(5,7),0)).toISOString().slice(0,10);}
  function add(ym,n){return new Date(Date.UTC(+ym.slice(0,4),+ym.slice(5,7)-1+n,1)).toISOString().slice(0,7);}
  function weekStart(date){return sales.shift(date,-((new Date(date+'T00:00:00Z').getUTCDay()+6)%7));}
  var ordersBySnapshot=new WeakMap();
  // Fixed lower bounds in rubles. Orders at a boundary belong to the higher band.
  var paymentLimits=[2000,4000,6000,8000,10000,20000];
  var paymentBandVersion=1;
  function emptyPaymentBands(){
    return Array.from({length:paymentLimits.length+1},function(){return [0,0];});
  }
  function paymentBand(cents){
    var index=paymentLimits.findIndex(function(limit){return cents<limit*100;});
    return index<0?paymentLimits.length:index;
  }
  function paymentSummary(data,from,to){
    if(!paymentBandsAvailable(data)||!sales.isoDate(from)||!sales.isoDate(to)||
       from>to||from<data.sourceStart||to>data.sourceEnd)return null;
    var bands=emptyPaymentBands(),payments=0,cents=0;
    for(var date=from;date<=to;date=sales.shift(date,1)){
      var daily=data.paymentDistribution.days[date];
      if(!daily)continue; // Covered days with no paid orders are omitted.
      daily.forEach(function(band,i){
        bands[i][0]+=band[0];
        bands[i][1]+=band[1];
        payments+=band[0];
        cents+=band[1];
      });
    }
    return {from:from,to:to,bands:bands,payments:payments,cents:cents};
  }
  function paymentBandsAvailable(data){
    return valid(data)&&data.paymentDistribution&&
      data.paymentDistribution.version===paymentBandVersion&&!!data.paymentDistribution.days;
  }
  function paymentSeries(data,from,to,step){
    if(!paymentBandsAvailable(data)||!sales.isoDate(from)||!sales.isoDate(to)||from>to||
       !['day','week','month','year'].includes(step))return [];
    from=from<data.sourceStart?data.sourceStart:from;
    to=to>data.sourceEnd?data.sourceEnd:to;
    return from>to?[]:timelineModel.buckets(from,to,step).map(function(period){
      return paymentSummary(data,period.from,period.to);
    });
  }
  function medianPrice(amounts){
    if(!amounts||!amounts.length)return null;
    amounts.sort(function(a,b){return a-b;});
    var middle=(amounts.length-1)/2;
    return (amounts[Math.floor(middle)]+amounts[Math.ceil(middle)])/200;
  }
  function websiteHistory(rows,through){
    var h=rows[0]||[],ci=h.indexOf('id контакта'),di=h.indexOf('id сделки'),si=h.indexOf('стадия'),ti=h.indexOf('дата оплаты');
    if(ci<0)throw Error('Product metrics: missing contact column');
    var contacts=new Map(),seen=new Set();
    rows.slice(1).forEach(function(r){if(!r)return;var id=String(r[di]||'').trim();if(!id||seen.has(id)||r[si]!=='Сделка успешна'||!sales.isoDate(r[ti]))return;seen.add(id);contacts.set(id,String(r[ci]||'').trim());});
    return sales.successful(rows).filter(function(r){return r.source==='Сайт'&&r.date<=through;}).map(function(r){return Object.assign({contact:contacts.get(r.id)},r);}).sort(function(a,b){return a.date.localeCompare(b.date);});
  }
  function buyerKey(row){return row.contact?'contact:'+row.contact:'order:'+row.id;}
  function rangeStats(rows,from,to){
    if(!sales.isoDate(from)||!sales.isoDate(to)||from>to)throw Error('Product metrics: invalid range');
    var paid=websiteHistory(rows,to).filter(function(r){return r.date>=from&&sales.isPaidOrder(r);}),buyers=new Set(),cents=0;
    paid.forEach(function(r){buyers.add(buyerKey(r));cents+=Math.round(r.revenue*100);});
    return {buyers:buyers.size,payments:paid.length,revenue:cents/100};
  }
  function fromRows(rows,through,generatedAt){
    if(!sales.isoDate(through))throw Error('Product metrics: invalid cutoff');
    var all=websiteHistory(rows,through);
    if(!all.length)throw Error('Product metrics: no website history');
    var first=new Map(),groups={},daily={},paymentDays={},ordersByDay=new Map();
    var paid=all.filter(sales.isPaidOrder);
    paid.forEach(function(r){var contact=r.contact,ym=r.date.slice(0,7);if(contact&&!first.has(contact))first.set(contact,r.date);
      var cents=Math.round(r.revenue*100);
      if(!ordersByDay.has(r.date))ordersByDay.set(r.date,[]);
      ordersByDay.get(r.date).push({buyer:buyerKey(r),first:contact?first.get(contact):r.date,cents:cents});
      var distribution=paymentDays[r.date]||(paymentDays[r.date]=emptyPaymentBands());
      var band=distribution[paymentBand(cents)];
      band[0]++;
      band[1]+=cents;
      var g=groups[ym]||(groups[ym]={payments:0,cents:0,contacts:new Set(),newContacts:new Set(),missingContacts:0});
      g.payments++;g.cents+=cents;(g.orderAmounts||(g.orderAmounts=[])).push(cents);if(contact){g.contacts.add(contact);if(first.get(contact).slice(0,7)===ym)g.newContacts.add(contact);}else g.missingContacts++;
      var day=daily[r.date]||(daily[r.date]={payments:0,cents:0,contacts:new Set(),newContacts:new Set(),missingContacts:0});
      day.payments++;day.cents+=cents;(day.orderAmounts||(day.orderAmounts=[])).push(cents);if(contact){day.contacts.add(contact);if(first.get(contact)===r.date)day.newContacts.add(contact);}else day.missingContacts++;
    });
    var sourceStart=all[0].date,sourceEnd=all[all.length-1].date,months={};
    for(var ym=sourceStart.slice(0,7);ym<=sourceEnd.slice(0,7);ym=add(ym,1)){
      var g=groups[ym]||{payments:0,cents:0,contacts:new Set(),newContacts:new Set(),missingContacts:0},revenue=g.cents/100;
      months[ym]={from:ym===sourceStart.slice(0,7)?sourceStart:ym+'-01',to:ym===sourceEnd.slice(0,7)?sourceEnd:end(ym),buyers:g.contacts.size+g.missingContacts,knownBuyers:g.contacts.size,newBuyers:g.newContacts.size+g.missingContacts,knownNewBuyers:g.newContacts.size,missingContacts:g.missingContacts,payments:g.payments,revenue:revenue,avgPrice:g.payments?revenue/g.payments:null,medianPrice:medianPrice(g.orderAmounts)};
    }
    var days={};
    for(var date=sourceStart;date<=sourceEnd;date=sales.shift(date,1)){
      var g=daily[date]||{payments:0,cents:0,contacts:new Set(),newContacts:new Set(),missingContacts:0},revenue=g.cents/100;
      days[date]={from:date,to:date,buyers:g.contacts.size+g.missingContacts,knownBuyers:g.contacts.size,newBuyers:g.newContacts.size+g.missingContacts,knownNewBuyers:g.newContacts.size,missingContacts:g.missingContacts,payments:g.payments,revenue:revenue,avgPrice:g.payments?revenue/g.payments:null,medianPrice:medianPrice(g.orderAmounts)};
    }
    // Keep exact weekly uniqueness, including weeks clipped by a selected month.
    // Only aggregate counts leave this function; contact IDs remain private.
    var weeks={},weekGroups={};
    function weeklyRange(from,to){var key=from+'|'+to;if(!weekGroups[key])weekGroups[key]={from:from,to:to,payments:0,cents:0,contacts:new Set(),newContacts:new Set(),missingContacts:0};return key;}
    timelineModel.buckets(sourceStart,sourceEnd,'week').forEach(function(b){weeklyRange(b.from,b.to);});
    Object.values(months).forEach(function(m){timelineModel.buckets(m.from,m.to,'week').forEach(function(b){weeklyRange(b.from,b.to);});});
    paid.forEach(function(r){
      var monday=weekStart(r.date),sunday=sales.shift(monday,6),from=monday<sourceStart?sourceStart:monday,to=sunday>sourceEnd?sourceEnd:sunday,m=months[r.date.slice(0,7)];
      var keys=new Set([weeklyRange(from,to),weeklyRange(from<m.from?m.from:from,to>m.to?m.to:to)]);
      keys.forEach(function(key){var g=weekGroups[key];g.payments++;g.cents+=Math.round(r.revenue*100);if(r.contact){g.contacts.add(r.contact);if(first.get(r.contact)>=g.from&&first.get(r.contact)<=g.to)g.newContacts.add(r.contact);}else g.missingContacts++;});
    });
    Object.keys(weekGroups).forEach(function(key){var g=weekGroups[key],amount=g.cents/100;weeks[key]={from:g.from,to:g.to,buyers:g.contacts.size+g.missingContacts,newBuyers:g.newContacts.size+g.missingContacts,payments:g.payments,revenue:amount,avgPrice:g.payments?amount/g.payments:null};});
    var snapshot={version:4,days:days,weeks:weeks,orderMetric:sales.ORDER_METRIC,scope:'website-direct',sourceStart:sourceStart,sourceEnd:sourceEnd,through:through,generated_at:generatedAt||new Date().toISOString(),months:months,paymentDistribution:{version:paymentBandVersion,days:paymentDays}};
    // Keep the index for exact clipped ranges in memory. Serialized snapshots contain aggregates only.
    ordersBySnapshot.set(snapshot,ordersByDay);
    return snapshot;
  }
  function valid(data){return !!data&&(data.version===3||data.version===4)&&data.orderMetric===sales.ORDER_METRIC&&data.scope==='website-direct'&&!!data.months&&sales.isoDate(data.sourceStart)&&sales.isoDate(data.sourceEnd);}
  // Same Adesk site series as the finance chart; never substitute CRM money.
  function withAdeskRevenue(points,timeline){
    return points.map(function(p){
      var keys=['siteMsk','siteSpb'],covered=timeline&&timeline.version===1&&timeline.days&&timeline.coverage&&keys.every(function(k){var c=timeline.coverage[k];return c&&c.from<=p.from&&c.to>=p.to;});
      var amount=null;
      if(covered){var values=timelineModel.series(timeline,{from:p.from,to:p.to,step:'year',sources:['site'],city:'all'});amount=values.reduce(function(sum,v){return sum+Math.round(v.current*100);},0)/100;}
      return Object.assign({},p,{revenue:amount,revenueSource:'adesk-site'});
    });
  }
  function withConversions(point){
    function ratio(n){return Number.isFinite(point.users)&&point.users>0&&Number.isFinite(n)&&n>=0?n/point.users:null;}
    var leadToPaying=!point.purchasesPartial&&!point.leadsPartial&&Number.isFinite(point.leads)&&point.leads>0&&Number.isFinite(point.buyers)&&point.buyers>=0?point.buyers/point.leads:null;
    return Object.assign({},point,{leadConversion:point.leadsPartial?null:ratio(point.leads),payingConversion:point.purchasesPartial?null:ratio(point.buyers),leadToPayingConversion:leadToPaying});
  }
  function series(data,start,finish,report){
    if(!valid(data))return[];
    var points=[];for(var ym=start;ym<=finish;ym=add(ym,1)){var m=data.months[ym];if(m)points.push(Object.assign({month:ym,users:null,c1:null},m));}
    if(report&&report.version===1&&report.metric==='ym:s:users'&&report.step==='month'){
      var byRange=new Map((report.points||[]).map(function(p){return[p.from+'|'+p.to,p.users];}));
      points.forEach(function(p){var users=byRange.get(p.from+'|'+p.to);if(Number.isSafeInteger(users)&&users>=0){p.users=users;p.c1=users&&p.newBuyers!==null?p.newBuyers/users:null;}});
    }
    return points;
  }
  function dailySeries(data,ym,report){
    if(!valid(data)||!data.days||!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym)||!data.months[ym])return[];
    var m=data.months[ym],byRange=new Map();
    if(report&&report.version===1&&report.metric==='ym:s:users'&&report.step==='day')
      (report.points||[]).forEach(function(p){if(p.from===p.to&&Number.isSafeInteger(p.users)&&p.users>=0)byRange.set(p.from+'|'+p.to,p.users);});
    var points=[];for(var d=m.from;d<=m.to;d=sales.shift(d,1)){
      var day=data.days[d];if(!day)return[];
      var users=byRange.has(d+'|'+d)?byRange.get(d+'|'+d):null;
      points.push(Object.assign({month:ym,date:d,users:users,c1:users>0?day.newBuyers/users:null},day));
    }
    return points;
  }
  function clippedOrderStats(data,from,to){
    var ordersByDay=ordersBySnapshot.get(data),buyers=new Set(),newBuyers=new Set(),amounts=[],payments=0,cents=0;
    for(var date=from;date<=to;date=sales.shift(date,1)){
      if(ordersByDay){
        (ordersByDay.get(date)||[]).forEach(function(order){
          buyers.add(order.buyer);
          if(order.first>=from)newBuyers.add(order.buyer);
          payments++;
          cents+=order.cents;
          amounts.push(order.cents);
        });
      }else{
        var day=data.days&&data.days[date];
        if(!day)return {buyers:null,newBuyers:null,payments:null,revenue:null,avgPrice:null};
        payments+=day.payments;
        cents+=Math.round(day.revenue*100);
      }
    }
    var revenue=cents/100,dailyPoint=from===to&&data.days&&data.days[from];
    return {
      buyers:ordersByDay?buyers.size:dailyPoint?dailyPoint.buyers:payments?null:0,
      newBuyers:ordersByDay?newBuyers.size:dailyPoint?dailyPoint.newBuyers:payments?null:0,
      payments:payments,revenue:revenue,avgPrice:payments?revenue/payments:null,
      medianPrice:ordersByDay?medianPrice(amounts):dailyPoint?dailyPoint.medianPrice:null
    };
  }
  function rangeSeries(data,from,to,step,report,includeUncovered){
    if(!valid(data)||!sales.isoDate(from)||!sales.isoDate(to)||from>to||!['day','week','month'].includes(step))return[];
    from=from<data.sourceStart?data.sourceStart:from;
    if(!includeUncovered&&to>data.sourceEnd)to=data.sourceEnd;
    if(from>to)return[];
    var audience=new Map();
    if(report&&report.version===1&&report.metric==='ym:s:users'&&report.step===step)
      (report.points||[]).forEach(function(p){if(Number.isSafeInteger(p.users)&&p.users>=0)audience.set(p.from+'|'+p.to,p);});
    return timelineModel.buckets(from,to,step).map(function(b){
      var key=b.from+'|'+b.to,lastPurchaseDate=b.to<data.sourceEnd?b.to:data.sourceEnd;
      var stats=step==='month'?data.months[b.from.slice(0,7)]:step==='day'?data.days&&data.days[b.from]:data.weeks&&data.weeks[b.from+'|'+lastPurchaseDate];
      if(b.from>lastPurchaseDate)stats={buyers:null,newBuyers:null,payments:null,revenue:null,avgPrice:null,medianPrice:null};
      else if(!stats||stats.from!==b.from||stats.to!==lastPurchaseDate)stats=clippedOrderStats(data,b.from,lastPurchaseDate);
      if(lastPurchaseDate<b.to&&stats.payments!==null)stats=Object.assign({},stats,{purchasesPartial:true,purchasesFrom:b.from,purchasesTo:lastPurchaseDate});
      var visitors=audience.get(key),users=visitors?visitors.users:null;
      return Object.assign({},stats,b,{month:b.from.slice(0,7),date:step==='day'?b.from:null,step:step,users:users,
        organicUsers:visitors?.organicUsers??null,advertisingUsers:visitors?.advertisingUsers??null,
        c1:users>0&&Number.isFinite(stats.newBuyers)?stats.newBuyers/users:null});
    });
  }
  return {withAdeskRevenue:withAdeskRevenue,withConversions:withConversions,rangeSeries:rangeSeries,rangeStats:rangeStats,dailySeries:dailySeries,fromRows:fromRows,valid:valid,series:series,monthEnd:end,addMonths:add,
    paymentLimits:paymentLimits,paymentBandsAvailable:paymentBandsAvailable,paymentSeries:paymentSeries,paymentSummary:paymentSummary};
});
