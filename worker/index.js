const CHANNEL = 'odedsvr';
const START_AT = '2026-11-27T23:38:00.000Z';
let keyPromise;
function key(){
 if(!keyPromise) keyPromise=(async()=>{const r=await fetch('https://api.kick.com/public/v1/public-key');if(!r.ok)throw Error('Kick key unavailable');const j=await r.json();const pem=j.data?.public_key||j.public_key; if(!pem)throw Error('No public key');const bytes=Uint8Array.from(atob(pem.replace(/-----[^-]+-----|\s/g,'')),c=>c.charCodeAt(0));return crypto.subtle.importKey('spki',bytes,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);})().catch(e=>{keyPromise=undefined;throw e});return keyPromise;
}
function local(ts,tz){const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'}).formatToParts(new Date(ts)).map(p=>[p.type,p.value]));return {day:`${parts.year}-${parts.month}-${parts.day}`,hour:+parts.hour};}
function shift(d,n){const v=new Date(d+'T12:00:00Z');v.setUTCDate(v.getUTCDate()+n);return v.toISOString().slice(0,10)}
function validDay(s){return /^\d{4}-\d{2}-\d{2}$/.test(s||'') && !isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s;}
function equal(a,b){if(!a||!b||a.length!==b.length)return false;let v=0;for(let i=0;i<a.length;i++)v|=a.charCodeAt(i)^b.charCodeAt(i);return v===0;}
export default {async fetch(req,env){const u=new URL(req.url);const cors={'Access-Control-Allow-Origin':env.ALLOWED_ORIGIN||'*','Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Allow-Methods':'GET, OPTIONS','Cache-Control':'no-store'};const json=(data,status=200)=>Response.json(data,{status,headers:cors});const tz=env.TIMEZONE||'Asia/Jerusalem';
 try{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(u.pathname==='/webhook'&&req.method==='POST'){
  const h=req.headers,id=h.get('Kick-Event-Message-Id'),stamp=h.get('Kick-Event-Message-Timestamp'),sig=h.get('Kick-Event-Signature'),type=h.get('Kick-Event-Type');if(!id||!stamp||!sig||!Number.isFinite(Date.parse(stamp))||Math.abs(Date.now()-Date.parse(stamp))>15*60*1000)return json({error:'Invalid webhook headers'},401);
  const raw=await req.text();let signature;try{signature=Uint8Array.from(atob(sig),c=>c.charCodeAt(0));}catch{return json({error:'Invalid signature'},401);}
  if(!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',await key(),signature,new TextEncoder().encode(`${id}.${stamp}.${raw}`)))return json({error:'Invalid signature'},401);
  const p=JSON.parse(raw);if((p.broadcaster?.channel_slug||'').toLowerCase()!==CHANNEL)return json({ok:true,ignored:true});
  if(!['chat.message.sent','moderation.banned'].includes(type))return json({ok:true,ignored:true});
  const received=new Date().toISOString();
  const chat=type==='chat.message.sent',who=chat?p.sender:p.moderator;
  if(!who?.username||who.user_id==null||String(who.user_id)===String(p.broadcaster.user_id))return json({ok:true,ignored:true});
  const uid=String(who.user_id),username=String(who.username),rawTs=chat?p.created_at:p.metadata?.created_at;
  const ts=new Date(Number.isFinite(Date.parse(rawTs))?rawTs:stamp).toISOString();
  if(ts<START_AT)return json({ok:true,ignored:true});
  const {day,hour}=local(ts,tz),ops=[];
  if(chat){
    const badges=who.identity?.badges;
    if(!Array.isArray(badges))return json({ok:true,ignored:'missing badge information'});
    const isMod=badges.some(b=>String(b?.type||'').toLowerCase()==='moderator')?1:0;
    // Do not keep ordinary viewers' messages or identities.
    ops.push(env.DB.prepare('INSERT OR IGNORE INTO observations(id,user_id,username,is_mod,ts,day,hour) SELECT ?,?,?,?,?,?,? WHERE ?=1 OR EXISTS(SELECT 1 FROM mods WHERE user_id=?)').bind('chat:'+String(p.message_id||id),uid,username,isMod,ts,day,hour,isMod,uid));
  }else{
    const expires=p.metadata?.expires_at,kind=expires?'timeout':'ban';
    const duration=kind==='timeout'&&Number.isFinite(Date.parse(expires))?Math.max(0,Math.round((Date.parse(expires)-Date.parse(ts))/1000)):null;
    // Store reported moderation actions even before a chat badge is seen;
    // dashboards attribute them to moderators after badge discovery.
    ops.push(env.DB.prepare('INSERT OR IGNORE INTO activity(id,user_id,username,kind,ts,day,hour,target,duration) VALUES(?,?,?,?,?,?,?,?,?)').bind('mod:'+id,uid,username,kind,ts,day,hour,p.banned_user?.username||null,duration));
  }
  ops.push(env.DB.prepare("INSERT INTO meta(key,value) VALUES('last_event',?) ON CONFLICT(key) DO UPDATE SET value=MAX(value,excluded.value)").bind(received),env.DB.prepare("INSERT OR IGNORE INTO meta(key,value) VALUES('first_event',?)").bind(received));
  await env.DB.batch(ops);return json({ok:true});
 }
 if(req.method!=='GET')return json({error:'Method not allowed'},405);
 if(!env.READ_KEY||!equal(req.headers.get('Authorization'),`Bearer ${env.READ_KEY}`))return json({error:'Invalid dashboard access key'},401);
 if(u.pathname==='/api/auth')return json({ok:true,channel:CHANNEL});
 const q=(sql,...args)=>env.DB.prepare(sql).bind(...args);
 const actor=u.searchParams.get('actor')||'';
 if(actor&&!/^\d{1,25}$/.test(actor))return json({error:'Invalid user ID'},400);
 const page=Math.max(0,Math.min(100000,Math.floor(Number(u.searchParams.get('page'))||0)));
 if(u.pathname==='/api/roles'){
  const [rows,count]=await env.DB.batch([q('SELECT h.*,m.active current_active,m.username current_name FROM role_history h JOIN mods m USING(user_id) ORDER BY h.ts DESC,h.id DESC LIMIT 50 OFFSET ?',page*50),q('SELECT COUNT(*) n FROM role_history')]);
  return json({logs:rows.results,total:count.results[0].n,page});
 }
 if(u.pathname==='/api/history'){
 const kind=u.searchParams.get('kind')||'moderation';
 if(!['moderation','ban','timeout','message'].includes(kind))return json({error:'Invalid history filter'},400);
 const filter='a.ts >= ? AND '+(kind==='moderation'?"a.kind IN ('ban','timeout')":'a.kind=?')+(actor?' AND a.user_id=?':'');
 const args=[START_AT,...(kind==='moderation'?[]:[kind]),...(actor?[actor]:[])];
 const base=' FROM activity a JOIN mods m USING(user_id) WHERE '+filter;
 const [rows,count]=await env.DB.batch([q('SELECT a.username actor,a.kind,a.ts,a.target,a.duration'+base+' ORDER BY a.ts DESC,a.id DESC LIMIT 50 OFFSET ?',...args,page*50),q('SELECT COUNT(*) n'+base,...args)]);
 return json({logs:rows.results,total:count.results[0].n,page});
 }
 if(u.pathname!=='/api/stats')return json({error:'Not found'},404);
 const today=local(Date.now(),tz).day,week=shift(today,-6),from=u.searchParams.get('from')||week,to=u.searchParams.get('to')||today;
 if(!validDay(from)||!validDay(to)||from>to||Date.parse(to)-Date.parse(from)>366*86400000)return json({error:'Invalid date range (max 367 days)'},400);
 const month=u.searchParams.get('month')||today.slice(0,7);if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||!validDay(month+'-01'))return json({error:'Invalid month'},400);
 const nextMonth=new Date(month+'-01T12:00:00Z');nextMonth.setUTCMonth(nextMonth.getUTCMonth()+1);const monthEnd=shift(nextMonth.toISOString().slice(0,10),-1);
 const [summary,period,hours,monthly,meta,mods]=await env.DB.batch([
 q("SELECT user_id,SUM(CASE WHEN day=? THEN 1 ELSE 0 END) today,COUNT(*) week FROM activity WHERE day BETWEEN ? AND ? AND ts>=? AND kind='message' GROUP BY user_id",today,week,today,START_AT),
 q("SELECT user_id,kind,COUNT(*) n FROM activity WHERE day BETWEEN ? AND ? AND ts>=? AND kind='message' GROUP BY user_id,kind",from,to,START_AT),
 q("SELECT hour,kind,COUNT(*) n FROM activity WHERE day BETWEEN ? AND ? AND ts>=? AND kind='message'"+(actor?' AND user_id=?':'')+' GROUP BY hour,kind',from,to,START_AT,...(actor?[actor]:[])),
 q("SELECT a.user_id,a.kind,COUNT(*) n FROM activity a JOIN mods m USING(user_id) WHERE a.day BETWEEN ? AND ? AND a.ts>=? AND a.kind IN ('ban','timeout') GROUP BY a.user_id,a.kind",month+'-01',monthEnd,START_AT),
 q('SELECT key,value FROM meta'),q('SELECT * FROM mods ORDER BY username COLLATE NOCASE')]);
 return json({version:2,channel:CHANNEL,timezone:tz,today,mods:mods.results,summary:summary.results,period:period.results,hours:hours.results,monthly:monthly.results,month,meta:Object.fromEntries(meta.results.map(x=>[x.key,x.value]))});
 }catch(e){console.error(e);return json({error:'Server error; check Worker logs'},500)}
}};
