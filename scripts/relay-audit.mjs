// Push an authorized audit export or normalized event stream to the cloud collector.
// This transport is NOT a Kick audit-feed adapter: a real authorized source is required.
import {readFile} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {cleanAudit} from '../worker/analytics.js';
const {MODSTATS_WORKER_URL:workerUrl,MODSTATS_INGEST_KEY:key}=process.env;
if(!workerUrl||!key)throw Error('Set MODSTATS_WORKER_URL and MODSTATS_INGEST_KEY. Never use the dashboard READ_KEY here.');
const url=new URL('/ingest/audit',workerUrl);if(url.protocol!=='https:')throw Error('Use the public HTTPS Worker URL.');
async function send(events){events.forEach(cleanAudit);for(let i=0;i<events.length;i+=50){const batch=events.slice(i,i+50);let sent=false;for(let attempt=0;attempt<3;attempt++){try{const r=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(batch),signal:AbortSignal.timeout(20000)});if(r.ok){sent=true;console.log('Accepted '+batch.length+' audit events (stable IDs deduplicate retries).');break}if(r.status<500)throw Object.assign(Error('Collector rejected batch (HTTP '+r.status+'): '+(await r.json()).error),{permanent:true});}catch(e){if(e.permanent||attempt===2)throw e}await new Promise(resolve=>setTimeout(resolve,1000*(attempt+1)))}if(!sent)throw Error('Audit delivery failed after retries. Retain and replay the original source records.')}}
const filename=process.argv[2];
if(filename&&filename!=='--stdin'){
 const raw=await readFile(filename,'utf8');let events;try{const data=JSON.parse(raw);events=Array.isArray(data)?data:[data]}catch{events=raw.split(/\r?\n/).filter(l=>l.trim()).map(l=>JSON.parse(l))}await send(events);
}else{const lines=createInterface({input:process.stdin,crlfDelay:Infinity});for await(const line of lines){if(line.trim())await send([JSON.parse(line)])}}
