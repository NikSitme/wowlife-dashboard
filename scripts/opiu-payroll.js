(function(root){
  'use strict';
  // Management classification only. The Adesk source rows/P&L stay unchanged.
  function withCreators(month){
    if (month.creatorPayrollApplied) return month;
    var amount = -(Number((month.rows || {})['Блогеры']) || 0);
    var advertising = (month.indirect_breakdown || []).find(function(x){ return x.name === 'Закупка рекламы'; });
    // If the source itself has moved the article to payroll, do not move it twice.
    var parent = '';
    (month.source_pl || []).some(function(row){
      if (row.label === 'Блогеры') return true;
      if (row.label === 'ФОТ Маркетинга' || row.label === 'Закупка рекламы') parent = row.label;
      return false;
    });
    if (!amount || !advertising || parent === 'ФОТ Маркетинга') return month;
    var personnel = (month.personnel_breakdown || []).map(function(x){ return {name:x.name, value:x.value}; });
    var marketing = personnel.find(function(x){ return x.name === 'ФОТ Маркетинга'; });
    if (!marketing) { marketing = {name:'ФОТ Маркетинга', value:0}; personnel.push(marketing); }
    marketing.value += amount;
    return Object.assign({}, month, {
      creatorPayrollApplied: true,
      personnel_total: (month.personnel_total || 0) + amount,
      indirect_total: (month.indirect_total || 0) - amount,
      personnel_breakdown: personnel,
      indirect_breakdown: month.indirect_breakdown.map(function(x){
        return {name:x.name, value:x.value - (x.name === 'Закупка рекламы' ? amount : 0)};
      })
    });
  }
  function channelPayroll(month){
    var m=withCreators(month), groups=m.personnel_breakdown, revenues=m.revenue_breakdown;
    if(!Array.isArray(groups)||!Array.isArray(revenues)||!Number.isFinite(m.personnel_total))return null;
    function sum(names,items){return items.reduce(function(total,item){return total+(names.indexOf(item.name)>=0?Number(item.value)||0:0);},0);}
    function money(value){return Math.round((value+Number.EPSILON)*100)/100;}
    var care=sum(['ФОТ ОП','Отдел активации'],groups),admins=sum(['ФОТ ОЗ:'],groups);
    var manager=sum(['Отдел м-плейсов'],groups),total=money(m.personnel_total);
    // Office administrators are a separate group, never added to care a second time.
    var careShare=money(care/2),adminShare=money(admins/2),marketplace=money(manager+careShare+adminShare);
    var site=money(total-marketplace);
    var siteRevenue=money(sum(['Wowlife МСК выручка','Wowlife СПБ Выручка'],revenues));
    var marketplaceRevenue=money(sum(['Выручка ВБ  СПБ','Выручка ВБ  МСК','Выручка ОЗОН СПБ','Выручка ОЗОН МСК','Выручка ЯМ СПБ','Выручка ЯМ МСК','Выручка Flowwow_СПБ','Выручка Flowwow_МСК'],revenues));
    return {totalPayroll:total,carePayroll:care,adminPayroll:admins,managerPayroll:manager,careShare:careShare,adminShare:adminShare,
      site:{payroll:site,revenue:siteRevenue,ratio:siteRevenue>0?site/siteRevenue:null},
      marketplaces:{payroll:marketplace,revenue:marketplaceRevenue,ratio:marketplaceRevenue>0?marketplace/marketplaceRevenue:null}};
  }
  var api = {withCreators:withCreators,channelPayroll:channelPayroll};
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.OpiuPayroll = api;
})(typeof window === 'object' ? window : globalThis);
