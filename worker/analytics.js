export const AUDIT_KINDS = [
 'prediction.created','prediction.locked','prediction.resolved','prediction.cancelled',
 'poll.created','poll.closed','poll.deleted','pin.created','pin.removed',
 'category.changed','title.changed','message.deleted','chat.cleared',
 'chat.mode.changed','unban','timeout.removed','reward.accepted','reward.rejected',
 'host.created','blocked_term.added','blocked_term.removed'
];
export const START_AT = '2026-11-27T23:38:00.000Z';
export function local(ts,tz='Asia/Jerusalem') {
 const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'}).formatToParts(new Date(ts)).map(p=>[p.type,p.value]));
 return {day:`${p.year}-${p.month}-${p.day}`,hour:+p.hour};
}
export function shift(d,n){const v=new Date(d+'T12:00:00Z');v.setUTCDate(v.getUTCDate()+n);return v.toISOString().slice(0,10)}
export function validDay(s){return /^\d{4}-\d{2}-\d{2}$/.test(s||'') && !isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s}
// Count occurrences, not distinct emote types. Never double count token text + positions.
export function countEmotes(content,emotes=[]) {
 const tokens=new Map();
 for(const m of String(content||'').matchAll(/\[emote:(\d+):([^\]]+)\]/g)) {
  const token='kick:'+m[1],v=tokens.get(token)||{token,label:m[2],type:'kick',count:0};v.count++;tokens.set(token,v);
 }
 for(const e of Array.isArray(emotes)?emotes:[]) {
  if(!/^\d+$/.test(String(e.emote_id)))continue;
  const token='kick:'+e.emote_id,n=Array.isArray(e.positions)?e.positions.length:0;
  if(!tokens.has(token)&&n)tokens.set(token,{token,label:'Emote '+e.emote_id,type:'kick',count:n});
 }
 // Intl.Segmenter keeps flags, skin tones, ZWJ families and keycaps as single emojis.
 const clean=String(content||'').replace(/\[emote:[^\]]+\]/g,'');
 for(const {segment} of new Intl.Segmenter('en',{granularity:'grapheme'}).segment(clean)) {
  if(!/\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(segment))continue;
  const token='emoji:'+segment,v=tokens.get(token)||{token,label:segment,type:'unicode',count:0};v.count++;tokens.set(token,v);
 }
 const rows=[...tokens.values()];return {rows,emotes:rows.filter(x=>x.type==='kick').reduce((s,x)=>s+x.count,0),emojis:rows.filter(x=>x.type==='unicode').reduce((s,x)=>s+x.count,0)};
}
export function cleanAudit(input) {
 if(!input||input.channel!=='odedsvr')throw Error('channel must be odedsvr');
 if(!/^[\w:./-]{1,200}$/.test(input.id||''))throw Error('id must be a stable source event ID');
 if(!AUDIT_KINDS.includes(input.kind))throw Error('Unsupported event kind');
 if(!Number.isFinite(Date.parse(input.ts))||Date.parse(input.ts)>Date.now()+300000)throw Error('Invalid event timestamp');
 if(new Date(input.ts).toISOString()<START_AT)throw Error('Event predates collection start');
 const actor=input.actor;
 if(actor!=null&&(!/^\d{1,25}$/.test(String(actor.user_id))||typeof actor.username!=='string'||!actor.username||actor.username.length>100))throw Error('Actor needs Kick user_id and username');
 if(input.kind.startsWith('prediction.')||input.kind.startsWith('poll.')){if(!input.entity_id)throw Error('Prediction/poll entity_id is required');}
 if(input.entity_id!=null&&(typeof input.entity_id!=='string'||input.entity_id.length>200))throw Error('Invalid entity_id');
 const data=input.data||{};if(!data||typeof data!=='object'||Array.isArray(data)||JSON.stringify(data).length>20000)throw Error('Invalid data (max 20KB)');
 for(const k of ['target','title'])if(input[k]!=null&&(typeof input[k]!=='string'||input[k].length>4000))throw Error('Invalid '+k);
 return {id:'audit:'+input.id,user_id:actor?String(actor.user_id):null,username:actor?.username||null,kind:input.kind,ts:new Date(input.ts).toISOString(),entity_id:input.entity_id||null,target:input.target||null,title:input.title||null,data:JSON.stringify(data)};
}
