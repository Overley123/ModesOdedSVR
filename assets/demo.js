// Deliberately synthetic preview. Never sent to D1, GitHub or any live collector.
export function makeDemo(today,shiftDay){
 const mods=Array.from({length:8},(_,i)=>({user_id:String(9000+i),username:'Demo_Mod_'+String(i+1).padStart(2,'0'),active:i===7?0:1,first_seen:shiftDay(today,-29)+'T12:00:00Z',last_seen:today+'T12:00:00Z',last_mod:shiftDay(today,i===7?-3:0)+'T12:00:00Z'}));
 const daily=[],hourRows=[],period=[],emotes=[],activity=[];
 mods.forEach((m,i)=>{
  let total=0,bans=0,timeouts=0,activeDays=0;
  for(let d=0;d<30;d++){const day=shiftDay(today,d-29),n=(d+i)%6===0?0:Math.round((9-i)*(7+(d*11+i*7)%43));if(i===7&&d>26)continue;const ban=(d+i)%8===0?Math.max(0,4-i%4):0,timeout=(d*3+i)%7===0?8-i:0;
   for(const [kind,v]of [['message',n],['ban',ban],['timeout',timeout]])if(v)daily.push({user_id:m.user_id,day,kind,n:v});total+=n;bans+=ban;timeouts+=timeout;if(n||ban||timeout)activeDays++;
  }
  period.push({user_id:m.user_id,kind:'message',n:total},{user_id:m.user_id,kind:'ban',n:bans},{user_id:m.user_id,kind:'timeout',n:timeouts});emotes.push({user_id:m.user_id,emotes:Math.round(total*.39),emojis:Math.round(total*.075),covered:total});activity.push({user_id:m.user_id,days:activeDays,last_activity:today+'T17:23:00Z'});
  for(let h=0;h<24;h++){hourRows.push({user_id:m.user_id,hour:h,kind:'message',n:Math.round(total*(h>12&&h<22?.075:.018))});}
 });
 const kinds=['category.changed','title.changed','prediction.created','pin.created','poll.created','message.deleted','chat.mode.changed','unban','reward.accepted','host.created'];
 const actions=mods.flatMap((m,i)=>kinds.map((kind,j)=>({user_id:m.user_id,kind,n:Math.max(0,Math.round((8-i)*(1+(j*3+i)%5)/2))})));
 const audit=[];
 function event(kind,i,entity,title,data={},target=null){return {id:'demo-'+kind+'-'+i,user_id:mods[i%7].user_id,actor:mods[i%7].username,kind,ts:shiftDay(today,-(i%7))+'T'+String(10+i%10).padStart(2,'0')+':24:00Z',entity_id:entity,title,target,data,source:'SYNTHETIC PREVIEW'}}
 for(let i=0;i<12;i++){
  audit.push(event('prediction.created',i,'prediction-'+i,'Will the next pack have a rare card?',{outcomes:['Yes','No'],duration:120,status:'open'}));
  audit.push({...event('prediction.resolved',i,'prediction-'+i,'Will the next pack have a rare card?',{outcomes:[{title:'Yes',points:12000,votes:53},{title:'No',points:8500,votes:31}],winner:'Yes',total_points:20500,total_votes:84,status:'resolved'}),ts:shiftDay(today,-(i%7))+'T'+String(10+i%10).padStart(2,'0')+':29:00Z'});
  audit.push(event('pin.created',i,'pin-'+i,null,{message:'Synthetic preview: Welcome to the stream! Enjoy the opening.',message_author:'Demo_Viewer',duration:120,status:'pinned'}));
  audit.push(event('poll.created',i,'poll-'+i,'What should we play next?',{options:['Cards','GTA','Minecraft'],duration:90,status:'open'}));
  audit.push(event('category.changed',i,null,'Just Chatting',{previous:'Minecraft',category:'Just Chatting'}));
  audit.push(event('title.changed',i,null,'Saturday card opening',{previous:'Friday stream',title:'Saturday card opening'}));
  audit.push(event('message.deleted',i,null,null,{message:'Synthetic deleted-message example'},'Demo_Viewer'));
  audit.push(event('chat.mode.changed',i,null,'Slow mode',{mode:'slow',enabled:true,value:5}));
 }
 const moderation=Array.from({length:82},(_,i)=>({id:'demo-ban-'+i,user_id:mods[i%7].user_id,actor:mods[i%7].username,kind:i%3===0?'ban':'timeout',ts:shiftDay(today,-i%25)+'T18:'+String(i%60).padStart(2,'0')+':00Z',target:'Demo_Viewer_'+(i+1),duration:i%3===0?null:300,source:'SYNTHETIC PREVIEW',data:{}}));
 const messages=Array.from({length:35},(_,i)=>({id:'demo-message-'+i,user_id:mods[i%7].user_id,actor:mods[i%7].username,kind:'message',ts:shiftDay(today,-i%25)+'T16:22:00Z',content:i%2?'Synthetic message: That pack was amazing! 🔥':'Synthetic message: Welcome everyone 👋',reply_to:i%4?'Demo_Viewer':null,data:{},source:'SYNTHETIC PREVIEW'}));
 for(const x of audit){if(x.kind.startsWith('prediction.')||x.kind.startsWith('poll.')){const creator=audit.find(e=>e.entity_id===x.entity_id&&e.kind.endsWith('.created'));if(creator){x.created_by=creator.actor;x.creator_user_id=creator.user_id}}}
 return function demoApi(path,p={}){
  const allowed=new Set(mods.filter(m=>(!p.actor||m.user_id===p.actor)&&(p.scope!=='current'||m.active)&&(p.scope!=='former'||!m.active)).map(m=>m.user_id));
  const select=rows=>rows.filter(x=>allowed.has(x.user_id)),dateRow=x=>(!p.from||x.ts.slice(0,10)>=p.from)&&(!p.to||x.ts.slice(0,10)<=p.to);
  if(path==='/api/stats'){
   const days=select(daily).filter(x=>x.day>=p.from&&x.day<=p.to),group=new Map();for(const x of days){const k=x.user_id+':'+x.kind,v=group.get(k)||{user_id:x.user_id,kind:x.kind,n:0};v.n+=x.n;group.set(k,v)}
   const periods=[...group.values()],totals=id=>periods.find(x=>x.user_id===id&&x.kind==='message')?.n||0;
   return {version:5,channel:'odedsvr',today,from:p.from,to:p.to,mods,period:periods,actions:select(actions),emotes:select(emotes).map(x=>({...x,emotes:Math.round(totals(x.user_id)*.39),emojis:Math.round(totals(x.user_id)*.075),covered:totals(x.user_id)})),daily:days,hours:select(hourRows),tokens:[{token:'emoji:🔥',label:'🔥',type:'unicode',n:846},{token:'emoji:😂',label:'😂',type:'unicode',n:627},{token:'emoji:💚',label:'💚',type:'unicode',n:441},{token:'emoji:👋',label:'👋',type:'unicode',n:239},{token:'emoji:🎉',label:'🎉',type:'unicode',n:185},{token:'emoji:👀',label:'👀',type:'unicode',n:112}],activity:select(activity),unattributed:0,relay_enabled:true,meta:{first_event:shiftDay(today,-29)+'T10:00:00Z',last_event:today+'T12:00:00Z',v5_started:shiftDay(today,-29)+'T10:00:00Z'},sources:[{source:'chat.message.sent',last_received:today+'T12:00:00Z'},{source:'moderation.banned',last_received:today+'T12:00:00Z'},{source:'authorized-relay',last_received:today+'T12:00:00Z'}]};
  }
  if(path==='/api/entity')return {events:audit.filter(x=>x.entity_id===p.id).map(x=>({...x,username:x.actor}))};
  let logs=[];
  if(path==='/api/roles')logs=[{id:'demo-role',user_id:mods[7].user_id,username:mods[7].username,kind:'unmod',ts:shiftDay(today,-2)+'T13:00:00Z',previous_mod_seen:shiftDay(today,-3)+'T12:00:00Z',current_active:0}].filter(x=>allowed.has(x.user_id));
  else if(path==='/api/updates')logs=[{id:'demo-update',ts:today+'T13:00:00Z',title:'Synthetic preview stream title',category:'Just Chatting'}];
  else if(p.kind==='message')logs=select(messages).filter(dateRow);
  else if(['moderation','ban','timeout'].includes(p.kind))logs=select(moderation).filter(x=>dateRow(x)&&(p.kind==='moderation'||x.kind===p.kind));
  else logs=select(audit).filter(x=>dateRow(x)&&(p.kind==='all'||(p.kind==='deleted'?['message.deleted','chat.cleared'].includes(x.kind):p.kind==='modes'?x.kind==='chat.mode.changed':p.kind==='other'?['unban','timeout.removed'].includes(x.kind):x.kind.startsWith(p.kind+'.'))));
  if(p.search)logs=logs.filter(x=>[x.actor,x.target,x.title,x.content].join(' ').toLowerCase().includes(p.search.toLowerCase()));logs.sort((a,b)=>b.ts.localeCompare(a.ts));const size=+p.size||25,page=+p.page||0;return {logs:logs.slice(page*size,(page+1)*size),total:logs.length,size,page};
 };
}
