(function(){
  'use strict';
  var latest=[],selection={from:0,to:0},bound=false;
  var MONTHS=['янв','фев','мар','апр','май','июн','июл','авг','сен','окт','ноя','дек'];
  function label(m){var d=m.date.split('-');return MONTHS[+d[1]-1]+' '+d[0].slice(2);}
  function money(v){return v.toLocaleString('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2})+' ₽';}
  function percent(r){return r===null?'—':(r*100).toLocaleString('ru-RU',{maximumFractionDigits:2})+'%';}
  function escape(s){return String(s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function render(months,range){
    latest=months;selection=range;
    var toggle=document.getElementById('fotMarketplaceToggle'),wrap=document.getElementById('fotRevenueChart');
    if(!toggle||!wrap)return;
    if(!bound){toggle.addEventListener('change',function(){render(latest,selection);});bound=true;}
    var mp=toggle.checked,key=mp?'marketplaces':'site',channel=mp?'маркетплейсов':'сайта',color=mp?'var(--s2)':'var(--s1)';
    document.getElementById('fotRevenueTitle').textContent='ФОТ к выручке '+channel;
    document.getElementById('fotRevenueMethod').textContent=mp?
      'ФОТ маркетплейсов = менеджер маркетплейсов + 50% ФОТ продаж и активаций + 50% ФОТ офисных администраторов (Алина и Марина). Выручка — Ozon, Wildberries, Яндекс Маркет и Flowwow.':
      'ФОТ сайта = общий ФОТ минус ФОТ маркетплейсов (менеджер + 50% продаж и активаций + 50% офисных администраторов). Выручка — сайт СПб и Москвы, без B2B.';
    var points=months.map(function(m,i){var allocation=window.OpiuPayroll.channelPayroll(m);return {month:m,index:i,allocation:allocation,value:allocation&&allocation[key]};});
    var chosen=points.filter(function(p){return p.index>=range.from&&p.index<=range.to;}),valid=chosen.length&&chosen.every(function(p){return !!p.value;});
    var payroll=0,revenue=0;
    chosen.forEach(function(p){if(p.value){payroll+=p.value.payroll;revenue+=p.value.revenue;}});
    var ratio=valid&&revenue>0?payroll/revenue:null;
    document.getElementById('fotRevenueValue').textContent=percent(ratio);
    var period=chosen.length?label(chosen[0].month)+(chosen.length>1?' — '+label(chosen[chosen.length-1].month):''):'';
    document.getElementById('fotRevenueSummary').textContent=valid?period+' · '+money(payroll)+' ФОТ / '+money(revenue)+' выручки'+(revenue<=0?' · нет положительной выручки для расчёта':''):period+' · нет данных ФОТ или выручки';
    document.getElementById('fotRevenueRows').innerHTML=points.map(function(p){return '<tr><td>'+label(p.month)+'</td><td>'+ (p.value?money(p.value.payroll):'—')+'</td><td>'+(p.value?money(p.value.revenue):'—')+'</td><td>'+(p.value?percent(p.value.ratio):'—')+'</td></tr>';}).join('');
    if(!points.length){wrap.innerHTML='<p class="cap">Нет данных</p>';return;}
    var width=Math.max(wrap.clientWidth||900,640),height=270,left=55,right=22,top=30,bottom=38,plotWidth=width-left-right,plotHeight=height-top-bottom;
    var values=points.filter(function(p){return p.value&&p.value.ratio!==null;}).map(function(p){return p.value.ratio*100;}),lo=Math.min.apply(null,values.concat([0])),hi=Math.max.apply(null,values.concat([1]));
    var step=Math.pow(10,Math.floor(Math.log10(Math.max(hi-lo,1))))/2,min=lo<0?Math.floor(lo/step)*step:0,max=Math.ceil((hi+(hi-lo)*.12)/step)*step;
    function x(i){return left+(points.length>1?i*plotWidth/(points.length-1):plotWidth/2);}
    function y(v){return top+(max-v)/(max-min)*plotHeight;}
    var parts=[];
    for(var s=0;s<=4;s++){
      var value=min+(max-min)*s/4,gy=y(value);
      parts.push('<line x1="'+left+'" x2="'+(width-right)+'" y1="'+gy.toFixed(1)+'" y2="'+gy.toFixed(1)+'" stroke="var(--border)" stroke-dasharray="3 5"/><text x="'+(left-10)+'" y="'+(gy+4).toFixed(1)+'" text-anchor="end" fill="var(--text-secondary)" font-size="11">'+value.toLocaleString('ru-RU',{maximumFractionDigits:1})+'%</text>');
    }
    var path='',inRun=false;
    points.forEach(function(p){if(!p.value||p.value.ratio===null){inRun=false;return;}path+=(inRun?'L':'M')+x(p.index).toFixed(1)+','+y(p.value.ratio*100).toFixed(1)+' ';inRun=true;});
    parts.push('<path d="'+path+'" fill="none" stroke="'+color+'" stroke-opacity=".6" stroke-width="2.5" stroke-linejoin="round"/>');
    var tickEvery=Math.max(1,Math.ceil(points.length/(plotWidth/65))),current=window.SalesAnalytics.today().slice(0,7);
    points.forEach(function(p){
      var i=p.index,selected=i>=range.from&&i<=range.to,cx=x(i),v=p.value;
      if(v&&v.ratio!==null){
        parts.push('<circle cx="'+cx.toFixed(1)+'" cy="'+y(v.ratio*100).toFixed(1)+'" r="'+(selected?5:3.5)+'" fill="var(--surface-1)" stroke="'+color+'" stroke-width="2.5" opacity="'+(selected?1:.5)+'"/>');
        if(selected&&(i%tickEvery===0||i===range.from||i===range.to))parts.push('<text x="'+cx.toFixed(1)+'" y="'+(y(v.ratio*100)-13).toFixed(1)+'" text-anchor="middle" fill="var(--text-primary)" font-size="11" font-weight="600">'+percent(v.ratio)+'</text>');
      }
      if(i%tickEvery===0||i===points.length-1)parts.push('<text x="'+cx.toFixed(1)+'" y="'+(height-12)+'" text-anchor="middle" fill="var(--text-secondary)" font-size="11">'+label(p.month)+'</text>');
    });
    parts.push('<g id="fotRevenueGuide" class="fot-ratio-guide" hidden pointer-events="none">'+
      '<line id="fotRevenueGuideX" y1="'+top+'" y2="'+(height-bottom)+'"/>'+
      '<g id="fotRevenueGuideY"><line id="fotRevenueGuideYLine" x1="'+left+'" x2="'+(width-right)+'"/>'+
      '<rect id="fotRevenueAxisYBox" x="0" width="'+(left-3)+'" height="22" rx="4"/><text id="fotRevenueAxisY" x="'+((left-3)/2)+'" text-anchor="middle"/></g>'+
      '<g id="fotRevenueAxisX"><rect width="72" height="22" rx="4"/><text x="36" y="15" text-anchor="middle" id="fotRevenueAxisMonth"/></g></g>');
    points.forEach(function(p){var half=points.length>1?plotWidth/(points.length-1)/2:plotWidth/2,start=Math.max(left,x(p.index)-half),end=Math.min(width-right,x(p.index)+half),v=p.value;
      parts.push('<rect class="fot-ratio-hit" data-point="'+p.index+'" x="'+start.toFixed(1)+'" y="'+top+'" width="'+(end-start).toFixed(1)+'" height="'+plotHeight+'" fill="transparent" tabindex="0" role="img" aria-label="'+escape(label(p.month)+': '+(v?percent(v.ratio)+'; ФОТ '+money(v.payroll)+'; выручка '+money(v.revenue):'нет данных')+(p.month.date.slice(0,7)===current?'; неполный месяц':''))+'"/>');
    });
    wrap.innerHTML='<svg width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'" role="group" aria-label="Доля ФОТ в выручке '+channel+' по месяцам">'+parts.join('')+'</svg><div id="fotRevenueTooltip" class="pm-tooltip fot-ratio-tooltip" role="tooltip" hidden></div>';
    function node(id){return document.getElementById(id);}
    function hideTooltip(){node('fotRevenueTooltip').hidden=true;node('fotRevenueGuide').setAttribute('hidden','');}
    function showTooltip(i){
      var p=points[i],v=p.value,a=p.allocation,tip=node('fotRevenueTooltip'),cx=x(i);
      tip.innerHTML='<div class="pm-tip-heading">'+label(p.month)+'<span>'+(mp?'Маркетплейсы':'Сайт')+'</span></div>'+
        '<div class="pm-tip-row"><span>Доля ФОТ</span><strong>'+percent(v?v.ratio:null)+'</strong></div>'+
        '<div class="pm-tip-row"><span>ФОТ</span><strong>'+(v?money(v.payroll):'—')+'</strong></div>'+
        '<div class="pm-tip-row"><span>Выручка</span><strong>'+(v?money(v.revenue):'—')+'</strong></div>'+
        (mp&&a?'<div class="fot-ratio-tip-detail">Менеджер: '+money(a.managerPayroll)+'<br>50% заботы: '+money(a.careShare)+'<br>50% администраторов: '+money(a.adminShare)+'</div>':'')+
        (!v||v.ratio===null?'<div class="fot-ratio-tip-detail">'+(v?'Нет положительной выручки для расчёта':'Нет данных для расчёта')+'</div>':'')+
        (p.month.date.slice(0,7)===current?'<div class="fot-ratio-tip-detail">Неполный месяц</div>':'');
      tip.hidden=false;
      var scroll=wrap.scrollLeft||0,tipWidth=tip.offsetWidth,visible=wrap.clientWidth||width;
      var candidate=cx+20;if(candidate+tipWidth>scroll+visible-8)candidate=cx-tipWidth-20;
      tip.style.left=Math.max(scroll+8,Math.min(scroll+visible-tipWidth-8,candidate))+'px';tip.style.top='4px';
      node('fotRevenueGuide').removeAttribute('hidden');
      node('fotRevenueGuideX').setAttribute('x1',cx.toFixed(1));node('fotRevenueGuideX').setAttribute('x2',cx.toFixed(1));
      node('fotRevenueAxisX').setAttribute('transform','translate('+Math.max(left,Math.min(width-right-72,cx-36)).toFixed(1)+','+(height-bottom+8)+')');
      node('fotRevenueAxisMonth').textContent=label(p.month);
      if(v&&v.ratio!==null){var cy=y(v.ratio*100);node('fotRevenueGuideY').removeAttribute('hidden');node('fotRevenueGuideYLine').setAttribute('y1',cy.toFixed(1));node('fotRevenueGuideYLine').setAttribute('y2',cy.toFixed(1));node('fotRevenueAxisYBox').setAttribute('y',(cy-11).toFixed(1));node('fotRevenueAxisY').setAttribute('y',(cy+4).toFixed(1));node('fotRevenueAxisY').textContent=percent(v.ratio);}
      else node('fotRevenueGuideY').setAttribute('hidden','');
    }
    wrap.querySelectorAll('.fot-ratio-hit').forEach(function(hit){var i=+hit.dataset.point;['pointermove','pointerdown','focus'].forEach(function(event){hit.addEventListener(event,function(){showTooltip(i);});});hit.addEventListener('blur',hideTooltip);hit.addEventListener('keydown',function(e){if(e.key==='Escape')hideTooltip();});});
    wrap.onpointerleave=hideTooltip;wrap.onscroll=hideTooltip;
  }
  window.FotRevenueChart={render:render};
})();
