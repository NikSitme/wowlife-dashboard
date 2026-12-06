import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {createHandler,parseReport,optionsFromUrl,moscowToday} from '../supabase/functions/metrika-users/handler.mjs';
const require=createRequire(import.meta.url),{aligned,client}=require('./metrika-users.js');
const fixed=()=>new Date('2026-11-18T16:49:00Z');
const url=(query='from=2026-11-05&to=2026-11-30&step=week')=>'https://example.test/metrika-users?'+query;
assert.equal(moscowToday(new Date('2026-11-17T21:01:00Z')),'2026-11-18');
assert.equal(optionsFromUrl(new URL(url()),'2026-11-18').through,'2026-11-17');
for(const query of ['from=2026-02-30&to=2026-11-30&step=day','from=2026-11-30&to=2026-11-05&step=month','from=2023-12-31&to=2026-11-30&step=year','from=2026-11-05&to=2026-11-30&step=evil'])assert.equal(optionsFromUrl(new URL(url(query)),'2026-11-18'),null);
const source={sampled:false,sample_share:1,time_intervals:[['2026-11-05','2026-11-08'],['2026-11-09','2026-11-15'],['2026-11-16','2026-11-17']],totals:[[4040,8264,2464]]};
let calls=0;
const handler=createHandler({token:'test-only-placeholder',now:fixed,fetcher:async(input,options)=>{
  calls++;const u=new URL(input);
  assert.equal(u.origin,'https://api-metrika.yandex.net');assert.equal(u.searchParams.get('ids'),'32072156');
  assert.equal(u.searchParams.get('metrics'),'ym:s:users');assert.equal(u.searchParams.get('date2'),'2026-11-17');
  assert.equal(u.searchParams.get('group'),'week');assert.equal(u.searchParams.get('timezone'),'+03:00');assert.equal(u.searchParams.get('accuracy'),'full');
  assert.equal(options.headers.Authorization,'OAuth test-only-placeholder');return Response.json(source);
}});
const request=()=>new Request(url(),{headers:{origin:'https://niksitme.github.io'}});
const response=await handler(request());assert.equal(response.status,200);
const report=await response.json();assert.equal(report.through,'2026-11-17');assert.equal(report.points[1].users,8264);
assert(!JSON.stringify(report).includes('test-only-placeholder'));
await handler(request());assert.equal(calls,1,'Repeated chart queries use the server cache');
const points=[{from:'2026-11-05',to:'2026-11-08'},{from:'2026-11-09',to:'2026-11-15'},{from:'2026-11-16',to:'2026-11-22'},{from:'2026-11-23',to:'2026-11-29'},{from:null,to:null}];
assert.deepEqual(aligned(points,report),[4040,8264,2464,null,null]);
assert.deepEqual(aligned([{from:'2026-11-06',to:'2026-11-08'}],report),[null],'Never invent unique users for a mismatched bucket');
assert.deepEqual(aligned([{from:'2026-11-09',to:'2026-11-15'}],{...report,points:[{from:'2026-11-09',to:'2026-11-15',users:0}]}),[0],'A reported zero remains zero');
assert.deepEqual(aligned(points,null),[null,null,null,null,null]);
assert.equal((await handler(new Request(url(),{headers:{origin:'https://unrelated.test'}}))).status,403);
assert.equal((await handler(new Request(url(),{method:'POST'}))).status,405);
assert.equal((await handler(new Request(url('from=2026-11-05&to=2026-11-30&step=no')))).status,400);
assert.equal((await handler(new Request(url(),{method:'OPTIONS'}))).status,204);
assert.equal((await createHandler({token:'',now:fixed})(request())).status,503);
const future=await(await handler(new Request(url('from=2026-12-01&to=2026-12-31&step=month')))).json();
assert.deepEqual(future.points,[]);assert.equal(calls,1,'Future selections never query Metrika');
const failure=createHandler({token:'x',now:fixed,fetcher:async()=>{throw new Error('Private diagnostic with a credential');}});
assert.deepEqual(await(await failure(request())).json(),{error:'metrika_unavailable'},'No leaked upstream diagnostic or synthetic zeros');
for(const bad of [{...source,sampled:true},{...source,sample_share:.5},{...source,totals:[[1]]},{...source,totals:[[4040,-1,2464]]}])assert.throws(()=>parseReport(bad,optionsFromUrl(new URL(url()),'2026-11-18'),fixed().toISOString()));
let clientCalls=0;
const read=client(async(input,options)=>{clientCalls++;assert(!input.includes('test-only'));assert(options.headers.apikey.startsWith('sb_publishable_'));return Response.json(report);});
const opts={from:'2026-11-05',to:'2026-11-30',step:'week'};
assert.deepEqual(await read(opts),report);await read(opts);assert.equal(clientCalls,1);
const originalNow=Date.now;
try{const later=originalNow()+300001;Date.now=()=>later;await read(opts);assert.equal(clientCalls,2,'Expired audience queries refresh after five minutes');}finally{Date.now=originalNow;}
await assert.rejects(()=>read({...opts,step:'month'}),'Mismatched API range/step must fail');
let retryCalls=0;const retry=client(async()=>{retryCalls++;if(retryCalls===1)throw new Error('offline');return Response.json(report);});
await assert.rejects(()=>retry(opts));await retry(opts);assert.equal(retryCalls,2,'A failed fetch can be retried');
// Period users are exact API aggregations, not sums of daily users.
const monthReport={...report,step:'month',points:[{from:'2026-11-05',to:'2026-11-17',users:14111}]};
assert.deepEqual(aligned([{from:'2026-11-05',to:'2026-11-30'}],monthReport),[14111]);
assert.notEqual(monthReport.points[0].users,4040+8264+2464);

const sourceRows=[
  {dimensions:[{id:'ad'}],metrics:[[3100,6000,2000]]},
  {dimensions:[{id:'organic'}],metrics:[[2600,4700,1600]]},
];
let sourceCalls=0,includeAds=true;
const trafficHandler=createHandler({token:'test-only',now:fixed,fetcher:async input=>{
  const params=new URL(input).searchParams;
  if(!params.has('dimensions'))return Response.json(source);
  sourceCalls++;
  assert.equal(params.get('dimensions'),'ym:s:<attribution>TrafficSource');
  assert.equal(params.get('attribution'),'last');
  assert.deepEqual(JSON.parse(params.get('row_ids')),[['organic'],['ad']]);
  assert.equal(params.get('metrics'),'ym:s:users');
  return Response.json({...source,data:includeAds?sourceRows:sourceRows.slice(1)});
}});
const trafficRequest=(query='from=2026-11-05&to=2026-11-30&step=week&traffic=1')=>new Request(url(query));
const segmented=await(await trafficHandler(trafficRequest())).json();
assert.equal(segmented.trafficStatus,'complete');
assert.deepEqual(segmented.points[0],{from:'2026-11-05',to:'2026-11-08',users:4040,organicUsers:2600,advertisingUsers:3100},'Source audiences can overlap');
await trafficHandler(trafficRequest());
assert.equal(sourceCalls,1,'Source report has its own cache');
assert.equal((await(await trafficHandler(request())).json()).points[0].organicUsers,undefined,'Legacy response is unchanged');
includeAds=false;
const partial=await(await trafficHandler(trafficRequest('from=2026-11-05&to=2026-11-29&step=week&traffic=1'))).json();
assert.equal(partial.trafficStatus,'partial');
assert.equal(partial.points[0].advertisingUsers,undefined,'An absent source row is never a zero');
assert.equal(partial.points[0].organicUsers,2600);
assert.equal((await trafficHandler(trafficRequest('from=2026-11-05&to=2026-11-30&step=week&traffic=ad'))).status,400);
for(const bad of [null,{...source,sampled:true,data:sourceRows},{...source,data:[{...sourceRows[0],metrics:[[3100]]}]}]){
  const unreliable=createHandler({token:'test-only',now:fixed,fetcher:async input=>{
    if(!new URL(input).searchParams.has('dimensions')) return Response.json(source);
    return bad?Response.json(bad):new Response(null,{status:502});
  }});
  const validTotal=await(await unreliable(trafficRequest())).json();
  assert.equal(validTotal.trafficStatus,'unavailable');
  assert.deepEqual(validTotal.points,report.points,'Source issues cannot break overall audience');
}
const readTraffic=client(async input=>{
  const params=new URL(input).searchParams;
  return Response.json(params.has('traffic')?segmented:report);
});
assert.equal((await readTraffic(opts)).trafficStatus,undefined);
assert.equal((await readTraffic({...opts,traffic:true})).trafficStatus,'complete');
const period = createHandler({token:'test-only',now:fixed,fetcher:async input=>{
  const u=new URL(input);
  assert.equal(u.pathname,'/stat/v1/data');
  assert.equal(u.searchParams.has('group'),false);
  return Response.json({sampled:false,sample_share:1,totals:[14111]});
}});
const periodUrl=url('from=2026-11-05&to=2026-11-30&step=period');
const periodReport=await(await period(new Request(periodUrl))).json();
assert.deepEqual(periodReport.points,[{from:'2026-11-05',to:'2026-11-17',users:14111}]);
assert.equal((await period(new Request(periodUrl+'&traffic=1'))).status,400);
console.log('PASS Metrika: exact unique aggregation and clipped buckets, Moscow yesterday, future/missing/zero values, read-only counter, CORS, secret isolation, server/client caching, failure/retry and response validation.');
