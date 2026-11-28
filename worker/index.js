import {AUDIT_KINDS,START_AT,local,shift,validDay,countEmotes,cleanAudit} from './analytics.js';
const CHANNEL='odedsvr';let cachedKey,keyAt=0;
async function publicKey(force=false){
 if(!cachedKey||force||Date.now()-keyAt>3600000){cachedKey=(async()=>{const r=await fetch('https://api.kick.com/public/v1/public-key');if(!r.ok)throw Error('Kick key unavailable');const j=await r.json(),pem=j.data?.public_key||j.public_key;if(!pem)throw Error('Missing public key');const bytes=Uint8Array.from(atob(pem.replace(/-----[^-]+-----|\s/g,'')),c=>c.charCodeAt(0));return crypto.subtle.importKey('spki',bytes,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);})().catch(e=>{cachedKey=null;throw e});keyAt=Date.now()}return cachedKey;
}
function equal(a,b){if(!a||!b||a.length!==b.length)return false;let x=0;for(let i=0;i<a.length;i++)x|=a.charCodeAt(i)^b.charCodeAt(i);return x===0}
const stmt=(env,sql,...args)=>env.DB.prepare(sql).bind(...args);
function health(env,source,ts){return stmt(env,"INSERT INTO source_health(source,last_received,events) VALUES(?,?,1) ON CONFLICT(source) DO UPDATE SET last_received=MAX(last_received,excluded.last_received),events=events+1",source,ts)}
export async function ingestKick(env,type,p,id,stamp){
 if((p.broadcaster?.channel_slug||'').toLowerCase()!==CHANNEL)return {ok:true,ignored:'channel'};
 const received=new Date().toISOString(),tz=env.TIMEZONE||'Asia/Jerusalem',ops=[];
 if(type==='chat.message.sent'||type==='moderation.banned'){
  const chat=type==='chat.message.sent',who=chat?p.sender:p.moderator;
  if(!who?.username||who.user_id==null||String(who.user_id)===String(p.broadcaster.user_id))return {ok:true,ignored:'actor'};
  const uid=String(who.user_id),username=String(who.username),date=chat?p.created_at:p.metadata?.created_at;
  const ts=new Date(Number.isFinite(Date.parse(date))?date:stamp).toISOString();if(ts<START_AT)return {ok:true,ignored:'before collection start'};
  const {day,hour}=local(ts,tz);
  if(chat){
   const badges=who.identity?.badges;if(!Array.isArray(badges))return {ok:true,ignored:'missing badge information'};
   const isMod=badges.some(b=>String(b?.type||'').toLowerCase()==='moderator')?1:0,mid='chat:'+String(p.message_id||id);
   ops.push(stmt(env,'INSERT OR IGNORE INTO observations(id,user_id,username,is_mod,ts,day,hour) SELECT ?,?,?,?,?,?,? WHERE ?=1 OR EXISTS(SELECT 1 FROM mods WHERE user_id=?)',mid,uid,username,isMod,ts,day,hour,isMod,uid));
   if(isMod){
    const counts=countEmotes(p.content,p.emotes);
    ops.push(stmt(env,'INSERT OR IGNORE INTO message_details(id,user_id,ts,day,hour,content,emotes,emojis,reply_to) VALUES(?,?,?,?,?,?,?,?,?)',mid,uid,ts,day,hour,String(p.content||'').slice(0,16000),counts.emotes,counts.emojis,p.replies_to?.sender?.username||null));
    for(const e of counts.rows)ops.push(stmt(env,'INSERT OR IGNORE INTO emote_usage(message_id,user_id,day,token,label,type,count) VALUES(?,?,?,?,?,?,?)',mid,uid,day,e.token,e.label,e.type,e.count));
   }
  }else{
   const expires=p.metadata?.expires_at,kind=expires?'timeout':'ban';
   const duration=kind==='timeout'&&Number.isFinite(Date.parse(expires))?Math.max(0,Math.round((Date.parse(expires)-Date.parse(ts))/1000)):null;
   ops.push(stmt(env,'INSERT OR IGNORE INTO activity(id,user_id,username,kind,ts,day,hour,target,duration) VALUES(?,?,?,?,?,?,?,?,?)','mod:'+id,uid,username,kind,ts,day,hour,p.banned_user?.username||null,duration));
  }
 }else if(type==='livestream.metadata.updated'){
  // Official payload has no moderator identity. Keep snapshots separately; do not guess an editor.
  ops.push(stmt(env,'INSERT OR IGNORE INTO channel_updates(id,ts,title,category) VALUES(?,?,?,?)',id,new Date(stamp).toISOString(),p.metadata?.title||null,p.metadata?.category?.name||null));
 }else if(type==='livestream.status.updated'){
  const ts=new Date(stamp).toISOString();
  ops.push(stmt(env,"INSERT INTO meta(key,value) VALUES('stream_status',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE json_extract(excluded.value,'$.ts')>json_extract(value,'$.ts')",JSON.stringify({ts,is_live:!!p.is_live,title:p.title||'',started_at:p.started_at||null,ended_at:p.ended_at||null})));
 }else return {ok:true,ignored:'event type'};
 // D1 batch limit: chat can contain many unique emoji. Chunk only emote rows; main write is atomic.
 ops.push(stmt(env,"INSERT INTO meta(key,value) VALUES('last_event',?) ON CONFLICT(key) DO UPDATE SET value=MAX(value,excluded.value)",received),stmt(env,"INSERT OR IGNORE INTO meta(key,value) VALUES('first_event',?)",received),health(env,type,received));
 for(let i=0;i<ops.length;i+=80)await env.DB.batch(ops.slice(i,i+80));return {ok:true};
}
export async function ingestAudit(env,inputs){
 const rows=inputs.map(cleanAudit),now=new Date().toISOString(),ops=[];
 for(const e of rows){const {day,hour}=local(e.ts,env.TIMEZONE||'Asia/Jerusalem');ops.push(stmt(env,'INSERT OR IGNORE INTO audit_events(id,user_id,username,kind,ts,day,hour,entity_id,target,title,data,source) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',e.id,e.user_id,e.username,e.kind,e.ts,day,hour,e.entity_id,e.target,e.title,e.data,'authorized-relay'));}
 ops.push(health(env,'authorized-relay',now));await env.DB.batch(ops);return {ok:true,processed:rows.length};
}
function scopeFilter(scope,actor,alias='a'){
 return {sql:(scope==='current'?' AND m.active=1':scope==='former'?' AND m.active=0':'')+(actor?` AND ${alias}.user_id=?`:''),args:actor?[actor]:[]};
}
export default {async fetch(req,env){
 const u=new URL(req.url),cors={'Access-Control-Allow-Origin':env.ALLOWED_ORIGIN||'*','Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Allow-Methods':'GET, OPTIONS','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'},json=(data,status=200)=>Response.json(data,{status,headers:cors});
 try{
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
  if(u.pathname==='/webhook'&&req.method==='POST'){
   const h=req.headers,id=h.get('Kick-Event-Message-Id'),stamp=h.get('Kick-Event-Message-Timestamp'),sig=h.get('Kick-Event-Signature'),type=h.get('Kick-Event-Type');
   if(!id||!stamp||!sig||!Number.isFinite(Date.parse(stamp))||Math.abs(Date.now()-Date.parse(stamp))>15*60000)return json({error:'Invalid webhook headers'},401);
   const raw=await req.text();if(raw.length>1000000)return json({error:'Payload too large'},413);
   let signature;try{signature=Uint8Array.from(atob(sig),c=>c.charCodeAt(0))}catch{return json({error:'Invalid signature'},401)}
   const data=new TextEncoder().encode(`${id}.${stamp}.${raw}`),verify=async force=>crypto.subtle.verify('RSASSA-PKCS1-v1_5',await publicKey(force),signature,data);
   if(!await verify(false)&&!await verify(true))return json({error:'Invalid signature'},401);
   let p;try{p=JSON.parse(raw)}catch{return json({error:'Invalid JSON'},400)}
   return json(await ingestKick(env,type,p,id,stamp));
  }
  if(u.pathname==='/ingest/audit'&&req.method==='POST'){
   if(!env.INGEST_KEY||!equal(req.headers.get('Authorization'),`Bearer ${env.INGEST_KEY}`))return json({error:'Invalid relay key'},401);
   const raw=await req.text();if(raw.length>1000000)return json({error:'Payload too large'},413);
   let body;try{body=JSON.parse(raw)}catch{return json({error:'Invalid JSON'},400)}
   const events=Array.isArray(body)?body:[body];if(!events.length||events.length>50)return json({error:'Send 1–50 events per batch'},400);
   try{return json(await ingestAudit(env,events))}catch(e){if(/SQLITE|D1_/.test(e.message))throw e;return json({error:e.message},400)}
  }
  if(req.method!=='GET')return json({error:'Method not allowed'},405);
  if(!env.READ_KEY||!equal(req.headers.get('Authorization'),`Bearer ${env.READ_KEY}`))return json({error:'Invalid dashboard access key'},401);
  if(u.pathname==='/api/auth')return json({ok:true,channel:CHANNEL,version:5});
  const q=(sql,...args)=>stmt(env,sql,...args),tz=env.TIMEZONE||'Asia/Jerusalem',today=local(Date.now(),tz).day;
  const actor=u.searchParams.get('actor')||'',scope=u.searchParams.get('scope')||'all';
  if(actor&&!/^\d{1,25}$/.test(actor))return json({error:'Invalid user ID'},400);
  if(!['all','current','former'].includes(scope))return json({error:'Invalid moderator scope'},400);
  const from=u.searchParams.get('from')||shift(today,-29),to=u.searchParams.get('to')||today;
  if(!validDay(from)||!validDay(to)||from>to||Date.parse(to)-Date.parse(from)>366*86400000)return json({error:'Choose a valid range of at most 367 days'},400);
  const sf=scopeFilter(scope,actor),args=[from,to,START_AT,...sf.args];
  const base=` FROM activity a JOIN mods m USING(user_id) WHERE a.day BETWEEN ? AND ? AND a.ts>=?${sf.sql}`;
  const audit=` FROM audit_events a JOIN mods m USING(user_id) WHERE a.day BETWEEN ? AND ? AND a.ts>=?${sf.sql}`;
  if(u.pathname==='/api/stats'){
   const detail=` FROM message_details a JOIN mods m USING(user_id) WHERE a.day BETWEEN ? AND ? AND a.ts>=?${sf.sql}`;
   const emote=` FROM emote_usage a JOIN mods m USING(user_id) WHERE a.day BETWEEN ? AND ?${sf.sql}`;
   const results=await env.DB.batch([
    q('SELECT * FROM mods ORDER BY username COLLATE NOCASE'),q('SELECT key,value FROM meta'),q('SELECT * FROM source_health'),
    q('SELECT a.user_id,a.kind,COUNT(*) n'+base+' GROUP BY a.user_id,a.kind',...args),
    q('SELECT a.user_id,a.kind,COUNT(*) n'+audit+' GROUP BY a.user_id,a.kind',...args),
    q('SELECT a.user_id,SUM(a.emotes) emotes,SUM(a.emojis) emojis,COUNT(*) covered'+detail+' GROUP BY a.user_id',...args),
    q('SELECT a.user_id,a.day,a.kind,COUNT(*) n'+base+' GROUP BY a.user_id,a.day,a.kind',...args),
    q('SELECT a.user_id,a.hour,a.kind,COUNT(*) n'+base+' GROUP BY a.user_id,a.hour,a.kind',...args),
    q('SELECT a.token,MAX(a.label) label,a.type,SUM(a.count) n'+emote+' GROUP BY a.token,a.type ORDER BY n DESC LIMIT 50',from,to,...sf.args),
    q('SELECT a.user_id,COUNT(DISTINCT a.day) days,MAX(a.ts) last_activity'+base+' GROUP BY a.user_id',...args),
    q('SELECT COUNT(*) n FROM audit_events a LEFT JOIN mods m USING(user_id) WHERE a.day BETWEEN ? AND ? AND (a.user_id IS NULL OR m.user_id IS NULL)',from,to)
   ]);
   const [mods,meta,sources,period,actions,emotes,daily,hours,tokens,activity,unattributed]=results.map(r=>r.results);
   return json({version:5,channel:CHANNEL,timezone:tz,today,from,to,mods,meta:Object.fromEntries(meta.map(x=>[x.key,x.value])),sources,period,actions,emotes,daily,hours,tokens,activity,unattributed:unattributed[0].n,relay_enabled:!!env.INGEST_KEY});
  }
  const page=Math.max(0,Math.min(100000,Math.floor(Number(u.searchParams.get('page'))||0))),size=Math.max(10,Math.min(100,Math.floor(Number(u.searchParams.get('size'))||25)));
  if(u.pathname==='/api/entity'){
   const id=u.searchParams.get('id');if(!id||id.length>200)return json({error:'Invalid entity ID'},400);
   const r=await q('SELECT a.*,m.username current_name FROM audit_events a LEFT JOIN mods m USING(user_id) WHERE a.entity_id=? ORDER BY a.ts,a.id LIMIT 500',id).all();return json({events:r.results.map(x=>({...x,data:JSON.parse(x.data)}))});
  }
  if(u.pathname==='/api/roles'){
   const f=scopeFilter(scope,actor,'h');
   const b=' FROM role_history h JOIN mods m USING(user_id) WHERE 1=1'+f.sql;
   const [r,c]=await env.DB.batch([q('SELECT h.*,m.active current_active'+b+' ORDER BY h.ts DESC,h.id DESC LIMIT ? OFFSET ?',...f.args,size,page*size),q('SELECT COUNT(*) n'+b,...f.args)]);return json({logs:r.results,total:c.results[0].n,page,size});
  }
  if(u.pathname==='/api/updates'){
   const [r,c]=await env.DB.batch([q('SELECT * FROM channel_updates ORDER BY ts DESC,id DESC LIMIT ? OFFSET ?',size,page*size),q('SELECT COUNT(*) n FROM channel_updates')]);return json({logs:r.results,total:c.results[0].n,page,size});
  }
  if(u.pathname!=='/api/history')return json({error:'Not found'},404);
  const kind=u.searchParams.get('kind')||'moderation',search=(u.searchParams.get('search')||'').slice(0,200);
  const groups={prediction:['prediction.'],poll:['poll.'],pin:['pin.'],category:['category.'],title:['title.'],deleted:['message.deleted','chat.cleared'],modes:['chat.mode.'],reward:['reward.'],host:['host.'],other:['unban','timeout.removed','blocked_term.']};
  let sql,binds;
  if(['moderation','ban','timeout','message'].includes(kind)){
   const k=kind==='moderation'?" AND a.kind IN ('ban','timeout')":' AND a.kind=?';
   sql='SELECT a.id,a.user_id,a.username actor,a.kind,a.ts,a.target,a.duration,NULL entity_id,NULL title,d.content,d.reply_to,NULL data,\'kick-webhook\' source'+base.replace(' WHERE ',' LEFT JOIN message_details d ON a.id=d.id WHERE ')+k;
   binds=[...args,...(kind==='moderation'?[]:[kind])];
  }else if(kind==='all'||groups[kind]){
   let conditions='';const vals=[];
   if(groups[kind]){conditions=' AND ('+groups[kind].map(x=>{vals.push(x);return x.endsWith('.')?'a.kind LIKE ? || \'%\'':'a.kind=?'}).join(' OR ')+')'}
   // Actor-less records stay out of mod leaderboards but remain inspectable in all-scope history.
   const historyAudit=audit.replace('JOIN mods','LEFT JOIN mods')+(scope==='all'&&!actor?'':' AND m.user_id IS NOT NULL');
   sql='SELECT a.id,a.user_id,COALESCE(a.username,\'Unknown actor\') actor,a.kind,a.ts,a.target,NULL duration,a.entity_id,COALESCE(a.title,(SELECT c.title FROM audit_events c WHERE c.entity_id=a.entity_id AND c.title IS NOT NULL ORDER BY c.ts,c.id LIMIT 1)) title,(SELECT c.username FROM audit_events c WHERE c.entity_id=a.entity_id AND c.kind=substr(a.kind,1,instr(a.kind,\'.\')-1)||\'.created\' ORDER BY c.ts,c.id LIMIT 1) created_by,(SELECT c.user_id FROM audit_events c WHERE c.entity_id=a.entity_id AND c.kind=substr(a.kind,1,instr(a.kind,\'.\')-1)||\'.created\' ORDER BY c.ts,c.id LIMIT 1) creator_user_id,NULL content,NULL reply_to,a.data,a.source'+historyAudit+conditions;binds=[...args,...vals];
  }else return json({error:'Invalid history kind'},400);
  if(search){sql='SELECT * FROM ('+sql+') WHERE instr(lower(COALESCE(actor,\'\')||\' \'||COALESCE(target,\'\')||\' \'||COALESCE(title,\'\')||\' \'||COALESCE(content,\'\')),lower(?))>0';binds.push(search)}
  const [r,c]=await env.DB.batch([q('SELECT * FROM ('+sql+') ORDER BY ts DESC,id DESC LIMIT ? OFFSET ?',...binds,size,page*size),q('SELECT COUNT(*) n FROM ('+sql+')',...binds)]);
  return json({logs:r.results.map(x=>({...x,data:x.data?JSON.parse(x.data):{}})),total:c.results[0].n,page,size});
 }catch(e){console.error(e);return json({error:'Server error. Check the Worker logs and apply worker/migrations/0005_analytics.sql if upgrading from v4.'},500)}
}};
