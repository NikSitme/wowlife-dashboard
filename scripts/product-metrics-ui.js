(function(){
  'use strict';
  var root=document.getElementById('productMetrics');if(!root)return;
  var model=window.ProductMetrics,sales=window.SalesAnalytics,data=null,report=null,started=false,loading=false,requestId=0,reportKey='',error='',storageKey='wowlife-product-metrics-v1';
  var metrics=[{id:'users',label:'Пользователи',unit:'count',color:'#2871d9'},{id:'leads',label:'Лиды',unit:'count',color:'#6256bd'},{id:'leadConversion',label:'В лида',unit:'percent',color:'#007f86'},{id:'buyers',label:'Платящие',unit:'count',color:'#d43b3b'},{id:'payingConversion',label:'В платящего',unit:'percent',color:'#b35c00'},{id:'leadToPayingConversion',label:'Из лида в платящего',unit:'percent',color:'#e05f83'},{id:'payments',label:'Заказы',unit:'count',color:'#16a085'},{id:'avgPrice',label:'Средний чек',unit:'money',color:'#ad6bc7'},{id:'revenue',label:'Выручка',unit:'money',color:'#d49a24'}];
  var tableMetrics=metrics.map(function(metric){return metric.id;});
  tableMetrics.splice(1,0,'organicUsers','advertisingUsers');
  tableMetrics.splice(tableMetrics.indexOf('avgPrice')+1,0,'medianPrice');
  var leadData=null,leadError='',leadLoading=false,leadRequest=null;
  var revenueData=null,revenueLive=false,revenueError='';
  var detailMonth=null,dayReport=null,dayReportKey='',dayRequestId=0,dayLoading=false,dayError='';
  var chartMonth=null,chartReport=null,chartReportKey='',chartRequestId=0,chartLoading=false,chartError='';
  var chartPresets=['table','last7','last30','month','last_month','year','all','custom'];
  var state={selected:['users','revenue'],from:null,to:null,mode:'values'},points=[],getReport=window.MetrikaUsers.client(function(url,options){var controller=new AbortController(),timer=setTimeout(function(){controller.abort();},30000);return fetch(url,Object.assign({},options,{signal:controller.signal})).finally(function(){clearTimeout(timer);});});
  try{var saved=JSON.parse(localStorage.getItem(storageKey)||'null');if(saved){state.selected=Array.isArray(saved.selected)?Array.from(new Set(saved.selected.filter(function(id){return id==='c1'||metrics.some(function(m){return m.id===id;});}).map(function(id){return id==='c1'?'leadToPayingConversion':id;}))):state.selected;state.from=/^\d{4}-\d{2}$/.test(saved.from)?saved.from:null;state.to=/^\d{4}-\d{2}$/.test(saved.to)?saved.to:null;state.mode=saved.mode==='index'?'index':'values';}}catch(ignored){}
  state.step=saved&&['day','week','month'].includes(saved.step)?saved.step:'month';
  state.chartPreset=saved&&chartPresets.includes(saved.chartPreset)?saved.chartPreset:'table';
  state.chartFrom=saved&&saved.chartFrom&&sales.isoDate(saved.chartFrom)?saved.chartFrom:null;
  state.chartTo=saved&&saved.chartTo&&sales.isoDate(saved.chartTo)?saved.chartTo:null;
  function $(id){return document.getElementById(id);}
  function persist(){try{localStorage.setItem(storageKey,JSON.stringify(state));}catch(ignored){}}
  function label(ym){return new Date(ym+'-01T00:00:00Z').toLocaleDateString('ru-RU',{month:'short',year:'numeric',timeZone:'UTC'});}
  function dateLabel(d){return d.split('-').reverse().join('.');}
  function rangeLabel(from,to){return from===to?dateLabel(from):dateLabel(from)+'–'+dateLabel(to);}
  function format(value,metric){
    if(!Number.isFinite(value))return '—';
    if(['leadToPayingConversion','leadConversion','payingConversion'].includes(metric))
      return (value*100).toLocaleString('ru-RU',{maximumFractionDigits:2})+'%';
    var money=['avgPrice','medianPrice','revenue'].includes(metric);
    return value.toLocaleString('ru-RU',{maximumFractionDigits:money?2:0})+(money?' ₽':'');
  }
  function escape(s){return String(s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function validMonth(m){return /^\d{4}-(0[1-9]|1[0-2])$/.test(m||'');}
  function closedEnd(){return sales.shift(sales.today(),-1);}
  function monthRange(ym){
    var from=ym+'-01',to=model.monthEnd(ym),limit=closedEnd();
    return {from:from<data.sourceStart?data.sourceStart:from,to:to>limit?limit:to};
  }
  function tableRange(){return {from:monthRange(state.from).from,to:monthRange(state.to).to};}
  function bounds(){var lo=data.sourceStart.slice(0,7),limit=closedEnd(),hi=limit.slice(0,7);if(!validMonth(state.to))state.to=hi;state.to=state.to<lo?lo:state.to>hi?hi:state.to;if(!validMonth(state.from))state.from=model.addMonths(state.to,-11);state.from=state.from<lo?lo:state.from>state.to?state.to:state.from;
    ['pmFrom','pmTo'].forEach(function(id){$(id).disabled=false;$(id).min=data.sourceStart;$(id).max=limit;});$('pmPreset').disabled=false;$('pmPreset').value=state.from===model.addMonths(hi,-1)&&state.to===state.from?'last_month':state.from===model.addMonths(hi,-11)&&state.to===hi?'12m':state.from===hi.slice(0,4)+'-01'&&state.to===hi?'year':state.from===lo&&state.to===hi?'all':'custom';
    var range=tableRange();$('pmFrom').value=range.from;$('pmTo').value=range.to;if(window.WowlifeDatePicker){window.WowlifeDatePicker.enhance(root);window.WowlifeDatePicker.refresh();}$('pmMode').value=state.mode;
  }
  function pointLabel(p,showRange){
    if(p.step==='week')return rangeLabel(p.from,p.to);
    if(p.date)return new Date(p.date+'T00:00:00Z').toLocaleDateString('ru-RU',{day:'numeric',month:'short',timeZone:'UTC'});
    return label(p.month)+(showRange&&(p.from!==p.month+'-01'||p.to!==model.monthEnd(p.month))?' · '+rangeLabel(p.from,p.to):'');
  }
  function chartSelection(){
    var min=data.sourceStart,max=closedEnd(),month=max.slice(0,7),from=min,to=max;
    switch(state.chartPreset){
      case 'last7':from=sales.shift(max,-6);break;
      case 'last30':from=sales.shift(max,-29);break;
      case 'month':from=month+'-01';break;
      case 'last_month':var previous=model.addMonths(month,-1);from=previous+'-01';to=model.monthEnd(previous);break;
      case 'year':from=max.slice(0,4)+'-01';break;
      case 'custom':var table=tableRange();from=state.chartFrom||table.from;to=state.chartTo||table.to;break;
      case 'table':return tableRange();
    }
    to=to<min?min:to>max?max:to;
    return {from:from<min?min:from>to?to:from,to:to};
  }
  function chartRange(){
    var range=chartSelection(),month=chartMonth&&monthRange(chartMonth);
    if(!month||month.to<range.from||month.from>range.to)return range;
    return {from:month.from>range.from?month.from:range.from,to:month.to<range.to?month.to:range.to};
  }
  function loadChartUsers(force){
    if(!data)return;
    var range=chartRange(),key=range.from+'|'+range.to+'|'+state.step;
    if(!force&&key===chartReportKey){drawChart();return;}
    chartReportKey=key;chartReport=null;chartError='';chartLoading=true;var id=++chartRequestId;drawChart();
    getReport({from:range.from,to:range.to,step:state.step}).then(function(r){if(id!==chartRequestId)return;if(r.sampled)throw Error('ответ получен с семплированием');chartReport=r;}).catch(function(e){if(id===chartRequestId)chartError=e.name==='AbortError'?'истекло время ожидания':e.message;}).finally(function(){if(id===chartRequestId){chartLoading=false;drawChart();}});
  }
  function leadPeriod(p){return p.leadsPartial?'Лиды за '+dateLabel(p.leadsFrom)+'–'+dateLabel(p.leadsTo):'';}
  function purchaseMetric(id){return ['buyers','payments','avgPrice','medianPrice'].includes(id);}
  function metricCoverage(p,id){
    if(id==='leads')return leadPeriod(p);
    return p.purchasesPartial&&purchaseMetric(id)&&Number.isFinite(p[id])?'Покупки CRM за '+rangeLabel(p.purchasesFrom,p.purchasesTo):'';
  }
  function cells(p){
    return tableMetrics.map(function(id){
      var lead=id==='leads'&&p.leads!==null,purchase=p.purchasesPartial&&purchaseMetric(id)&&Number.isFinite(p[id]);
      var dates=lead&&p.leadsPartial?rangeLabel(p.leadsFrom,p.leadsTo):purchase?rangeLabel(p.purchasesFrom,p.purchasesTo):'';
      var title=lead?(dates?'Лиды за '+dates+'. ':'')+'Лиды CRM: '+format(p.crmLeads,'leads')+' + корзины: '+format(p.baskets,'leads'):
        purchase?'Покупки CRM за '+dates:
        ((id==='leadConversion'||id==='leadToPayingConversion')&&p.leadsPartial|| (id==='payingConversion'||id==='leadToPayingConversion')&&p.purchasesPartial)?'Конверсия недоступна: источники покрывают разные даты':'';
      var dateNote=dates&&(lead||id==='buyers'||id==='payments')?dates.replace(/\.\d{4}/g,''):'';
      return '<td data-metric="'+id+'"'+(['users','buyers','avgPrice'].includes(id)?' class="pm-group-start"':'')+(title?' title="'+escape(title)+'"':'')+'>'+format(p[id],id)+(dateNote?'<small>'+dateNote+'</small>':'')+'</td>';
    }).join('');
  }
  function revealMonthDays(){
    var row=root.querySelector('.pm-month-open'),wrap=row&&row.closest('.pm-table-wrap');if(!wrap)return;
    var left=wrap.scrollLeft;
    wrap.scrollTop+=row.getBoundingClientRect().top-wrap.getBoundingClientRect().top-$('pmTableHead').getBoundingClientRect().height-1;
    wrap.scrollIntoView({block:'nearest',inline:'nearest'});
    wrap.scrollLeft=left;
  }
  function openTableMonth(ym){
    if(!data)return;
    detailMonth=detailMonth===ym?null:ym;
    dayRequestId++;dayReport=null;dayReportKey='';dayError='';dayLoading=false;
    if(state.chartPreset==='table'){
      chartMonth=detailMonth;
      state.step=chartMonth?'day':'month';
      persist();
      loadChartUsers(false);
    }
    draw();
    if(detailMonth){loadDays(false);revealMonthDays();}
  }
  function openChartMonth(ym){
    if(!data)return;
    chartMonth=ym;
    state.step='day';
    persist();
    loadChartUsers(false);
  }
  function closeChartMonth(){
    chartMonth=null;
    state.step='month';
    persist();
    loadChartUsers(false);
  }
  function loadDays(force){
    if(!data||!detailMonth)return;
    var m=monthRange(detailMonth),key=m.from+'|'+m.to;
    if(!force&&key===dayReportKey)return;dayReportKey=key;dayReport=null;dayError='';dayLoading=true;var id=++dayRequestId;draw();
    getReport({from:m.from,to:m.to,step:'day',traffic:true}).then(function(r){if(id!==dayRequestId)return;if(r.sampled)throw Error('ответ получен с семплированием');dayReport=r;}).catch(function(e){if(id===dayRequestId)dayError=e.name==='AbortError'?'истекло время ожидания':e.message;}).finally(function(){if(id===dayRequestId){dayLoading=false;draw();}});
  }
  function withLeads(list){return list.map(function(p){var available=leadData?window.LeadMetrics.availableRangeStats(leadData,p.from,p.to):null,value=available&&available.counts;return model.withConversions(Object.assign({},p,{leads:value?value.leads:null,crmLeads:value?value.crmLeads:null,baskets:value?value.baskets:null,leadsFrom:available?available.from:null,leadsTo:available?available.to:null,leadsPartial:!!(available&&available.partial)}));});}
  function productSeries(range,step,audience){
    return model.withAdeskRevenue(withLeads(model.rangeSeries(data,range.from,range.to,step,audience,true)),revenueData);
  }
  function draw(){
    if(!data)return;bounds();if(detailMonth&&(detailMonth<state.from||detailMonth>state.to)){detailMonth=null;dayRequestId++;dayLoading=false;}
    if(state.chartPreset==='table'&&chartMonth&&(chartMonth<state.from||chartMonth>state.to)){chartMonth=null;state.step='month';}
    var monthly=productSeries(tableRange(),'month',report);
    var daily=detailMonth?productSeries(monthRange(detailMonth),'day',dayReport):[];
    $('pmMeta').textContent='Покупки — CRM по '+dateLabel(data.sourceEnd)+' · выручка — Адеск, сайт СПб + Москва, без B2B · даты по Москве';
    var coverage=revenueData&&revenueData.coverage,msk=coverage&&coverage.siteMsk,spb=coverage&&coverage.siteSpb;
    $('pmRevenueStatus').textContent=msk&&spb?'Выручка Адеска по '+dateLabel(msk.to<spb.to?msk.to:spb.to)+'. За даты вне покрытия — прочерк.':revenueError?'Выручка Адеска недоступна: '+revenueError:'Загружаю выручку сайта из Адеска…';
    $('pmTableBody').innerHTML=monthly.map(function(p){var partial=p.from!==p.month+'-01'||p.to!==model.monthEnd(p.month),opened=detailMonth===p.month;var row='<tr class="pm-month-row'+(opened?' pm-month-open':'')+'"><td><button type="button" class="pm-month-toggle" data-month="'+p.month+'" aria-expanded="'+opened+'"'+(opened?' aria-controls="pmDays"':'')+'><span aria-hidden="true">'+(opened?'▾':'▸')+'</span>'+label(p.month)+'</button>'+(partial?'<small>по '+dateLabel(p.to)+'</small>':'')+'</td>'+cells(p)+'</tr>';
      if(opened){var header=$('pmTableHead').innerHTML.replace('Месяц','День');row+='<tr class="pm-days-row"><td colspan="'+(tableMetrics.length+1)+'"><div id="pmDays" class="pm-days" role="region" aria-label="Дни за '+label(p.month)+'">'+(daily.length?'<table class="pm-table pm-day-table"><colgroup>'+$('pmTableColumns').innerHTML+'</colgroup><thead>'+header+'</thead><tbody>'+daily.map(function(d){return '<tr><td>'+pointLabel(d)+'</td>'+cells(d)+'</tr>';}).join('')+'</tbody></table>':'<p>Дневные данные появятся после обновления показателей.</p>')+'</div></td></tr>';}
      return row;
    }).join('');
    $('pmCoverage').hidden=false;
    $('pmCoverage').textContent=leadLoading?'Загружаю лиды и корзины…':leadError?'Лиды недоступны: '+leadError:leadData?'Лиды = CRM без активаций, спама, дублей и партнёров + все корзины по дате создания. Снимок '+dateLabel(leadData.latestCreated)+' · доступны по '+dateLabel(leadData.coverageEnd)+'. Неполный итог показан с датами; конверсия — только за одинаковый период. За дни вне выгрузки — прочерк.':'Лиды CRM ещё не загружены.';
    var activeReport=detailMonth?dayReport:report,activeLoading=detailMonth?dayLoading:loading,activeError=detailMonth?dayError:error;
    $('pmMetrikaStatus').textContent=activeLoading?'Загружаю пользователей из Яндекс.Метрики…':activeError?'Пользователи и конверсии от аудитории недоступны: '+activeError:activeReport?'Метрика: уникальные посетители '+(detailMonth?'каждого дня':'каждого месяца')+' · обновлено '+new Date(activeReport.generated_at).toLocaleString('ru-RU',{timeZone:'Europe/Moscow'}):'Пользователи и конверсии загружаются отдельно от заказов.';
    var sourcesUnavailable=activeReport&&(!activeReport.trafficStatus||activeReport.trafficStatus==='unavailable');
    if(sourcesUnavailable)$('pmMetrikaStatus').textContent+=' Источники трафика временно недоступны.';
    if(activeReport&&activeReport.trafficStatus==='partial')$('pmMetrikaStatus').textContent+=' За интервалы без данных по источнику — прочерк.';
    $('pmRetry').hidden=!activeError&&!sourcesUnavailable;drawChart();
  }
  function drawChart(){
    if(!data)return;
    var selection=chartSelection(),range=chartRange(),wanted=range.from+'|'+range.to+'|'+state.step,active=chartReportKey===wanted;
    $('pmChartPreset').disabled=false;
    $('pmChartPreset').value=state.chartPreset;
    var limit=closedEnd();
    [['pmChartFrom',selection.from],['pmChartTo',selection.to]].forEach(function(field){
      var input=$(field[0]);input.disabled=false;input.min=data.sourceStart;input.max=limit;input.value=field[1];
    });
    if(window.WowlifeDatePicker)window.WowlifeDatePicker.refresh();
    points=productSeries(range,state.step,active?chartReport:null);
    $('pmStep').value=state.step;
    var stepLabel={day:'по дням',week:'по неделям',month:'по месяцам'}[state.step];
    $('pmBack').hidden=!chartMonth;
    $('pmDetailLabel').textContent=rangeLabel(range.from,range.to)+' · '+stepLabel;
    $('pmDailyRefresh').hidden=!!data.days;
    var message=!active||chartLoading?'Загружаю пользователей для периода графика…':chartError?'Пользователи графика недоступны: '+chartError:state.step==='week'?'Неделя с понедельника по воскресенье. Первая и последняя недели учитываются в границах выбранного периода.':'';
    if(points.some(function(point){return point.payments>0&&point.buyers===null;}))message+=(message?' ':'')+'Уникальные платящие за неполные интервалы появятся после обновления CRM.';
    $('pmChartStatus').hidden=!message;
    $('pmChartStatus').textContent=message;
    $('pmChartRetry').hidden=!active||!chartError;
    chart();
  }
  function showTooltip(i,x){var p=points[i];if(!p)return;var tip=$('pmTooltip');tip.innerHTML='<div class="pm-tip-heading">'+escape(pointLabel(p,true))+'<span>Показатели</span></div>'+metrics.filter(function(m){return state.selected.includes(m.id);}).map(function(m){var coverage=metricCoverage(p,m.id);return '<div class="pm-tip-row"><i style="border-color:'+m.color+'"></i><span>'+m.label+(coverage?'<small>'+coverage+'</small>':'')+'</span><strong>'+format(p[m.id],m.id)+'</strong></div>';}).join('');tip.hidden=false;var w=$('pmChart').clientWidth;tip.style.left=Math.max(8,Math.min(w-tip.offsetWidth-8,x-tip.offsetWidth/2))+'px';tip.style.top='8px';var guide=$('pmGuide');if(guide){guide.setAttribute('x1',String(x));guide.setAttribute('x2',String(x));guide.removeAttribute('hidden');}}
  function chart(){
    var host=$('pmChart'),selected=metrics.filter(function(m){return state.selected.includes(m.id);});
    if(!points.length){host.innerHTML='<div class="pm-chart-empty">Дневные данные появятся после обновления показателей.</div><div id="pmTooltip" class="pm-tooltip" hidden></div>';return;}
    if(!selected.length){host.innerHTML='<div class="pm-chart-empty">Выберите метрики для сравнения.</div><div id="pmTooltip" class="pm-tooltip" hidden></div>';return;}
    var W=Math.max(280,Math.round(host.clientWidth)),H=390,L=W<500?42:64,R=W<500?48:74,T=30,B=45,pw=W-L-R,ph=H-T-B;
    var plotted=selected.map(function(m){var base=points.find(function(p){return p[m.id]!==null&&p[m.id]>0;}),values=points.map(function(p){return state.mode==='index'?(base&&p[m.id]!==null?p[m.id]/base[m.id]*100:null):p[m.id];});return {m:m,values:values,axis:state.mode==='index'?'index':m.unit};});
    // Counts, money and conversion percentages use separate scales.
    var axes=Array.from(new Set(plotted.map(function(s){return s.axis;}))),hasPct=axes.includes('percent')&&axes.length>1;
    if(hasPct&&state.mode==='values'){R+=W<500?22:36;pw=W-L-R;}
    var maxima={};axes.forEach(function(a){var vals=plotted.filter(function(s){return s.axis===a;}).flatMap(function(s){return s.values.filter(function(v){return v!==null;});});var max=Math.max(0,...vals);maxima[a]=(max|| (a==='percent'?.01:1))*1.12;});
    function x(i){return L+(points.length===1?pw/2:i*pw/(points.length-1));}function y(v,a){return T+ph-v/maxima[a]*ph;}
    function short(v){return v>=1000000?(v/1000000).toLocaleString('ru-RU',{maximumFractionDigits:1})+'м':v>=1000?(v/1000).toLocaleString('ru-RU',{maximumFractionDigits:1})+'к':Math.round(v).toLocaleString('ru-RU');}
    var svg='<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Динамика продуктовых метрик">';
    for(var t=0;t<=4;t++){var yy=T+ph-t*ph/4;svg+='<line class="pm-grid" x1="'+L+'" x2="'+(L+pw)+'" y1="'+yy+'" y2="'+yy+'"/>';}
    axes.forEach(function(a,ai){var ax=ai===0?L-8:ai===1?L+pw+8:W-2,anchor=ai===0?'end':ai===1?'start':'end',unit=a==='money'?'₽':a==='percent'?'Конверсия, %':a==='index'?'Индекс':'Количество';svg+='<text x="'+ax+'" y="14" text-anchor="'+anchor+'" style="font-size:10px">'+unit+'</text>';for(var t=0;t<=4;t++){var val=maxima[a]*t/4;svg+='<text x="'+ax+'" y="'+(T+ph-t*ph/4+4)+'" text-anchor="'+anchor+'">'+(a==='percent'?(val*100).toFixed(1):short(val))+'</text>';}});
    var stride=Math.max(1,Math.ceil(points.length/(W<500?4:9)));
    points.forEach(function(p,i){if(i%stride===0||i===points.length-1)svg+='<text '+(state.step==='month'?'class="pm-month-label" data-month="'+p.month+'" tabindex="0" role="button" aria-label="Раскрыть '+label(p.month)+'" ':'')+'x="'+x(i)+'" y="'+(H-13)+'" text-anchor="middle">'+escape(p.step==='week'?new Date(p.from+'T00:00:00Z').toLocaleDateString('ru-RU',{day:'numeric',month:'short',timeZone:'UTC'}):pointLabel(p))+'</text>';});
    plotted.forEach(function(s){var coords=s.values.map(function(v,i){return v===null?null:[x(i),y(v,s.axis)];});var d=window.RevenueDynamics.linePath(coords);svg+='<path class="pm-line" stroke="'+s.m.color+'" d="'+d+'"/>';s.values.forEach(function(v,i){if(v!==null)svg+='<circle cx="'+x(i)+'" cy="'+y(v,s.axis)+'" r="4" fill="var(--surface-1)" stroke="'+s.m.color+'" stroke-width="2.5"/>';});});
    svg+='<line id="pmGuide" class="pm-guide" y1="'+T+'" y2="'+(T+ph)+'" hidden/>';
    points.forEach(function(p,i){var half=points.length>1?pw/(points.length-1)/2:pw/2;svg+='<rect class="pm-hit" data-point="'+i+'" x="'+Math.max(L,x(i)-half)+'" y="'+T+'" width="'+(Math.min(L+pw,x(i)+half)-Math.max(L,x(i)-half))+'" height="'+ph+'" fill="transparent" tabindex="0" role="button" aria-label="'+escape(pointLabel(p,true)+'; '+selected.map(function(m){var coverage=metricCoverage(p,m.id);return m.label+': '+format(p[m.id],m.id)+(coverage?' ('+coverage+')':'');}).join('; '))+'"/>';});
    host.innerHTML=svg+'</svg><div id="pmTooltip" class="pm-tooltip" hidden></div>';
    host.querySelectorAll('.pm-hit').forEach(function(hit){var i=+hit.dataset.point;hit.addEventListener('pointermove',function(e){showTooltip(i,x(i));});hit.addEventListener('focus',function(){showTooltip(i,x(i));});hit.addEventListener('blur',function(){$('pmTooltip').hidden=true;});});
    if(state.step==='month'){host.querySelectorAll('.pm-hit').forEach(function(hit){var ym=points[+hit.dataset.point].month;hit.addEventListener('click',function(){openChartMonth(ym);});hit.addEventListener('keydown',function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();openChartMonth(ym);}});});}
    host.onpointerleave=function(){$('pmTooltip').hidden=true;var guide=$('pmGuide');if(guide)guide.setAttribute('hidden','');};
    $('pmScaleNote').textContent=state.mode==='index'?'Первое ненулевое значение каждой линии = 100. Подсказка показывает исходные значения.':'Пользователи, заказы и лиды — количественная шкала; рубли и конверсии — отдельные шкалы.';
  }
  function loadUsers(force){
    if(!data)return;var range=tableRange(),from=range.from,to=range.to,key=from+'|'+to;
    if(!force&&key===reportKey)return;reportKey=key;report=null;error='';loading=true;var id=++requestId;draw();
    getReport({from:from,to:to,step:'month',traffic:true}).then(function(r){if(id!==requestId)return;if(r.sampled)throw Error('ответ получен с семплированием');report=r;}).catch(function(e){if(id===requestId)error=e.name==='AbortError'?'истекло время ожидания':e.message;}).finally(function(){if(id===requestId){loading=false;draw();}});
  }
  function accept(d){if(!model.valid(d))return;if(data&&(d.sourceEnd<data.sourceEnd||d.sourceEnd===data.sourceEnd&&String(d.generated_at)<String(data.generated_at)&&!(d.days&&!data.days)))return;data=d;if(window.PaymentDistributionUI)window.PaymentDistributionUI.setData(d);if(!root.closest('[data-panel]').hidden){draw();if(started){loadUsers(false);if(detailMonth)loadDays(false);loadChartUsers(false);}}}
  function acceptRevenue(next,live){
    if(!next||next.version!==1||!next.days||!next.coverage||!next.coverage.siteMsk||!next.coverage.siteSpb)return;
    if(revenueLive&&!live)return;
    if(revenueData&&next.asOf<revenueData.asOf)return;
    revenueData=next;revenueLive=!!live;revenueError='';
    if(data&&!root.closest('[data-panel]').hidden)draw();
  }
  window.__productMetricsSetRevenueData=function(next){acceptRevenue(next,true);};
  window.__productMetricsSetData=accept;
  window.__productMetricsRerender=function(){if(!root.closest('[data-panel]').hidden){start();draw();loadUsers(false);if(detailMonth)loadDays(false);loadChartUsers(false);}};
  function loadLeads(){
    if(leadRequest)return leadRequest;
    leadLoading=true;leadError='';
    var controller=new AbortController(),timer=setTimeout(function(){controller.abort();},30000);
    leadRequest=fetch('data/lead-metrics.json',{cache:'no-cache',signal:controller.signal}).then(function(r){if(!r.ok)throw Error('не удалось прочитать выгрузку');return r.json();}).then(function(d){if(!window.LeadMetrics.valid(d)||!d.includesBaskets)throw Error('выгрузка лидов и корзин не прошла проверку итогов');if(leadData&&(d.coverageEnd<leadData.coverageEnd||d.coverageEnd===leadData.coverageEnd&&String(d.generated_at)<String(leadData.generated_at)))throw Error('сервер вернул более старый снимок');leadData=d;return {coverageEnd:d.coverageEnd,generated_at:d.generated_at};}).catch(function(e){leadError=e.message;return null;}).finally(function(){clearTimeout(timer);leadLoading=false;leadRequest=null;if(data&&!root.closest('[data-panel]').hidden)draw();});
    return leadRequest;
  }
  window.__productMetricsRefreshLeads=loadLeads;
  function start(){if(started)return;started=true;loadLeads();
    if(window.__revenueTimelineData)acceptRevenue(window.__revenueTimelineData,true);
    fetch('data/revenue-timeline.json',{cache:'no-cache'}).then(function(r){if(!r.ok)throw Error('не удалось прочитать источник');return r.json();}).then(function(d){acceptRevenue(d,false);}).catch(function(e){revenueError=e.message;if(data&&!root.closest('[data-panel]').hidden)draw();});
    fetch('data/product-metrics.json',{cache:'no-cache'}).then(function(r){if(!r.ok)throw Error('CRM недоступна');return r.json();}).then(accept).catch(function(e){if(!data){$('pmMeta').textContent='Не удалось загрузить показатели CRM. Нажмите «Обновить данные» сверху. '+e.message;if(window.PaymentDistributionUI)window.PaymentDistributionUI.unavailable();}});if(data){draw();loadUsers(false);loadChartUsers(false);}}
  $('pmChecks').innerHTML=metrics.map(function(m){return '<label class="pm-check" style="--pm-color:'+m.color+'"><input type="checkbox" data-metric="'+m.id+'" '+(state.selected.includes(m.id)?'checked':'')+'><span class="pm-dot"></span>'+m.label+'</label>';}).join('');
  $('pmChecks').addEventListener('change',function(e){var id=e.target.dataset.metric;if(!id)return;state.selected=metrics.filter(function(m){return $('pmChecks').querySelector('[data-metric="'+m.id+'"]').checked;}).map(function(m){return m.id;});persist();drawChart();});
  ['pmFrom','pmTo'].forEach(function(id){$(id).addEventListener('change',function(){var ym=this.value.slice(0,7);if(!validMonth(ym))return;state[id==='pmFrom'?'from':'to']=ym;if(state.from>state.to)state[id==='pmFrom'?'to':'from']=ym;$('pmPreset').value='custom';persist();draw();loadUsers(false);loadChartUsers(false);});});
  $('pmPreset').addEventListener('change',function(){if(!data||this.value==='custom')return;var hi=closedEnd().slice(0,7);state.to=hi;if(this.value==='last_month'){state.to=model.addMonths(hi,-1);state.from=state.to;}else state.from=this.value==='12m'?model.addMonths(hi,-11):this.value==='year'?hi.slice(0,4)+'-01':data.sourceStart.slice(0,7);persist();draw();loadUsers(false);loadChartUsers(false);});
  function setChartPeriod(preset,range){
    state.chartPreset=preset;
    if(preset==='custom'){state.chartFrom=range.from;state.chartTo=range.to;}
    if(chartMonth){chartMonth=null;state.step='month';}
    persist();
    loadChartUsers(false);
  }
  $('pmChartPreset').addEventListener('change',function(){if(data)setChartPeriod(this.value,chartSelection());});
  [['pmChartFrom','from','to'],['pmChartTo','to','from']].forEach(function(field){
    $(field[0]).addEventListener('change',function(){
      if(!data||!sales.isoDate(this.value))return;
      var range=chartSelection();
      range[field[1]]=this.value;
      if(range.from>range.to)range[field[2]]=this.value;
      setChartPeriod('custom',range);
    });
  });
  $('pmStep').addEventListener('change',function(){state.step=this.value;persist();loadChartUsers(false);});
  $('pmMode').addEventListener('change',function(){state.mode=this.value;persist();drawChart();});$('pmRetry').addEventListener('click',function(){if(detailMonth)loadDays(true);else loadUsers(true);});
  $('pmChartRetry').addEventListener('click',function(){loadChartUsers(true);});
  $('pmTableBody').addEventListener('click',function(e){var button=e.target.closest('[data-month]');if(button)openTableMonth(button.dataset.month);});
  $('pmChart').addEventListener('click',function(e){var label=e.target.closest('[data-month]');if(label)openChartMonth(label.dataset.month);});
  $('pmChart').addEventListener('keydown',function(e){var label=e.target.closest('[data-month]');if(label&&(e.key==='Enter'||e.key===' ')){e.preventDefault();openChartMonth(label.dataset.month);}});
  $('pmBack').addEventListener('click',closeChartMonth);
  $('pmDailyRefresh').addEventListener('click',function(){var refresh=document.querySelector('.dashboard-update-button');if(refresh&&!refresh.disabled)refresh.click();});
  document.addEventListener('dashboard:tabchange',function(e){if(e.detail.tab==='marketing')window.__productMetricsRerender();});
  if(window.ResizeObserver)new ResizeObserver(function(){if(data&&!root.closest('[data-panel]').hidden)chart();}).observe($('pmChart'));
  if(!root.closest('[data-panel]').hidden)start();
})();
