(function(){
  'use strict';
  var model=window.ProductMetrics;
  var root=document.getElementById('paymentDistribution');
  if(!root||!model)return;

  var byId=function(id){return root.querySelector('#payment'+id);};
  var preset=byId('Preset'),fromInput=byId('From'),toInput=byId('To'),step=byId('Step');
  var rows=byId('Rows'),status=byId('Status'),content=byId('Content');
  var number=new Intl.NumberFormat('ru-RU');
  var money=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2});
  var percent=new Intl.NumberFormat('ru-RU',{style:'percent',maximumFractionDigits:1});
  var monthLabel=new Intl.DateTimeFormat('ru-RU',{month:'short',year:'numeric',timeZone:'UTC'});
  var shortDate=new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'short',timeZone:'UTC'});
  var limits=model.paymentLimits.map(function(rubles){return rubles/1000;});
  var labels=['до '+limits[0]].concat(limits.slice(1).map(function(limit,i){return limits[i]+'–'+limit;}),limits[limits.length-1]+'+');
  var data=null,periods=[],total=null,selected=null,mode='share',refreshFinished=false;
  function datePicker(){return window.WowlifeDatePicker;}
  var shift=window.SalesAnalytics.shift;
  var iso=window.RevenueDynamics.isoDate;

  function dateLabel(date){return date.split('-').reverse().join('.');}
  function rangeLabel(range){return dateLabel(range.from)+(range.to===range.from?'':'–'+dateLabel(range.to));}
  function asDate(date){return new Date(date+'T00:00:00Z');}
  function rowLabel(point){
    if(step.value==='year')return point.from.slice(0,4);
    if(step.value==='month')return monthLabel.format(asDate(point.from)).replace(/ г\.$/,'');
    if(step.value==='week')return shortDate.format(asDate(point.from))+' – '+shortDate.format(asDate(point.to))+' '+point.to.slice(0,4);
    return dateLabel(point.from);
  }
  function swatch(i){return '<i class="payment-swatch payment-band-'+i+'" aria-hidden="true"></i>';}
  byId('Legend').innerHTML=labels.map(function(label,i){return '<li>'+swatch(i)+label+'</li>';}).join('');
  byId('Legend').insertAdjacentHTML('afterbegin','<li class="payment-unit">Чек, тыс. ₽</li>');

  function setPreset(value,changeStep){
    var last=data.sourceEnd,first=data.sourceStart;
    if(value==='12m')first=model.addMonths(last.slice(0,7),-11)+'-01';
    if(value==='year')first=last.slice(0,4)+'-01-01';
    if(value==='last_month'){
      var month=model.addMonths(last.slice(0,7),-1);
      first=month+'-01';
      last=model.monthEnd(month);
    }
    if(value==='7d')first=shift(last,-6);
    if(value==='day')first=last;
    fromInput.value=first<data.sourceStart?data.sourceStart:first;
    toInput.value=last<data.sourceStart?data.sourceStart:last;
    if(changeStep)step.value=value==='7d'||value==='day'||value==='last_month'?'day':'month';
  }

  function setData(next){
    var hadData=!!data;
    data=next;
    var ready=model.paymentBandsAvailable(data);
    [preset,fromInput,toInput,step].forEach(function(field){field.disabled=!ready;});
    content.hidden=!ready;
    if(!ready){
      if(refreshFinished)unavailable();
      else status.textContent='Загружаю распределение оплат из CRM…';
      return;
    }
    [fromInput,toInput].forEach(function(field){field.min=data.sourceStart;field.max=data.sourceEnd;});
    if(!hadData||!fromInput.value||preset.value!=='custom')setPreset(preset.value,false);
    else [fromInput,toInput].forEach(function(field){
      if(field.value<data.sourceStart)field.value=data.sourceStart;
      if(field.value>data.sourceEnd)field.value=data.sourceEnd;
    });
    if(datePicker())datePicker().enhance(root);
    render();
  }

  function unavailable(){
    status.textContent='Распределение появится после загрузки заказов CRM. Можно повторить через «Обновить данные».';
  }

  function render(){
    var from=iso(fromInput.value),to=iso(toInput.value);
    if(!from||!to||!model.paymentBandsAvailable(data))return;
    total=model.paymentSummary(data,from,to);
    content.hidden=!total;
    if(!total){
      status.textContent='Выберите даты в пределах выгрузки CRM.';
      return;
    }
    periods=model.paymentSeries(data,from,to,step.value).reverse();
    selected=null;
    if(datePicker())datePicker().refresh();
    status.textContent=rangeLabel(total)+' · Заказов: '+number.format(total.payments)+' · CRM по '+dateLabel(data.sourceEnd);
    drawRows();
    drawDetails();
  }

  function drawRows(){
    var asShare=mode==='share';
    var peak=Math.max(1,...periods.map(function(p){return p.payments;}));
    var scale=10**Math.max(0,Math.floor(Math.log10(peak))-1);
    var tick=Math.ceil(peak/(4*scale))*scale;
    var ticks=asShare?['0%','25%','50%','75%','100%']:[0,tick,2*tick,3*tick,4*tick].map(function(n){return number.format(n);});
    byId('Ticks').innerHTML=ticks.map(function(label){return '<span>'+label+'</span>';}).join('');
    rows.innerHTML=periods.map(function(p,i){
      var denominator=asShare?(p.payments||1):4*tick;
      var stack=p.bands.map(function(b,j){
        if(!b[0])return '';
        var width=100*b[0]/denominator;
        var label=width>=16?(asShare?percent.format(b[0]/p.payments):number.format(b[0])):'';
        return '<span class="payment-segment payment-band-'+j+'" style="width:'+width+'%">'+label+'</span>';
      }).join('');
      var incomplete=(step.value==='month'&&(p.from.slice(8)!=='01'||p.to!==model.monthEnd(p.from.slice(0,7))))||
        (step.value==='year'&&(p.from.slice(5)!=='01-01'||p.to.slice(5)!=='12-31'));
      var date=rowLabel(p)+(incomplete?' <small>'+p.from.slice(8)+'/'+p.from.slice(5,7)+'–'+p.to.slice(8)+'/'+p.to.slice(5,7)+'</small>':'');
      return '<button type="button" class="payment-grid payment-row" data-payment-row="'+i+'" aria-pressed="'+(i===selected)+'" aria-label="'+rangeLabel(p)+', заказов '+p.payments+'" title="'+rangeLabel(p)+'">'+
        '<span class="payment-date">'+date+'</span><span class="payment-track" aria-hidden="true">'+stack+
        '</span><strong class="payment-count">'+number.format(p.payments)+'</strong></button>';
    }).join('');
  }

  function drawDetails(){
    var current=selected===null?total:periods[selected];
    byId('DetailTitle').textContent=selected===null?'Весь диапазон':rangeLabel(current);
    byId('Reset').hidden=selected===null;
    var peak=current.bands.reduce(function(best,band,i,bands){return band[0]>bands[best][0]?i:best;},0);
    var tied=current.bands.filter(function(band){return band[0]===current.bands[peak][0];}).length>1;
    var prefix=peak===labels.length-1?limits[limits.length-1]+' тыс. ₽ и выше':labels[peak]+' тыс. ₽';
    byId('Insight').textContent=current.payments
      ? (tied?number.format(current.payments)+' заказов за период':'Чек '+prefix+' у '+percent.format(current.bands[peak][0]/current.payments)+' заказов')
      : 'За период нет оплаченных заказов';
    byId('DetailsBody').innerHTML=current.bands.map(function(b,i){
      return '<tr><th scope="row">'+swatch(i)+labels[i]+' тыс.</th><td>'+number.format(b[0])+
        '</td><td>'+(current.payments?percent.format(b[0]/current.payments):'—')+'</td><td>'+money.format(b[1]/100)+'</td></tr>';
    }).join('');
    byId('DetailsTotal').innerHTML='<tr><th scope="row">Итого</th><td>'+number.format(current.payments)+'</td><td>'+
      (current.payments?'100%':'—')+'</td><td>'+money.format(current.cents/100)+'</td></tr>';
  }

  preset.addEventListener('change',function(){
    if(preset.value==='custom'){
      (byId('From-display')||fromInput).focus();
      return;
    }
    setPreset(preset.value,true);
    render();
  });
  step.addEventListener('change',render);
  [fromInput,toInput].forEach(function(field){
    field.addEventListener('change',function(){
      if(!fromInput.value||!toInput.value)return;
      if(fromInput.value>toInput.value)(field===fromInput?toInput:fromInput).value=field.value;
      preset.value='custom';
      render();
    });
  });
  function showSelection(index){
    selected=index;
    rows.querySelectorAll('[data-payment-row]').forEach(function(button){
      button.setAttribute('aria-pressed',String(Number(button.dataset.paymentRow)===selected));
    });
    drawDetails();
  }
  rows.addEventListener('click',function(event){
    var button=event.target.closest('[data-payment-row]');
    if(!button)return;
    var index=Number(button.dataset.paymentRow);
    showSelection(selected===index?null:index);
    if(window.matchMedia('(max-width: 980px)').matches)byId('Details').scrollIntoView({block:'nearest'});
  });
  byId('Reset').addEventListener('click',function(){
    var previous=rows.querySelector('[aria-pressed="true"]');
    showSelection(null);
    if(previous)previous.focus();
  });
  root.querySelectorAll('[data-payment-mode]').forEach(function(button){
    button.addEventListener('click',function(){
      mode=button.dataset.paymentMode;
      root.querySelectorAll('[data-payment-mode]').forEach(function(item){item.setAttribute('aria-pressed',String(item===button));});
      drawRows();
    });
  });

  function finishRefresh(){
    refreshFinished=true;
    if(!model.paymentBandsAvailable(data))unavailable();
  }

  window.PaymentDistributionUI={setData:setData,unavailable:unavailable,finishRefresh:finishRefresh};
})();
