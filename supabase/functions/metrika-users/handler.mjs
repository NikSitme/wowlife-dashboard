// Only anonymous, aggregated website audience is exposed. OAuth never leaves the server.
const COUNTER = '32072156';
const ORIGIN = 'https://niksitme.github.io';
const DAY = 86400000;
const TRAFFIC_SOURCES = {organic:'organicUsers',ad:'advertisingUsers'};
const iso = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
const day = (date, n) => new Date(Date.parse(date) + n * DAY).toISOString().slice(0,10);
export function moscowToday(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {timeZone:'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(p=>[p.type,p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
export function optionsFromUrl(url, today) {
  const from = url.searchParams.get('from'), to = url.searchParams.get('to'), step = url.searchParams.get('step');
  if (!iso(from) || !iso(to) || from > to || from < '2024-01-01' || (Date.parse(to)-Date.parse(from))/DAY > 3660 || !['day','week','month','year','period'].includes(step)) return null;
  const traffic = url.searchParams.get('traffic');
  if (traffic !== null && (traffic !== '1' || step === 'period')) return null;
  return {from, to, step, through: to < day(today,-1) ? to : day(today,-1), ...(traffic === '1' ? {traffic:true} : {})};
}
export function parseReport(report, options, generatedAt) {
  if (report.sampled || report.sample_share !== undefined && report.sample_share < 1) throw new Error('sampled');
  if (options.step === 'period') {
    const users = report.totals?.[0];
    if (report.sampled !== false || !Number.isSafeInteger(users) || users < 0) throw new Error('invalid_report');
    return {version:1,counter:COUNTER,metric:'ym:s:users',timezone:'Europe/Moscow',scope:'website',step:options.step,from:options.from,to:options.to,through:options.through,generated_at:generatedAt,sampled:false,points:[{from:options.from,to:options.through,users}]};
  }
  const intervals = report.time_intervals, values = report.totals?.[0];
  if (!Array.isArray(intervals) || !Array.isArray(values) || intervals.length !== values.length) throw new Error('invalid_report');
  let last = '';
  const points = intervals.map(([from,to],i)=>{
    const users = values[i];
    if (!iso(from) || !iso(to) || from > to || from < options.from || to > options.through || from <= last || typeof users !== 'number' || !Number.isFinite(users) || users < 0) throw new Error('invalid_report');
    last = to;
    return {from,to,users:Math.round(users)};
  });
  return {version:1,counter:COUNTER,metric:'ym:s:users',timezone:'Europe/Moscow',scope:'website',step:options.step,from:options.from,to:options.to,through:options.through,generated_at:generatedAt,sampled:false,points};
}
function addTraffic(report, sources, options) {
  if (!Array.isArray(sources?.data) || sources.sampled || sources.sample_share !== undefined && sources.sample_share < 1) {
    return {...report,trafficStatus:'unavailable'};
  }
  const bySource = new Map();
  for (const row of sources.data) {
    const field = TRAFFIC_SOURCES[row.dimensions?.[0]?.id];
    if (!Object.values(TRAFFIC_SOURCES).includes(field) || bySource.has(field)) continue;
    // Apply the same period and sampling checks as for the total audience.
    const parsed = parseReport({...sources,totals:row.metrics},options,report.generated_at);
    bySource.set(field,new Map(parsed.points.map(point=>[point.from+'|'+point.to,point.users])));
  }
  const points = report.points.map(point=>{
    const key = point.from+'|'+point.to;
    const next = {...point};
    for (const field of Object.values(TRAFFIC_SOURCES)) {
      const users = bySource.get(field)?.get(key);
      if (users !== undefined && users <= point.users) next[field] = users;
    }
    return next;
  });
  const fields = Object.values(TRAFFIC_SOURCES);
  const status = points.every(point=>fields.every(field=>point[field] !== undefined)) ? 'complete' : 'partial';
  return {...report,trafficStatus:status,points};
}
export function createHandler({token,fetcher=fetch,now=()=>new Date()}) {
  const cache = new Map(), pending = new Map();
  return async request => {
    const origin = request.headers.get('origin');
    const local = /^http:\/\/127\.0\.0\.1:\d+$/.test(origin || '');
    const headers = {'content-type':'application/json; charset=utf-8','cache-control':'no-store','vary':'Origin','access-control-allow-origin':local?origin:ORIGIN,'access-control-allow-headers':'apikey, authorization, content-type','access-control-allow-methods':'GET, OPTIONS'};
    const json = (body,status=200)=>new Response(JSON.stringify(body),{status,headers});
    if (origin && origin !== ORIGIN && !local) return json({error:'origin_not_allowed'},403);
    if (request.method === 'OPTIONS') return new Response(null,{status:204,headers});
    if (request.method !== 'GET') return json({error:'method_not_allowed'},405);
    const at = now(), options = optionsFromUrl(new URL(request.url), moscowToday(at));
    if (!options) return json({error:'invalid_range'},400);
    if (!token) return json({error:'metrika_not_configured'},503);
    if (options.from > options.through) return json({version:1,metric:'ym:s:users',scope:'website',timezone:'Europe/Moscow',...options,generated_at:at.toISOString(),sampled:false,points:[]});
    const key = [options.from,options.to,options.step,options.through,options.traffic?'traffic':'total'].join('|');
    const hit = cache.get(key);
    if (hit && +at-hit.at < 600000) return json(hit.data);
    if (!pending.has(key)) {
      if (pending.size >= 3) return json({error:'busy'},429);
      pending.set(key,(async()=>{
        const params = new URLSearchParams({ids:COUNTER,metrics:'ym:s:users',date1:options.from,date2:options.through,accuracy:'full',timezone:'+03:00'});
        const path = options.step === 'period' ? 'data' : 'data/bytime';
        if (options.step !== 'period') params.set('group',options.step);
        async function upstream(query,timeout) {
          const response = await fetcher(`https://api-metrika.yandex.net/stat/v1/${path}?${query}`,{headers:{Authorization:`OAuth ${token}`},signal:AbortSignal.timeout(timeout)});
          if (!response.ok) throw new Error('upstream_unavailable');
          return response.json();
        }
        const total = upstream(params,90000);
        const sourceParams = new URLSearchParams(params);
        sourceParams.set('dimensions','ym:s:<attribution>TrafficSource');
        sourceParams.set('attribution','last');
        sourceParams.set('row_ids',JSON.stringify(Object.keys(TRAFFIC_SOURCES).map(id=>[id])));
        const [audience,sources] = await Promise.all([total,options.traffic?upstream(sourceParams,15000).catch(()=>null):null]);
        let data = parseReport(audience, options, at.toISOString());
        if (options.traffic) {
          try {data = addTraffic(data,sources,options);}
          catch {data = {...data,trafficStatus:'unavailable'};}
        }
        if (cache.size >= 50) cache.delete(cache.keys().next().value);
        if (data.trafficStatus !== 'unavailable') cache.set(key,{at:+at,data});
        return data;
      })());
    }
    try {return json(await pending.get(key));}
    catch {return json({error:'metrika_unavailable'},502);}
    finally {pending.delete(key);}
  };
}
