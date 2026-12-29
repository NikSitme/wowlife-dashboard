const {read}=require('./partner-debt.js'), assert=require('node:assert/strict');
const sample=[['Сверки · v1'],['2025-01-01','1 000,12',0,1,1,'1001,12',0,0,5,12,1000.12],[],[],
  [1,'X','План','','','','','','1 000,12'],[2,'Y','Проверка','','','','','',0],
  [3,'Z','Согласование','','','','','',1],[4,'Z','Согласование'],[5,'T','Исключено']];
const v=read(sample);
assert.equal(v.totalUnpaid,1001.12);assert.equal(v.unknown,1);assert.equal(v.items.length,3);
for(const [i,j,val] of [[0,0,'Старый долг'],[1,5,55],[1,4,0],[1,8,6],[1,10,0],[4,0,2],[4,8,-10],[4,8,'#REF!'],[6,2,'Прочее'],[1,0,'2050-01-01']]){
  const a=structuredClone(sample);a[i][j]=val;assert.throws(()=>read(a));
}
console.log('13 checks passed');
