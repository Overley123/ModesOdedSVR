// Node 20+. Set KICK_CLIENT_ID and KICK_CLIENT_SECRET in environment, never commit them.
const {KICK_CLIENT_ID:id,KICK_CLIENT_SECRET:secret}=process.env;
if(!id||!secret)throw Error('Set KICK_CLIENT_ID and KICK_CLIENT_SECRET first.');
const slug='odedsvr';
async function check(r){const j=await r.json();if(!r.ok)throw Error(`${r.status}: ${JSON.stringify(j)}`);return j;}
const token=await check(await fetch('https://id.kick.com/oauth/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'client_credentials',client_id:id,client_secret:secret})}));
const headers={Authorization:`Bearer ${token.access_token}`,'Content-Type':'application/json'};
const base='https://api.kick.com/public/v1';
const channels=await check(await fetch(`${base}/channels?slug=${encodeURIComponent(slug)}`,{headers}));const channel=channels.data?.find(c=>c.slug?.toLowerCase()===slug);if(!channel?.broadcaster_user_id)throw Error('Channel not found');
const broadcaster_user_id=channel.broadcaster_user_id;
const desired=['chat.message.sent','moderation.banned'];
const existing=await check(await fetch(`${base}/events/subscriptions?broadcaster_user_id=${broadcaster_user_id}`,{headers}));
const events=desired.filter(n=>!existing.data?.some(x=>(x.event||x.name)===n&&x.broadcaster_user_id===broadcaster_user_id)).map(name=>({name,version:1}));
if(events.length){const result=await check(await fetch(`${base}/events/subscriptions`,{method:'POST',headers,body:JSON.stringify({broadcaster_user_id,method:'webhook',events})}));console.log(JSON.stringify(result,null,2));if(result.data?.some(x=>x.error))process.exitCode=1;}else console.log('Both subscriptions already present.');
console.log('Channel:',slug,broadcaster_user_id,'— verify delivery in the dashboard after a real event.');
