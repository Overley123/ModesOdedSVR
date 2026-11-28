// Run locally or from a trusted deployment job. Never commit credentials.
const {KICK_CLIENT_ID:clientId,KICK_CLIENT_SECRET:secret,KICK_USER_ACCESS_TOKEN:userToken}=process.env;
if(!userToken&&(!clientId||!secret))throw Error('Set KICK_CLIENT_ID + KICK_CLIENT_SECRET, or an authorized KICK_USER_ACCESS_TOKEN.');
async function check(response){const json=await response.json();if(!response.ok)throw Error(`Kick API returned HTTP ${response.status}: ${json.message||json.error||'request failed'}`);return json}
const accessToken=userToken||(await check(await fetch('https://id.kick.com/oauth/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'client_credentials',client_id:clientId,client_secret:secret})}))).access_token;
const headers={Authorization:`Bearer ${accessToken}`,'Content-Type':'application/json'},base='https://api.kick.com/public/v1',slug='odedsvr';
const channels=await check(await fetch(`${base}/channels?slug=${slug}`,{headers})),channel=channels.data?.find(c=>c.slug?.toLowerCase()===slug);
if(!channel?.broadcaster_user_id)throw Error('Could not find ODEDSVR.');
const broadcaster_user_id=channel.broadcaster_user_id,desired=['chat.message.sent','moderation.banned','livestream.metadata.updated','livestream.status.updated'];
const existing=await check(await fetch(`${base}/events/subscriptions?broadcaster_user_id=${broadcaster_user_id}`,{headers}));
for(const name of desired){
 if(existing.data?.some(x=>(x.event||x.name)===name&&String(x.broadcaster_user_id)===String(broadcaster_user_id))){console.log(name+': already subscribed');continue}
 try{const result=await check(await fetch(`${base}/events/subscriptions`,{method:'POST',headers,body:JSON.stringify({broadcaster_user_id,method:'webhook',events:[{name,version:1}]})}));const errors=result.data?.filter(x=>x.error);if(errors?.length)throw Error(errors.map(x=>x.error).join(', '));console.log(name+': subscription request accepted; verify actual delivery in Connections.');}
 catch(e){process.exitCode=1;console.error(name+': '+e.message)}
}
console.log('Subscriptions do not prove delivery. Generate a real moderator message and confirm it appears.');
