(function(){
  'use strict';
  const groups=['План','Проверка','Согласование'];
  function check(ok){if(!ok)throw Error('Проверьте суммы и номера сверок');}
  function number(value){
    const s=String(value??'').replace(/[\s₽]/g,'').replace(',','.');
    check(/^\d+(\.\d{1,2})?$/.test(s));
    return Number(s);
  }
  function cents(value){return Math.round(number(value)*100);}
  function today(){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow'}).format(new Date());}
  function read(rows){
    const r=rows[1], ids=new Set(), items=[], sums=[0,0,0];
    check(rows[0][0]==='Сверки · v1' && r && /^\d{4}-\d\d-\d\d$/.test(r[0]) && r[0]<=today()
      && new Date(r[0]).toISOString().slice(0,10)===r[0]);
    let unknown=0;
    for(const row of rows.slice(4)){
      const id=String(row[0]??'').trim();
      if(!id)continue;
      check(/^\d+$/.test(id)&&!ids.has(id));
      ids.add(id);
      if(row[2]==='Исключено')continue;
      const i=groups.indexOf(row[2]);
      check(i>=0);
      const amount=String(row[8]??'').trim()===''?null:cents(row[8]);
      if(amount===null)unknown++;
      else sums[i]+=amount;
      if(amount!==0)items.push({id,name:row[1]||'Без партнёра',group:i,created:row[3],due:row[9]||'—',amount});
    }
    const total=sums.reduce((a,b)=>a+b,0);
    check(ids.size>0&&ids.size===number(r[8])&&unknown===number(r[4])&&sums.every((x,i)=>x===cents(r[i+1]))
      &&total===cents(r[5])&&sums[0]+sums[1]===cents(r[10]));
    return {schema:'statements-v1',asOf:r[0],totalUnpaid:total/100,sums,unknown,
      probable:cents(r[6]),extra:cents(r[7]),paid:cents(r[9]),items};
  }
  if(typeof module==='object'&&module.exports){module.exports={read};return;}
  window.PartnerDebt={read};
  const root=document.getElementById('statements'), colors=['#2778cf','#e9a138','#159880'];
  const rub=n=>(n/100).toLocaleString('ru-RU',{maximumFractionDigits:2})+' ₽';
  const escape=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  let data,cached,query='',filter='';
  function render(){
    if(data===undefined)return;
    if(!data){root.innerHTML='<div class="card">Не удалось проверить сверки. Обновите данные и проверьте реестр.</div>';return;}
    const v=data, date=v.asOf.split('-').reverse().join('.');
    root.innerHTML='<section class="card"><h2>Известный остаток по сверкам</h2>'+
      '<p class="cap">'+(cached?'Сохранённая копия · ':'')+'Срез CRM на '+escape(date)+
      (v.asOf!==today()?' · новые сверки и изменения статусов после этой даты не учтены':'')+'</p>'+
      '<div class="sd-value">'+rub(Math.round(v.totalUnpaid*100))+'</div>'+
      '<div class="sd-split">'+v.sums.map((s,i)=>'<span style="flex:'+s+';background:'+colors[i]+'"></span>').join('')+'</div>'+
      '<div class="sd-row">'+['В плане оплат','Проверить','У партнёра на согласовании'].map((name,i)=>
        '<div><span class="sd-dot" style="background:'+colors[i]+'"></span>'+name+'<strong>'+rub(v.sums[i])+'</strong></div>').join('')+'</div>'+
      '<p class="sd-note">В плане и на проверке вместе <b>'+rub(v.sums[0]+v.sums[1])+'</b>. Сверок без суммы <b>'+v.unknown+
      '</b>. Они и активации вне сверок в итог не входят.<br>Зачтено выплат '+rub(v.paid)+
      (v.probable?', включая вероятные совпадения на '+rub(v.probable):'')+'. '+
      (v.extra?'Сверх сумм сверок оплачено '+rub(v.extra)+'. На другие остатки это не влияет.':'')+'</p></section>'+
      '<section class="card"><h2>Открытые остатки по партнёрам</h2><div class="sd-row">'+
      '<input type="search" placeholder="Партнёр или номер сверки" aria-label="Партнёр или номер сверки">'+
      '<select aria-label="Группа сверок"><option value="">Все группы</option>'+
      groups.map((g,i)=>'<option value="'+i+'">'+g+'</option>').join('')+'<option value="unknown">Без суммы</option></select></div>'+
      '<p class="cap" aria-live="polite"></p><div style="overflow:auto"><table><thead><tr><th>Партнёр</th><th>№ сверки</th><th>Создана</th><th>Группа</th><th>Дата по плану</th><th>Остаток</th></tr></thead><tbody></tbody></table></div></section>';
    const input=root.querySelector('input'), select=root.querySelector('select');
    function listing(){
      filter=select.value;query=input.value;
      const q=query.trim().toLowerCase().replace(/^№\s*/,'');
      const matches=v.items.filter(x=>(!filter||(filter==='unknown'?x.amount===null:String(x.group)===filter))&&
        (x.name+' '+x.id).toLowerCase().includes(q)).sort((a,b)=>(b.amount??-1)-(a.amount??-1));
      root.querySelector('section:last-child .cap').textContent='Сверок в выборке '+matches.length+' · известно '+rub(matches.reduce((a,x)=>a+(x.amount||0),0))+' · без суммы '+matches.filter(x=>x.amount===null).length;
      root.querySelector('tbody').innerHTML=matches.map(x=>'<tr>'+[x.name,x.id,x.created,groups[x.group],x.due,x.amount===null?'Без суммы':rub(x.amount)]
        .map(s=>'<td>'+escape(s)+'</td>').join('')+'</tr>').join('')||'<tr><td colspan="6">Сверок по запросу нет</td></tr>';
    }
    input.value=query;select.value=filter;input.oninput=select.onchange=listing;listing();
  }
  const redraw=window.DashboardRuntime.register('kreditorka',render,()=>!root.closest('[data-panel]').hidden);
  window.__kreditorkaSetData=(v,copy)=>{data=v;cached=copy;redraw();};
  window.__kreditorkaRerender=redraw;
  redraw();
})();
