export const COLORS=['#53fc18','#30cbab','#46a5ed','#b391f7','#e5b758','#f279a6'];
export const nf=new Intl.NumberFormat('en-US');
export function node(tag,text,cls){const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e}
// Round, evenly spaced axis ticks. A maximum of 31 fits inside a 0–50 axis.
// Use a tighter 0–50 range for small counts; never display max+1 as the axis cap.
export function niceScale(max){
 max=Math.max(0,Number(max)||0);if(max<=50)return {max:50,step:25,ticks:[0,25,50]};
 const rough=max/4,power=10**Math.floor(Math.log10(rough)),factor=[1,2,2.5,5,10].find(x=>x*power>=rough),step=factor*power,cap=Math.ceil(max/step)*step;
 return {max:cap,step,ticks:Array.from({length:Math.round(cap/step)+1},(_,i)=>i*step)};
}
export function tooltip(target,title,lines){
 const tip=document.getElementById('tooltip');const hide=()=>tip.hidden=true;
 const show=e=>{tip.replaceChildren(node('b',title));for(const l of lines){const row=node('div');const sw=node('i',null,'tip-swatch');sw.style.background=l.color||COLORS[0];row.append(sw,document.createTextNode(l.label+': '+nf.format(l.value)));tip.append(row)}tip.hidden=false;const r=target.getBoundingClientRect(),x=e?.clientX||r.right,y=e?.clientY||r.top;tip.style.left=Math.max(8,Math.min(window.innerWidth-tip.offsetWidth-9,x+13))+'px';tip.style.top=Math.max(8,Math.min(window.innerHeight-tip.offsetHeight-9,y+11))+'px'};
 target.addEventListener('pointermove',show);target.addEventListener('pointerleave',hide);target.addEventListener('focus',show);target.addEventListener('blur',hide);target.addEventListener('click',e=>{if(e.pointerType==='touch')show(e)});
}
export function emptyChart(root,title='No recorded activity',detail='Data will appear as events are collected.') {root.replaceChildren();const e=node('div',null,'empty-chart');e.append(node('strong',title),node('span',detail));root.append(e)}
export function rankChart(root,rows,label,{expanded=false,onActor,audit=false,connected=false}={}){
 const selected=rows.filter(x=>x.score>0).sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name));
 if(!selected.length){emptyChart(root,audit?'No attributed audit events yet':'No recorded activity',audit?(connected?'No attributed actions match this moderator and period.':'Connect an authorized audit source to see who performed these actions.'):'There are no events for the selected moderators and period.');return}
 const list=expanded?selected:selected.slice(0,10),scale=niceScale(Math.max(...list.map(x=>x.score)));root.replaceChildren();const legend=node('div',null,'legend');legend.append(node('i',null,'swatch'),node('span',label));root.append(legend);const plot=node('div',null,'rankplot');
 plot.style.setProperty('--tick-size',100/(scale.ticks.length-1)+'%');
 for(const row of list){const name=node('button',null,'chartname');name.type='button';name.title=row.name;name.textContent=row.name;if(row.token?.startsWith('kick:')){const wrap=node('span',null,'emote-label'),img=node('img');img.src='https://files.kick.com/emotes/'+encodeURIComponent(row.token.slice(5))+'/fullsize';img.alt='';img.loading='lazy';img.addEventListener('error',()=>img.remove());wrap.append(img,node('span',row.name));name.replaceChildren(wrap)}name.addEventListener('click',()=>onActor?.(row.id));const track=node('div',null,'track');track.tabIndex=0;track.style.backgroundSize=(100/(scale.ticks.length-1))+'% 100%';track.setAttribute('aria-label',row.name+', '+label+': '+nf.format(row.score));const bar=node('div',null,'bar');bar.style.width=(row.score/scale.max*100)+'%';track.append(bar);tooltip(track,row.name,[{label,value:row.score}]);track.addEventListener('click',()=>onActor?.(row.id));tooltip(name,row.name,[{label,value:row.score}]);plot.append(name,track)}
 const axis=node('div',null,'rank-axis');for(const tick of scale.ticks)axis.append(node('span',nf.format(tick)));plot.append(axis);root.append(plot);
}
function svgNode(tag,attrs={}){const e=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v]of Object.entries(attrs))e.setAttribute(k,v);return e}
export function lineChart(root,days,series,label='Messages'){
 if(!series.length||!series.some(s=>s.values.some(x=>x>0))){emptyChart(root);return}
 root.replaceChildren();const legend=node('div',null,'linelegend');series.forEach((s,i)=>{const e=node('span'),mark=node('i');mark.style.background=COLORS[i%COLORS.length];e.append(mark,document.createTextNode(s.name));legend.append(e)});root.append(legend);
 const svg=svgNode('svg',{viewBox:'0 0 1000 230',class:'lineplot',role:'img','aria-label':'Daily '+label.toLowerCase()+' per moderator'}),left=58,right=985,top=12,bottom=198,scale=niceScale(Math.max(...series.flatMap(s=>s.values))),x=i=>days.length===1?(left+right)/2:left+i/(days.length-1)*(right-left),y=v=>bottom-v/scale.max*(bottom-top);
 for(const tick of scale.ticks){const yy=y(tick);svg.append(svgNode('line',{x1:left,x2:right,y1:yy,y2:yy,class:'grid'}));const text=svgNode('text',{x:left-9,y:yy+3,'text-anchor':'end'});text.textContent=nf.format(tick);svg.append(text)}
 days.forEach((d,i)=>{if(i===0||i===days.length-1||i%Math.max(1,Math.ceil(days.length/9))===0){const text=svgNode('text',{x:x(i),y:220,'text-anchor':'middle'});text.textContent=d.slice(8)+'.'+d.slice(5,7);svg.append(text)}});
 series.forEach((s,si)=>{const coords=s.values.map((v,i)=>[x(i),y(v)]),color=COLORS[si%COLORS.length];const path=svgNode('polyline',{points:coords.map(p=>p.join(',')).join(' '),stroke:color,class:'series'});svg.append(path);if(series.length===1){const area=svgNode('polygon',{points:[[x(0),bottom],...coords,[x(days.length-1),bottom]].map(p=>p.join(',')).join(' '),fill:color,opacity:'.1'});svg.prepend(area)}coords.forEach((p,i)=>{svg.append(svgNode('circle',{cx:p[0],cy:p[1],r:days.length>90?1.3:2.7,fill:color}));const hit=svgNode('circle',{cx:p[0],cy:p[1],r:6,class:'hit',tabindex:'0','aria-label':`${s.name}, ${days[i]}, ${s.values[i]} ${label}`});tooltip(hit,s.name+' · '+days[i],[{label,value:s.values[i],color}]);svg.append(hit)})});root.append(svg);
}
export function hourChart(root,values,label){
 root.replaceChildren();const legend=node('div',null,'legend');legend.append(node('i',null,'swatch'),node('span',label));const chart=node('div',null,'hour-chart'),scale=niceScale(Math.max(...values));
 scale.ticks.forEach(v=>{const t=node('span',nf.format(v),'hour-y');t.style.top='auto';t.style.bottom=(v/scale.max*100-2)+'%';chart.append(t)});
 values.forEach((v,i)=>{const col=node('div',null,'hourcol'),bar=node('div',null,'hourbar');col.tabIndex=0;col.setAttribute('aria-label',`${i}:00, ${v} ${label}`);bar.style.height=v/scale.max*100+'%';col.append(bar);tooltip(col,String(i).padStart(2,'0')+':00 – '+String(i).padStart(2,'0')+':59',[{label,value:v}]);chart.append(col)});const axis=node('div',null,'hour-axis');for(const t of ['00:00','04:00','08:00','12:00','16:00','20:00','23:00'])axis.append(node('span',t));root.append(legend,chart,axis);
}
export function heatmap(root,days,values){
 root.replaceChildren();const max=Math.max(1,...values),colors=['#2d2d32','#27451e','#33751b','#3eaf19','#53fc18'],dates=node('div',null,'heat-dates');dates.append(node('span',days[0]),node('span',days.at(-1)));root.append(dates);const grid=node('div',null,'heat-grid'),weekday=(new Date(days[0]+'T12:00:00Z').getUTCDay()+6)%7;
 for(let i=0;i<weekday;i++)grid.append(node('div',null,'heat-cell blank'));
 days.forEach((d,i)=>{const c=node('div',null,'heat-cell');c.tabIndex=0;c.setAttribute('aria-label',d+': '+values[i]+' events');c.style.background=colors[values[i]?Math.max(1,Math.ceil(values[i]/max*4)):0];tooltip(c,d,[{label:'Messages + bans/timeouts',value:values[i]}]);grid.append(c)});const legend=node('div',null,'heat-legend');legend.append(node('span','Less'));colors.forEach(color=>{const c=node('i');c.style.background=color;legend.append(c)});legend.append(node('span','More'));root.append(grid,legend);
}
