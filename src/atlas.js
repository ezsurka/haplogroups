'use strict';
const $=id=>document.getElementById(id);
const {data,sources,groups}=atlas;
const escapeHtml=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const icon=id=>'<svg aria-hidden="true"><use href="#'+id+'"/></svg>';
const fmt=x=>x.toLocaleString('en-GB');
const pct=x=>x>0&&x<.05?'<0.1%':(x===0||x===100?x:x.toFixed(1))+'%';
const typ={y:'Y-DNA',m:'mtDNA'};
const scopes=atlas.levels;
const levelLabels={all:'All levels',sub:'All subnational',...scopes};
const matchesLevel=(d,k)=>k==='all'||(k==='sub'?d.scope!=='b':d.level===k);
function filterByLevel(eligible){
 const menu=$('level'),level=menu.value||'all';
 const counts=Object.entries(levelLabels).map(([k,label])=>{
  const n=eligible.reduce((count,d)=>count+Number(matchesLevel(d,k)),0);
  return new Option(label+' · '+fmt(n),k,false,k===level);
 });
 menu.replaceChildren(...counts);
 menu.value=level;
 return eligible.filter(d=>matchesLevel(d,level));
}

const areaLabel=d=>d.area===d.country?d.area:d.country+' · '+d.area;
const locLabel=d=>(d.area===d.country?'':d.country+' · ')+scopes[d.level];
const groupInfo=(t,g)=>groups[t].flatMap(x=>x[1]).find(x=>x[0]===g);
const detailsText=d=>d.pop&&d.pop!==d.area&&d.pop!==d.country?d.pop:'';
let line='y',g='blend',current,active=[],nearby=[],hover=null,last={y:'R1b',m:'H'},activeName='',mapmarks=[],order=[],promoted=null,clicked=null,restoreTarget=null;
const color=d3.scaleLinear()
 .domain([0,5,10,25,40,55,70,85,100])
 .range(['#fff9c9','#ffe38b','#ffd06a','#faa34e','#ed703a','#d14532','#aa233d','#771840','#421534']).clamp(true);
const sv=v=>color(v);
const tiles=atlas.tiles;
// Fit all published footprints, irrespective of the selected lineage or level.
const atlasExtent=[
 Math.min(...tiles.map(t=>t.b[0])),Math.min(...tiles.map(t=>t.b[1])),
 Math.max(...tiles.map(t=>t.b[2])),Math.max(...tiles.map(t=>t.b[3]))
];
const tileOf=d=>tiles[d.tile];
const anchor=d=>tileOf(d).at;
const sameArea=(a,b)=>a.tile===b.tile||tileOf(a).over.includes(b.tile);
const precedence=(a,b)=>tileOf(b).a-tileOf(a).a||Number(b.proxy)-Number(a.proxy)||a.n-b.n||b.ref.localeCompare(a.ref);
const hitCtx=document.createElement('canvas').getContext('2d');
for(const t of tiles){
 const path=new Path2D();
 for(const ring of t.rings){
  let x=0,y=0;
  for(let i=0;i<ring.length;i+=2){
   x+=ring[i];y+=ring[i+1];
   if(i)path.lineTo(x/10,y/10);else path.moveTo(x/10,y/10);
  }
  path.closePath();
 }
 t.path=path;
}
const contains=(d,x,y)=>{
 const t=tileOf(d),[a,b,c,e]=t.b;
 return x>=a&&x<=c&&y>=b&&y<=e&&hitCtx.isPointInPath(t.path,x,y,'evenodd');
};
const waterPaths=geography.lakes.map(r=>{
 const path=new Path2D();let x=0,y=0;
 for(let i=4;i<r.length;i+=2){
  x+=r[i];y+=r[i+1];
  if(i===4)path.moveTo(x/10,y/10);else path.lineTo(x/10,y/10);
 }
 path.closePath();return {b:r.slice(0,4).map(v=>v/10),path};
});
const inWater=(x,y)=>waterPaths.some(({b,path})=>x>=b[0]&&y>=b[1]&&x<=b[2]&&y<=b[3]&&hitCtx.isPointInPath(path,x,y));
const atXY=(x,y)=>order.findLast(d=>contains(d,x,y));
const extentType=d=>d.proxy?'Approximate area':'Named area';
function setOrder(d,raise){
 const sorted=active.slice().sort(precedence);
 const above=sorted.slice(sorted.indexOf(d)+1).filter(a=>sameArea(d,a));
 promoted=raise&&above.length?d:null;
 $('restore').hidden=!promoted;
 if(promoted){sorted.splice(sorted.indexOf(d),1);sorted.push(d)}
 const seen=new Set();
 order=sorted.reverse().filter(a=>{if(seen.has(a.tile))return false;seen.add(a.tile);return true}).reverse();
 orderKey=line+g+'|'+order.map(d=>d.ref).join(';');
}
function resetTiles(){
 const d=promoted,previous=restoreTarget;
 if(!d)return;
 setOrder(d,false);
 const useLast=previous&&order.includes(previous)&&sameArea(previous,d);
 const target=useLast?previous:(atXY(...anchor(d))||order.findLast(a=>sameArea(a,d))||order.at(-1));
 choose(target);
 if(!visible(target)&&z.k>1.01)fly(target,z.k);
}
$('restore').onclick=resetTiles;
function otherSamples(where){
 return active.filter(a=>a===current||contains(a,...where)).sort((a,b)=>precedence(b,a));
}
let variants=[],orderKey='';
function showVariants(){
 $('modalTitle').textContent='Overlapping samples';
 $('methods').innerHTML='<p>These study areas cover the same map location. Select a sample to see its full area. Use “Restore local tiles” to return to the most detailed view.</p><div class="variants"></div>';
 const host=$('methods').querySelector('.variants');
 for(const d of variants){
  const btn=document.createElement('button');
  btn.classList.toggle('current',d===current);
  btn.innerHTML='<span>'+escapeHtml(areaLabel(d))+'<small>'+scopes[d.level]+' · '+escapeHtml(sources[d.source].cite)+' · n = '+fmt(d.n)+(d.proxy?' · Approximate area':'')+'</small></span><b>'+escapeHtml(caption(d))+'</b>';
  btn.onclick=()=>{$('modal').close();inspect(d,true)};
  host.append(btn);
 }
 if(!$('modal').open)$('modal').showModal();$('modal').scrollTop=0;
}
$('alternatives').onclick=showVariants;
const num=(n,s)=>fmt(n)+' '+s+(n===1?'':'s');
const dist=(a,b)=>6371*d3.geoDistance([a.lon,a.lat],[b.lon,b.lat]);
function sectors(d,split){
 // Marker panels may report overlapping parents and descendants. Only the
 // selected frequency and its complement form a partition of this sample.
 if(!d.mix){
  const rt=mainOf(g),v=d.p[g];
  return [
   {rt,k:g,label:groupName(g),v,fill:palette[line][rt]||'#14585a'},
   {rt:'other',k:'other',label:'Rest of sample',v:100-v,fill:palette[line].other}
  ];
 }
 const {ranked}=viewStats.get(d),items=[];
 for(const [rt,v]of ranked){
  const base=palette[line][rt],rows=split&&d.parts?.[rt];
  if(!rows){items.push({rt,k:rt,label:rootLabel(rt)+(d.partial?.[rt]?'*':''),v,fill:base});continue}
  const ordered=rows.slice().sort((a,b)=>b[1]-a[1]||a[2]-b[2]);
  ordered.forEach(([k,share,residual],i)=>{
   const count=Math.ceil((ordered.length-(i%2))/2);
   const step=count>1?Math.floor(i/2)/(count-1):.38;
   const dark=i%2===1;
   const fill=d3.interpolateRgb(base,dark?'#101829':'#fffdf9')(dark?.20+.30*step:.24+.36*step);
   const label=groupName(k)+(residual?' · rest':'');
   items.push({rt,k,label,v:share,fill,residual});
  });
 }
 if(d.mix.other)items.push({k:'other',rt:'other',label:'Other',v:d.mix.other,fill:palette[line].other});
 return items;
}
function pie(items,mini=false,roots=null){
 const arcs=rows=>d3.pie().sort(null).value(a=>a.v)(rows);
 const band=d3.arc().innerRadius(roots?67:0).outerRadius(108);
 const center=d3.arc().innerRadius(0).outerRadius(66);
 const title=a=>'<title>'+escapeHtml(a.data.label+' · '+pct(a.data.v))+'</title>';
 const centerArcs=roots?arcs(roots):[];
 const mid=centerArcs.map(a=>'<path data-root="'+a.data.rt+'" d="'+center(a)+'" fill="'+a.data.fill+'" stroke="#fffefa" stroke-width="'+Math.min(1.2,(a.endAngle-a.startAngle)*12)+'">'+title(a)+'</path>').join('');
 const wedges=arcs(items).map((a,i)=>'<path data-index="'+i+'" d="'+band(a)+'" fill="'+a.data.fill+'" stroke="#fffefa" stroke-width="'+(mini?2:Math.min(1.4,(a.endAngle-a.startAngle)*19))+'">'+title(a)+'</path>').join('');
 const labels=centerArcs.map(a=>{
  const one=centerArcs.length===1;
  if(!one&&(a.endAngle-a.startAngle<.52||a.data.rt==='other'))return '';
  const angle=(a.startAngle+a.endAngle)/2,x=one?0:44*Math.sin(angle),y=one?0:-44*Math.cos(angle);
  const c=d3.rgb(a.data.fill),ink=.299*c.r+.587*c.g+.114*c.b<145?'#fff':'#102938';
  const label=a.data.rt.endsWith('u')?a.data.rt[0]+'?':a.data.rt;
  return '<text x="'+x+'" y="'+y+'" dy=".34em" text-anchor="middle" fill="'+ink+'" font-size="'+(one?18:10)+'" font-weight="600">'+escapeHtml(label)+'</text>';
 }).join('');
 const desc=roots?'Main groups in the center. Tinted outer slices show the branches.':'Pie chart of sample composition.';
 return '<svg class="pie'+(mini?' thumbnail':'')+'" viewBox="-112 -112 224 224" '+(mini?'aria-hidden="true"':'role="img" aria-label="'+desc+' The values are listed below."')+'>'+mid+wedges+labels+'</svg>';
}
function miniPanel(d){
 $('value').innerHTML='<button id="openChart">'+pie(sectors(d,false),true)+'<span><b>'+escapeHtml(caption(d))+'</b><small>n = '+fmt(d.n)+'</small></span><strong>View pie '+icon('link')+'</strong></button>';
 $('openChart').onclick=()=>composition(d);
}
function inspect(d,pan=false,where=null){
 if(!d)return;
 choose(d,pan,where);
 composition(d);
}
function composition(d){
 const h=escapeHtml,s=sources[d.source],partial=Object.entries(d.partial||{}).filter(([rt])=>d.mix?.[rt]);
 const canSplit=!!d.mix&&(!!d.parts||Object.keys(d.p).some(k=>k in atlas.parents[line]));
 $('modalTitle').textContent='Sample composition';
 const note=(d.source==='yFI'?'Volunteer sample with some predicted assignments. ':'')+(d.n<50?'Small sample. One observation represents '+(100/d.n).toFixed(1)+' percentage points. ':'')+(d.warning||'');
 const mapped=overview()?'':' · <b class="mappedShare">'+h(groupName(g))+' '+h(pct(d.p[g]))+'</b>';
 $('methods').innerHTML='<div class="profilehead"><div><h3>'+h(d.area)+'</h3><span>'+h(locLabel(d))+' · '+typ[line]+' · n = '+fmt(d.n)+mapped+'</span></div>'+
 (canSplit?'<div class="pieswitch" role="group" aria-label="Pie detail"><button id="rootsOnly" aria-pressed="true">Roots</button><button id="splitPie" aria-pressed="false">Branches</button></div>':'<div class="noSplit">'+(d.mix?'Main groups only':'Selected frequency only')+'</div>')+'</div>'+
 (note?'<p class="tiny">'+h(note)+'</p>':'')+
 '<div id="focusbar" hidden><label for="focusGroup">Focus on</label><select id="focusGroup"></select><span>Group in center · branches outside</span></div><div class="graph"><div class="wheel"><div id="sectors"></div><div id="readout"></div></div><div class="sliceBox"><div class="columnHeads" hidden><span>Group / branch</span><span>Of group</span><span>Of sample</span></div><div id="slices" tabindex="0" role="list" aria-label="Shares of the full sample"></div><button id="tall" hidden></button></div></div>'+
 '<div id="inclusive"></div><div class="chartnotes"><div id="chartGuide"></div>'+
 (partial.length?'<div><b>* Measured branches only.</b> '+partial.map(([rt,ks])=>h(rootLabel(rt))+' includes '+ks.map(k=>h(groupName(k))).join(', ')+'.').join(' ')+'</div>':'')+
 (d.mix?.other?'<div>Other includes unresolved calls, groups outside this panel and small rounding differences.</div>':'')+
 (d.rounded?'<div>The reported total slightly exceeds 100% due to rounding. Chart shares are adjusted proportionally.</div>':'')+
 (d.proxy?'<div>Approximate area · '+h(d.extent)+'</div>':'')+
 (d.note?'<div>'+h(d.note)+'</div>':'')+'</div>'+
 '<div class="piesource"><button id="chartpaper">'+h(s.cite)+' '+icon('link')+'</button>'+(variants.length>1?'<button id="chartvariants">Compare '+variants.length+' samples here '+icon('link')+'</button>':'')+'</div>'+
 '<small>'+h(s.tab)+' · '+h(d.row)+'</small>';
 const rootItems=sectors(d,false);
 const focusable=rootItems.filter(a=>d.parts?.[a.rt]);
 const selector=$('focusGroup');
 selector.replaceChildren(new Option('All groups','all'),...focusable.map(a=>new Option(a.rt+' · '+pct(a.v),a.rt)));
 selector.onchange=()=>redraw(true,selector.value);
 function redraw(split,focus='all'){
  const filtered=a=>focus==='all'||a.rt===focus;
  const items=sectors(d,split).filter(filtered);
  const roots=rootItems.filter(filtered);
  if(canSplit){
   $('rootsOnly').setAttribute('aria-pressed',String(!split));
   $('splitPie').setAttribute('aria-pressed',String(split));
  }
  selector.value=focus;
  $('focusbar').hidden=!split;
  const graph=$('methods').querySelector('.graph');
  graph.classList.toggle('split',split);
  graph.querySelector('.columnHeads').hidden=!split;
  $('sectors').innerHTML=pie(items,false,split?roots:null);
  if(!d.mix)$('chartGuide').textContent='A full breakdown is unavailable. Gray shows the rest of this sample.';
  else if(split)$('chartGuide').textContent=d.parts?'Tints show distinct branches. “Rest” is the share left at that level. A solid color means no finer assignment was reported.':'Only zero shares were reported below the main groups. Open All measured branches to see the values.';
  else $('chartGuide').textContent=canSplit?'Each slice shows a share of the full sample. Select Branches for the breakdown within each group.':'No finer branch assignments were available for this sample.';
  const list=$('slices'),arcs=[...$('sectors').querySelectorAll('path[data-index]')];
  const centers=[...$('sectors').querySelectorAll('path[data-root]')],cells=[],headings={};
  list.replaceChildren();list.scrollTop=0;
  const swatch=color=>'<i aria-hidden="true" style="background:'+color+'"></i>';
  const context=focus==='all'?'Full sample · 100%':focus+' · '+pct(d.mix[focus])+' of sample';
  let highlighted,highlightedRoot;
  const show=(i,rt)=>{
   if(i===highlighted&&rt===highlightedRoot)return;
   highlighted=i;highlightedRoot=rt;
   const a=items[i],group=a?.rt||rt;
   const note=a?a.label+' · '+pct(a.v)+(split&&d.parts?.[a.rt]?' of sample':''):rt?rootLabel(rt)+' · '+pct(d.mix[rt]):context;
   $('readout').textContent=note;
   arcs.forEach((p,j)=>p.classList.toggle('muted',a?i!==j:!!rt&&rt!==items[j].rt));
   centers.forEach(p=>p.classList.toggle('muted',!!group&&group!==p.dataset.root));
   cells.forEach((cell,j)=>cell.classList.toggle('lit',i===j));
   Object.entries(headings).forEach(([key,el])=>el.classList.toggle('lit',group===key));
  };
  const reveal=li=>{
   if(!li||list.scrollHeight<=list.clientHeight)return;
   if(li.offsetTop<list.scrollTop||li.offsetTop+li.offsetHeight>list.scrollTop+list.clientHeight)list.scrollTop=li.offsetTop-list.clientHeight*.35;
  };
  const toggleGroup=rt=>{redraw(true,focus===rt?'all':rt);$('modal').scrollTop=0};
  const go=k=>{$('modal').close();setGroup(k,d)};
  items.forEach((a,i)=>{
   const detail=split&&d.parts?.[a.rt];
   if(detail&&!headings[a.rt]){
    const header=document.createElement('div');
    header.className='branchHead';header.setAttribute('role','listitem');
    const button=document.createElement('button');
    button.title=focus===a.rt?'Show all groups':'Focus on '+a.rt;
    button.setAttribute('aria-label',button.title);
    button.innerHTML=swatch(palette[line][a.rt])+'<span>'+a.rt+(d.partial?.[a.rt]?'*':'')+' <small>'+(focus===a.rt?'Show all':'Focus')+'</small></span><b>'+h(pct(d.mix[a.rt]))+'</b>';
    button.onclick=()=>toggleGroup(a.rt);
    button.onpointermove=button.onfocus=()=>show(null,a.rt);
    button.onmouseleave=button.onblur=()=>show(null);
    header.append(button);list.append(header);headings[a.rt]=header;
   }
   const li=document.createElement('div');li.setAttribute('role','listitem');
   li.className=detail?'leaf':'unsplit';
   const map=a.k in d.p&&!a.residual;
   const cell=document.createElement(map?'button':'span');
   const share=detail?pct(Math.min(100,a.v*100/d.mix[a.rt])):'—';
   cell.innerHTML=swatch(a.fill)+'<span>'+h(a.label)+'</span>'+(split?'<em>'+h(share)+'</em>':'')+'<b>'+h(pct(a.v))+'</b>';
   if(map){
    cell.title='Map '+groupName(a.k)+' frequencies';cell.setAttribute('aria-label',cell.title+' · '+pct(a.v)+' of sample'+(detail?' · '+share+' of '+a.rt:''));
    cell.onclick=()=>go(a.k);
   }
   li.append(cell);list.append(li);cells.push(li);
   // Opening the dialog under a stationary pointer fires mouseenter.
   cell.onpointermove=cell.onfocus=()=>show(i);cell.onblur=cell.onmouseleave=()=>show(null);
   arcs[i].onpointermove=()=>{if(highlighted!==i){show(i);reveal(li)}};
   arcs[i].onmouseleave=()=>show(null);
   arcs[i].onclick=()=>{show(i);reveal(li)};
  });
  for(const arc of centers){
   const rt=arc.dataset.root,canFocus=!!d.parts?.[rt];
   arc.classList.toggle('zoomable',canFocus);
   arc.onpointermove=()=>{if(highlightedRoot===rt)return;show(null,rt);reveal(headings[rt]||cells[items.findIndex(a=>a.rt===rt)])};
   arc.onmouseleave=()=>show(null);
   if(canFocus)arc.onclick=()=>toggleGroup(rt);
  }
  show(null);
  const inclusive=$('inclusive');
  inclusive.replaceChildren();
  if(split||!d.mix){
   const measured=split?groups[line][1][1].filter(([k])=>k in d.p&&(focus==='all'||mainOf(k)===focus)):
    Object.keys(d.p).filter(k=>k!==g).map(k=>[k,groupName(k)]);
   if(measured.length){
    const details=document.createElement('details');
    details.innerHTML='<summary>'+(split?'All measured branches':'Other reported frequencies')+' ('+measured.length+')</summary><p>These are shares of the full sample. Each parent includes its descendants. Select a group to see its map.</p>';
    for(const [k,n] of measured){
     const link=document.createElement('button');
     link.innerHTML='<span>'+h(branchPath(k))+'</span><b>'+h(pct(d.p[k]))+'</b>';
     link.onclick=()=>go(k);link.title='Map '+n;
     details.append(link);
    }
    inclusive.append(details);
   }
  }
  const control=$('tall');
  list.classList.remove('unfold');
  function measureList(){
   const full=list.classList.contains('unfold');
   control.hidden=!full&&list.scrollHeight<=list.clientHeight+1;
   control.textContent=full?'Collapse list ↑':'Show all '+items.length+' slices ↓';
  }
  control.onclick=()=>{list.classList.toggle('unfold');measureList();if(!list.classList.contains('unfold'))$('modal').scrollTop=0};
  requestAnimationFrame(measureList);
 }
 if(canSplit){$('rootsOnly').onclick=()=>redraw(false);$('splitPie').onclick=()=>redraw(true)}
 $('chartpaper').onclick=()=>showSources(true);
 if($('chartvariants'))$('chartvariants').onclick=showVariants;
 redraw(false);
 if(!$('modal').open)$('modal').showModal();$('modal').scrollTop=0;
}
const palette={
 y:{R1b:'#e55736',R1a:'#4845d3',I1:'#08afc5',I2:'#00875e',J1:'#d54694',J2:'#eea710',E:'#853c97',G:'#3986d4',N:'#85b531',Q:'#293b6c',L:'#995536',T:'#ab2348',Iu:'#668993',Ju:'#ae9161',C:'#126b94',O:'#9fbd06',R2:'#c56514',H:'#743b63',D:'#40bb9a',A:'#655b20',B:'#b374bf',other:'#a9abb1'},
 m:{H:'#e55736',U:'#494bd6',J:'#efa914',T:'#009982',K:'#b23982',V:'#3a90d4',I:'#85b531',W:'#633d82',X:'#964632',M:'#13829a',L:'#825029',A:'#ea7b0e',B:'#8a66dc',F:'#387328',R0a:'#b92449',HV:'#bd7a4d',N1:'#4c684a',R2:'#ab50bd',R0u:'#607d8b',other:'#a9abb1'}
};
const modeInfo={
 blend:['blend','Composition','Colors blend by each group’s share of the sample. Click a tile for its pie chart.'],
 lead:['lead','Leading group','Each tile shows the largest reported group. Ties and uncertain leads are gray.']
};
const overview=()=>g in modeInfo;
const info=()=>modeInfo[g]||groupInfo(line,g);
const mainOf=k=>atlas.parents[line][k]?mainOf(atlas.parents[line][k]):k;
const groupName=k=>groupInfo(line,k)?.[1]||k;
const rootLabel=k=>k.endsWith('u')||k==='HV'?groupName(k):k==='other'?'Other':k;
function branchPath(k){
 const path=[k];
 while(atlas.parents[line][k]){k=atlas.parents[line][k];path.unshift(k)}
 return path.map(a=>a==='G_U1'?'U1':a.endsWith('STR')||a.endsWith('u')||atlas.totals[line].includes(a)?groupName(a):a).join(' › ');
}
const historyMode={y:'blend',m:'blend'};
const viewStats=new Map();
for(const d of data){
 if(!d.mix)continue;
 const keys=palette[d.source[0]],all=Object.entries(d.mix),ranked=all.filter(([k])=>k!=='other').sort((a,b)=>b[1]-a[1]);
 const [first,top]=ranked[0]||['other',0];
 const lead=top<=(d.mix.other||0)+.00001?'other':top-(ranked[1]?.[1]||0)<.00001?'tie':first;
 const rgb=[0,0,0];
 for(const [k,v]of all){
  const c=d3.rgb(keys[k]);rgb[0]+=v*c.r/100;rgb[1]+=v*c.g/100;rgb[2]+=v*c.b/100;
 }
 const blend=d3.rgb(...rgb).formatHex(),dominant=keys[lead]||keys.other;
 viewStats.set(d,{top,lead,blend,dominant,ranked,first});
}
const val=d=>overview()?viewStats.get(d).top:d.p[g];
const paint=d=>overview()?viewStats.get(d)[g==='lead'?'dominant':'blend']:sv(val(d));
const isDark=d=>{
 if(!overview())return val(d)>=47;
 const c=d3.rgb(paint(d));return .299*c.r+.587*c.g+.114*c.b<145;
};
const caption=d=>{
 if(!overview())return pct(val(d));
 const {lead,top}=viewStats.get(d);
 return lead==='other'?'Unresolved':lead==='tie'?'Tie '+pct(top):rootLabel(lead)+(d.partial?.[lead]?'*':'')+' '+pct(top);
};
function levels(k){return atlas.parents[line][k]?1+levels(atlas.parents[line][k]):0}
function branchMenu(){
 const root=$('group').value;
 const branches=groups[line][1][1].filter(([k])=>mainOf(k)===root);
 $('modes').hidden=root!=='all';
 $('branchbox').hidden=!branches.length;
 $('branch').replaceChildren(new Option('All '+root+' lineages',root),...branches.map(([k,n])=>{
  const l=levels(k),par=atlas.parents[line][k];
  const op=new Option((l>1?'  '.repeat(l-2)+'↳ ':'')+n+(l>1?'  ·  '+(par==='G_U1'?'U1':par):''),k);
  op.title=branchPath(k)+' · '+groupInfo(line,k)[2];return op;
 }));
 if(branches.length)$('branch').value=g;
 for(const btn of ['blend','lead'])$(btn).setAttribute('aria-pressed',String(g===btn));
}
function changeLine(t){
 const wasAll=overview();
 line=t;g=wasAll?g:last[t];if(g in modeInfo)historyMode[t]=g;
 for(const x of ['y','m'])$(x).setAttribute('aria-pressed',String(x===t));
 const menu=$('group');
 menu.replaceChildren(new Option('All haplogroups','all'));
 const addGroup=(title,keys)=>{
  if(!keys.length)return;
  const section=document.createElement('optgroup');section.label=title;
  for(const key of keys)section.append(new Option(groupName(key),key));
  menu.append(section);
 };
 addGroup('Main haplogroups',atlas.roots[line].filter(k=>!k.endsWith('u')));
 addGroup('Unresolved assignments',atlas.roots[line].filter(k=>k.endsWith('u')));
 addGroup('Combined totals',atlas.totals[line]);
 setGroup(g);
}
function setGroup(k,keep){
 g=k;
 if(overview())historyMode[line]=g;else last[line]=g;
 $('group').value=overview()?'all':mainOf(g);branchMenu();chooseGroup(keep);
}
function legend(){
 $('freqlabel').hidden=overview();
 $('mixkey').hidden=!overview();
 document.body.classList.toggle('overview',overview());
 if(!overview())return;
 $('mixkey').replaceChildren();
 for(const k of [...atlas.roots[line],'other']){
  const sw=document.createElement(k==='other'?'span':'button');
  sw.innerHTML='<i style="background:'+palette[line][k]+'"></i>'+(k==='other'?(g==='lead'?'Tie / unclear':'Other'):rootLabel(k));
  if(k!=='other'){
   sw.title='Map '+groupName(k)+' frequencies';sw.onclick=()=>setGroup(k);
  }else sw.title='Other or unresolved lineages';
  $('mixkey').append(sw);
 }
}
function chooseGroup(keep){
 const batch=data.filter(d=>d.source[0]===line&&(overview()?d.mix:g in d.p));
 active=filterByLevel(batch.filter(d=>!$('size').checked||d.n>=50));
 const noMatches=!active.length;
 if(noMatches){variants=[];nearby=[]}
 $('filtersNote').hidden=!noMatches;
 document.querySelector('.details').hidden=noMatches;
 $('export').disabled=noMatches;
 $('emptyNotice').textContent=noMatches?'No samples match these filters.':'No matching samples here.';
 $('back').textContent=noMatches?'Clear filters':'Fit full map';
 const spec=info();
 activeName=spec[1];$('definition').textContent=spec[2];$('mapgroup').textContent=activeName;
 legend();
 $('measure').textContent=typ[line]+' · '+num(active.length,'sample');
 $('coverage').textContent=num(new Set(active.map(d=>sources[d.source].url)).size,'study').replace('studys','studies');
 $('ramp').innerHTML='<div class="bar" style="background:linear-gradient(to right,'+d3.range(0,101,5).map(f=>color(f)+' '+f+'%').join(',')+')"></div>'+[0,25,50,75,100].map(f=>'<small style="left:'+f+'%">'+f+'%</small>').join('');
 const options=active.slice().sort((a,b)=>a.country.localeCompare(b.country)||a.area.localeCompare(b.area)||b.n-a.n);
 $('sample').replaceChildren(...options.map(d=>new Option(areaLabel(d)+' · '+scopes[d.level]+' · '+caption(d)+' · n='+fmt(d.n)+' · '+sources[d.source].cite,d.ref)));
 if(noMatches){
  current=clicked=restoreTarget=hover=null;
  $('hover').hidden=true;setOrder(null,false);drawMap();return;
 }
 const preferred=line==='y'?'Brescia':'Barcelona';
 let next=active.includes(current)?current:null;
 if((!next&&current)||z.k>1.1&&(!next||!visible(next))){
  const [x,y]=current&&visible(current)?anchor(current):unproject(w/2,h/2);
  const score=d=>Math.hypot(anchor(d)[0]-x,anchor(d)[1]-y);
  const covering=active.filter(d=>contains(d,x,y)).sort(precedence).at(-1);
  next=covering||active.filter(visible).sort((a,b)=>score(a)-score(b))[0]||next;
 }
 if(!next)next=active.find(d=>d.area===preferred&&d.source===(line==='y'?'yBO':'mIB')&&val(d)>0)||active.filter(d=>d.scope!=='b'&&d.n>=50&&val(d)>0).sort((a,b)=>b.n-a.n)[0]||active.find(d=>val(d)>0)||active[0];

 setOrder(next,false);
 if(keep&&active.includes(keep)){choose(keep,false,null,true);return}
 if(!order.includes(next)||atXY(...anchor(next))!==next){
  next=atXY(...anchor(next))||order.at(-1);
 }
 choose(next);
}
function choose(d,pan=false,where=null,raise=false){
 if(!d)return;
 const before=current,prior=promoted;
 current=d;clicked=where;hover=null;
 setOrder(d,pan||raise||(promoted===d&&!!where));
 if(!promoted)restoreTarget=null;
 else if(!prior||!sameArea(prior,d))restoreTarget=before;
 variants=otherSamples(where||anchor(d));
 $('alternatives').hidden=variants.length<2;
 $('alternatives').textContent='Compare '+variants.length+' samples here ↗';
 $('hover').hidden=true;$('sample').value=d.ref;
 const s=sources[d.source],v=val(d);
 const explicit=d.count&&!d.derived?.includes(g)&&!['Iu','Ju'].includes(g)&&!(d.source==='yGR'&&g!=='G');
 $('placename').textContent=d.area;
 let area=locLabel(d);
 if(!d.geo&&d.pop&&!d.area.includes(d.pop)&&/(Hungarian|Kashub|Sorbs|Gagauz|Tatar|Bashkir|Saami|Skolt|Cossac|Csángó|Vepsas|Erza|Karelians|S[eé]kler|Komi|Pomors|Mari$|Udmurt)/i.test(d.pop)&&!d.area.includes('Sámi'))area+=' · '+d.pop.split(' · ')[0];
 if(d.country==='Russia'&&d.pop.startsWith('Ukrainians'))area+=' · Ukrainian sample';
 $('area').textContent=area+(d.proxy?' · Approximate area':'');
 if(overview())miniPanel(d);else{
 const m=document.createElement('span');m.textContent=pct(v).slice(0,-1);
 $('value').innerHTML='<div class="rate">'+m.innerHTML+'<small>%</small></div><div class="count"><b>'+(explicit?fmt(Math.round(v*d.n/100))+' of '+fmt(d.n):'n = '+fmt(d.n))+'</b>'+(explicit?'Assigned to '+escapeHtml(activeName):'Study sample size')+'</div>';
 }
 $('paper').innerHTML=escapeHtml(s.cite)+' '+icon('link');
 const cautions=[];
 if(d.warning)cautions.push(d.warning);
 if(d.n<50)cautions.push('Small sample. One observation represents '+(100/d.n).toFixed(1)+' percentage points.');
 if(d.source==='yDM'||d.source==='mDM')cautions.push('Genealogy volunteers selected by family origin.');
 if(d.source==='ySD')cautions.push('Cohort selected by surname origin.');
 if(d.source==='yFA')cautions.push('Y-STR predictions. The same Faroese cohort appears at two levels.');
 if(['mMG','yMG','mDR'].includes(d.source)&&d.level==='local')cautions.push('A shared outline locates this community. Check the sample name.');
 if(d.source==='yFI')cautions.push('Includes predicted assignments and volunteer data.');
 if(d.source==='yPR'||d.source==='yPO'||d.source==='mIR'&&d.row==='1')cautions.push(d.note);
 if(overview()&&d.partial?.[viewStats.get(d)?.lead])cautions.push('* Measured branches only.');
 if(!overview()&&levels(g)&&['mRC','mIB','mBO','mBD','mSC','mFI','mHU','mSZ','mBL','mSL','mIR','mEH','mWB','ySZ','yHU','yPN','mBX','mDM','yDM','mDK','mSW','mMG','yMG','yRB','yVC','mLA','mLT'].includes(d.source))cautions.push('Only resolved assignments count. Less specific calls may hide this branch.');
 if(!cautions.length&&d.scope==='b')cautions.push('This broad sample can hide local variation.');
 $('caution').hidden=!cautions.length;$('caution').textContent=cautions.join(' ');
 const broad=d.scope==='b';
 let peers=active.filter(a=>a!==d&&a.scope!=='b').sort((a,b)=>dist(d,a)-dist(d,b));
 const same=peers.filter(a=>a.source===d.source&&dist(d,a)<320);
 const sameCountry=peers.filter(a=>a.country===d.country);
 if(broad)peers=sameCountry.length?sameCountry.sort((a,b)=>b.n-a.n):active.filter(a=>a!==d&&a.source===d.source).sort((a,b)=>b.n-a.n);
 const useSource=!broad&&same.length>=3&&dist(d,same[2])<180;
 nearby=(useSource?same:peers).slice(0,3);
 $('nearTitle').textContent=broad?(sameCountry.length?'Regional samples':'Same publication'):'Nearby samples';
 $('nearHint').textContent=broad?'Sample size':useSource?'Same publication':'Map distance';
 $('near').replaceChildren(...nearby.map(a=>{
  const btn=document.createElement('button'),v=val(a);
  const approx=dist(d,a),km=approx<1?'same area':'~'+(approx>100?Math.round(approx/5)*5:Math.round(approx))+' km';
  const detail='n = '+fmt(a.n)+(useSource?'':' · '+sources[a.source].cite.replace(/ et al\./g,''));
  btn.innerHTML='<span class="narea"><i style="background:'+paint(a)+'"></i><span>'+escapeHtml(a.area)+'<small>'+escapeHtml(detail)+'</small></span></span><span class="nk">'+(broad?'':km)+'</span><b>'+escapeHtml(caption(a))+'</b>';
  btn.title=areaLabel(a)+' · n='+fmt(a.n)+' · '+sources[a.source].cite;
  btn.setAttribute('aria-label',btn.title+' · '+caption(a));
  btn.onclick=()=>inspect(a,true);
  btn.onmouseenter=()=>highlight(a);btn.onmouseleave=()=>highlight(null);
  btn.onfocus=()=>highlight(a);btn.onblur=()=>highlight(null);
  return btn;
 }));
 $('distanceNote').textContent=broad?'Broad samples can overlap regional studies. Compare each sample separately.':'Distances use approximate map positions. '+(useSource?'Sampling areas can overlap.':'Studies may use different methods.');
 if(pan&&(!visible(d)||z.k>1.2))fly(d,Math.min(z.k,zoomFor(d)*1.45));
 drawMap();
}
function csvExport(){
 let rows=[['Sample ID','Lineage','Haplogroup','Frequency (%)','Count if explicit','Sample size','Sample area','Country or area','Geographic level','Population label','Display latitude','Display longitude','Position basis','Study','Table','Row code or Excel row','Study link','Sample note','Aggregation note','Mapped area','Area match','Boundary source']];
 for(const d of active){
  const s=sources[d.source];
  const values=overview()?Object.entries(d.mix).map(([k,v])=>[k==='other'?'Other / unresolved':groupName(k)+(d.partial?.[k]?' (subtotal of '+d.partial[k].map(groupName).join(', ')+')':''),v,'']):[[activeName,val(d),d.count&&!d.derived?.includes(g)&&!['Iu','Ju'].includes(g)&&!(d.source==='yGR'&&g!=='G')?Math.round(val(d)*d.n/100):'']];
  for(const [label,frequency,explicit]of values)rows.push([d.ref,typ[line],label,frequency,explicit,d.n,d.area,d.country,scopes[d.level],d.pop,d.lat,d.lon,d.origin==='paper'?'Published representative coordinate':'Approximate display location',s.cite,s.tab,d.row,s.url,d.note,s.note,d.extent,extentType(d),d.tileSource]);
 }
 const file=new Blob(['\ufeff'+rows.map(r=>r.map(f=>'"'+String(f).replaceAll('"','""')+'"').join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
 const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download='Atlas-'+typ[line]+'-'+(g==='Iu'||g==='Ju'?rootLabel(g).replace(' ','-'):g)+($('level').value==='all'?'':'-'+$('level').value)+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
}
function sourceBlock(k){
 const s=sources[k],n=active.filter(x=>x.source===k).length;
 return '<article><h3><a href="'+escapeHtml(s.url)+'" target="_blank" rel="noopener noreferrer">'+escapeHtml(s.cite)+' ↗</a></h3><p>'+escapeHtml(s.title)+'</p><small>'+typ[k[0]]+' · '+escapeHtml(s.tab)+(n?' · '+num(n,'sample')+' in selection':'')+'</small><p>'+escapeHtml(s.note)+'</p></article>';
}
function sourceLink(url,label){
 return '<a target="_blank" rel="noopener noreferrer" href="'+escapeHtml(url)+'">'+escapeHtml(label)+'</a>';
}
function showSubscription(){
 const feed=document.querySelector('link[type="application/atom+xml"]').href;
 const signup=new URL('https://feedrabbit.com/subscriptions/new');
 signup.searchParams.set('url',feed);
 $('modalTitle').textContent='Email updates';
 $('methods').replaceChildren($('signup').content.cloneNode(true));
 $('methods').querySelector('.provider').href=signup.href;
 $('methods').querySelector('.feed').href=feed;
 $('methods').querySelector('.history').onclick=()=>showUpdates();
 if(!$('modal').open)$('modal').showModal();
 $('modal').scrollTop=0;
 $('methods').querySelector('.provider').focus({preventScroll:true});
}
function showUpdates(selected){
 const date=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
 const clock=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'UTC'});
 const h=escapeHtml;
 const entries=updates.map(({at,title,note,papers=[]},i)=>{
  const when=new Date(at);
  const refs=papers.map(key=>sources[key]).sort((a,b)=>a.cite.localeCompare(b.cite,'en'));
  const links=refs.map(s=>'<li>'+sourceLink(s.url,s.cite+' ↗')+'<span>'+h(s.title)+'</span></li>').join('');
  const list=refs.length?'<details><summary>'+num(refs.length,'source')+icon('down')+'</summary><ul>'+links+'</ul></details>':'';
  const linked=selected?.has(at)?' linked':'';
  return '<li class="release'+linked+'"><time datetime="'+h(at)+'">'+date.format(when)+' <span>'+clock.format(when)+' UTC</span></time>'+
   '<div class="releasebody"><h3>'+(i===0?'<span class="latest">Latest</span> ':'')+h(title)+'</h3>'+
   '<p>'+h(note)+'</p>'+list+'</div></li>';
 });
 $('modalTitle').textContent='Update log';
 $('methods').innerHTML='<button id="emailLog">'+icon('envelope')+'Get updates by email</button><ol class="update-log">'+entries.join('')+'</ol>';
 $('emailLog').onclick=showSubscription;
 if(!$('modal').open)$('modal').showModal();
 $('modal').scrollTop=0;
 $('methods').querySelector('.release.linked')?.scrollIntoView({block:'start'});
}
function credits(){
 const licenses={'CC BY-SA 2.0':'https://creativecommons.org/licenses/by-sa/2.0/','CC BY 4.0':'https://creativecommons.org/licenses/by/4.0/','CC BY 3.0':'https://creativecommons.org/licenses/by/3.0/','CC0':'https://creativecommons.org/publicdomain/zero/1.0/','ODbL 1.0':'https://opendatacommons.org/licenses/odbl/1-0/'};
 const items=Object.values(atlas.boundaries).sort((a,b)=>a.country.localeCompare(b.country));
 return '<h3>Cartography</h3><p>European Lambert azimuthal equal-area projection (EPSG 3035). Map interaction uses D3 v7.9.0. '+sourceLink('https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-1-states-provinces/','Natural Earth 1:10m')+' provides the country and regional boundaries v5.1.1, regional lines v5.1.0, populated places v5.1.2 and lakes v5.0.0. Boundaries reflect the source map’s conventions. They are for geographic reference only.</p>'+
 '<p>Some smaller areas use '+sourceLink('https://www.geoboundaries.org/','geoBoundaries gbOpen')+' from William &amp; Mary geoLab and contributors, '+sourceLink('https://doi.org/10.1371/journal.pone.0231866','Runfola et al. (2020)')+'. The map uses selected units, sometimes combined, clipped, projected and simplified. Boundary dates may differ from the study dates. Selected district geometries include © '+sourceLink('https://www.openstreetmap.org/copyright','OpenStreetMap contributors')+' under the '+sourceLink(licenses['ODbL 1.0'],'Open Database License')+'. The derived ODbL geometry collection is available below. Austrian municipal outlines are adapted under CC BY-SA 2.0. French Basque boundaries are adapted from ehmap. Mani community boundaries use ELSTAT census data. The atlas simplifies and combines these shapes. ELSTAT bears no responsibility for the result.</p>'+
 '<details><summary>Boundary files, dates and licenses</summary>'+
 items.map(i=>'<p>'+sourceLink(i.url,i.country+' · '+i.level+' · '+i.year)+'<br>'+escapeHtml(i.name)+' · '+(i.license==='Public Domain'?'Public domain':sourceLink(licenses[i.license]||i.licenseUrl,i.license))+'</p>').join('')+'<button id="getoutlines" class="all">Download ODbL shapes</button></details>';
}
function saveOutlines(){
 const rows=new Map();
 for(const d of data){
  const item=atlas.boundaries[d.geoSrc];
  if(item?.license==='ODbL 1.0')rows.set(d.tile,{source:d.ref==="yBH-HUB"?[item,atlas.boundaries.SVK3]:item,name:d.extent,rings:tileOf(d).rings});
 }
 const contents={attribution:'© OpenStreetMap contributors via geoBoundaries. Shape selection, reprojected, grouped, clipped and simplified. ODbL 1.0 https://opendatacommons.org/licenses/odbl/1-0/',encoding:'Closed rings, even-odd fill. Sum each pair of delta coordinates from 0,0 for each ring. EPSG:3035 easting = 4321000 + 100*x, northing = 3210000 - 100*y, in meters.',shapes:[...rows.values()]};
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(contents)],{type:'application/json'}));a.download='District-shapes-ODbL.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
}
function showSources(one=false){
 const d=current,s=d&&sources[d.source],h=escapeHtml;
 $('modalTitle').textContent=one?'Sample details':'Data & methods';
 const ids=Object.keys(sources).sort((a,b)=>sources[a].cite.localeCompare(sources[b].cite)),used=ids.filter(k=>active.some(d=>d.source===k));
 $('methods').innerHTML=one?
 '<div class="countbox"><h3>'+h(d.area)+' · '+h(caption(d))+'</h3>'+h(locLabel(d))+' · n = '+fmt(d.n)+'<br>'+typ[line]+' · '+h(overview()?activeName:branchPath(g))+'</div><p>'+h(info()[2])+'</p>'+
 '<p><b>Source entry</b><br>'+h(s.tab)+' · '+h(['yMY','yVA','yUN','yGR','yEC','yFN','yMS','mMS','yCH'].includes(d.source)?'Excel row '+d.row:d.row)+(detailsText(d)?'<br>'+h(d.pop):'')+'</p>'+
 '<p><b>'+extentType(d)+'</b><br>'+h(d.extent)+'<br><small>'+h(d.tileSource)+'</small></p>'+(d.proxy?'<p>Hatching marks a geographic approximation. These units give the sample’s general location. Their borders may differ from its sampling area.</p>':'')+
 '<p><b>Reference location for distances</b><br>'+d.lat.toFixed(2)+'° N, '+Math.abs(d.lon).toFixed(2)+'° '+(d.lon>=0?'E':'W')+' · '+(d.origin==='paper'?'Representative coordinate in the paper.':'Approximate position assigned to the named area.')+' This location does not identify a participant.</p>'+
 (d.note?'<p>'+h(d.note)+'</p>':'')+sourceBlock(d.source)+'<button class="all" id="showall">View all sources</button>':
 '<div class="countbox"><h3>'+fmt(new Set(ids.map(k=>sources[k].url)).size)+' sources · '+fmt(data.length)+' sample records</h3>'+fmt(tiles.length)+' distinct mapped areas · '+fmt(data.filter(q=>q.mix).length)+' composition profiles<br>'+['y','m'].map(t=>typ[t]+' · '+atlas.roots[t].length+' groups and '+Object.keys(atlas.parents[t]).length+' branches').join('<br>')+'</div>'+
 '<h3>Reading the map</h3><p>Choose All haplogroups for a blended map or the leading group. To see a single frequency, choose a main group and then a branch where available. Click or tap a colored area in any view to open Sample composition. Closing the window keeps your map selection. “Go to region” keeps the haplogroup and selects a nearby sample where available. Panning keeps your selection. Drag to move, scroll or pinch to zoom. “Zoom here” centers the selected tile. The sample menu also reaches tiny municipalities and measurements hidden by other tiles.</p>'+
 '<h3>All haplogroups</h3><p>Blended colors are weighted averages of the root colors in sRGB. A group at 30% contributes 30% of each color channel. Different mixtures can look alike. Click a colored area to see the percentages, or select a color key to map that group. The label on a blended tile shows the leading reported group and its share.</p>'+
 '<p>Leading group uses the color of the largest reported root. Gray indicates a tie or a residual at least as large as the top group. An asterisk marks a subtotal of measured branches. It can underestimate the full group. A shortfall after rounding appears in the gray remainder. Gray land without a tile means no matching sample.</p>'+
 '<p>Each pie uses one published sample or comparison row. Only panels that report multiple families appear on the All haplogroups map. If a frequency map uses a sample without a full breakdown, the pie shows the selected share and the rest of that sample in gray. Other reported frequencies may overlap. Partial groups use only disjoint measured branches, never a sum of a parent and its descendants. Unassigned and omitted categories remain in the denominator. If rounding pushes the total slightly above 100%, the pie and blend use proportionally adjusted shares. A small shortfall stays in Other. Branch proportions are adjusted within their parent for rounding discrepancies.</p>'+
 '<p>On the paternal map, I1, I2, J1 and J2 have separate colors. “I unresolved” and “J unresolved” cover the share assigned only to I or J, after subtracting known branches and allowing for rounding. A combined total is available separately in the menu. These totals never enter the same pie as their branches. Maternal I and J follow a different family tree.</p><p>In Branches, the center shows the main groups and the outer ring shows their breakdown. The tints match the list. “Rest” means the parent share left after removing the displayed branches. Select a group in the center or the focus menu to see its slices at full size. Choose a name in the list to see its map when that measurement is available. The branch menu follows the available levels in this atlas and skips unmeasured intermediate nodes. Some markers in older papers represent the classification of that time.</p>'+
 '<h3>Single-group frequencies</h3><p>Color shows the share of the selected haplogroup in a study sample. The scale always runs from 0% to 100%. The lightest yellow means zero reported assignments. In a partially resolved sample the true branch count may be higher. A blank area is never treated as zero. Gray land has no displayed data for this selection. No frequencies are interpolated.</p>'+
 '<h3>Geographic level</h3><p>Level filters the sampling area described in the paper. Each count is a number of matching sample records, including overlapping studies. Changing zoom keeps the same level. All levels shows the most detailed available tiles first. All subnational excludes country and cross-border samples.</p>'+
 '<p><b>Country</b> includes national and territory-wide entries, sometimes limited to a named community. <b>Region</b> includes areas such as Transylvania, states, oblasts and historical regions. <b>County / district</b> includes comparable units such as Romanian counties, Spanish and Italian provinces and French departments. <b>City / village</b> includes municipalities and named clusters of towns. <b>Island</b> covers island and archipelago samples. Island countries are classified under Country. <b>Cross-border</b> covers pooled samples from more than one country.</p>'+
 '<p>Administrative systems differ between countries. These categories describe the published geography, even when the map needs a larger or smaller proxy. A level can be empty. Country entries use a source’s own whole-study cohort or country comparison row. They are sample frequencies. The atlas never combines separate studies into a national mean or assigns a country estimate to a smaller area.</p>'+
 '<h3>What each tile covers</h3><p>Solid areas follow a named geographic unit, such as a country, province, district, island or municipality. Some samples cover several units. Borders are simplified for display. A study sample may describe a particular community or family origin within the area, so its value need not represent all residents.</p>'+
 '<p>Diagonal hatching indicates an approximate match. For example, a historical county can span modern districts, or a study can give only a general direction such as “western”. The map uses nearby administrative units as a visual approximation. It does not estimate values between samples or identify the exact area from which participants were recruited. Select the study name to see which units were used.</p>'+
 '<p>Smaller tiles take priority over larger ones. For the same tile, a direct geographic match takes priority, then the larger sample. No samples are averaged together. Where studies overlap, the sample count above the map includes all eligible records. Select a tile to see the other studies at that location. Choosing a sample from a list can bring its entire area to the front. “Restore local tiles” brings back the default view.</p>'+
 '<h3>What a comparison can tell you</h3><p>Y-DNA follows a direct paternal line and mitochondrial DNA follows a direct maternal line. Each describes one lineage within a person’s ancestry. These studies of modern populations do not measure total ancestry, ethnicity or migration routes.</p>'+
 '<p>The Deep Mani local samples group men by ancestral village area. They also appear in the regional cohort. Genealogical recruitment and kinship can strongly affect these small groups. In Sardinia, surname origins define the regional groups and published comparison panels reuse participants. In Bodrogköz the 147-person sample spans 24 sites across Hungary and Slovakia. A second breakdown uses villages with at least two records. In eastern Hungary, the two 40-person maternal cohorts and their individual birthplace subsets overlap. Single-person sites in these studies are retained only in the pooled totals. The Baranya Roma cohort represents the sampled community. The small-sample warning shows the effect of one observation.</p><p>Study samples can include people selected by family origin, language or surnames. They may overlap across publications. In Turkey the fine regional series covers paternal lines. Maternal samples there are broad. In the Caucasus and Levant, some local samples refer to family origins or specific communities. Select the study name to check those details.</p>'+
 '<p>Map positions use published representative coordinates when available and approximate anchors for named areas otherwise. Where a coordinate conflicts with its place name, the mapped anchor follows the name. Distances use these reference locations, which can fall outside the named tile. Tile placement follows the place label. The nearby list follows the active geographic and size filters. It favors other samples in the same paper when three are within 180 km.</p>'+
 '<p>A small sample can differ from a neighboring one by chance. The optional n ≥ 50 filter hides smaller samples. This threshold has no statistical significance. The sample size filter also updates the counts in the Level menu.</p>'+
 '<p>In Samegrelo and the Galilee, village samples can share a district outline. Use the sample selector to compare them. In Cyprus the six district samples describe Greek Cypriot paternal origins. A study can appear at several geographic levels, and a comparison table can reuse earlier participants. Counts of records do not measure unique participants.</p>'+
 '<h3>Reading regional samples</h3><p>Country views can pool a few study sites or represent one community. They describe the sampled participants. A local study can share the same participants as a province or country record. City boundaries are sometimes approximated by a district. See each sample’s study note for the geographic basis and whether assignments are predicted.</p><p>Iranian maternal locations follow reported birthplaces. The seven UAE emirates reflect Emirati participants. Central Asian studies distinguish paternal origin, sampling site and self-reported population. Locations follow the geographic fields of each study. Western Sahara is mapped separately for samples identified that way, using Natural Earth disputed-area outlines. Map boundaries imply no position on sovereignty.</p><h3>Which data are included</h3><p>The atlas covers modern samples from Europe, including European Russia, the Caucasus, North Africa, the Middle East, Iran, Afghanistan and Central Asia. Coverage is uneven. Some papers report one branch only. A parent and its branches can have different sets of locations and should never be added together.</p>'+
 '<p>The 34 UK Biobank birth regions report shares within nine maternal groups. The UK-wide cohort includes additional groups and participants born abroad. In the 1,171-person Kazakh survey, regions and districts describe births. Local records describe sampling sites or residence. Samples marked as Y-STR predictions have inferred paternal assignments.</p>'+
 '<p>Group names follow the cited studies, with marker names to distinguish branches. Older studies can resolve fewer subgroups. The maternal U group excludes K. The L category groups reported maternal L lineages, excluding M and N. HV (other) excludes assignments to H and V. N1 excludes I. R0 unresolved covers only assignments with no finer label. P58 and Page08 name the same Y marker. Older studies can group recently added categories in Other. A zero refers to the assignments recorded under the study’s classification. Maternal M is shown only where the study distinguishes it or its assigned descendants. Earlier panels can include it in Other. A branch frequency counts assignments resolved to that branch or below. In partially classified samples, these values are lower bounds. Percentages in separate publications can differ in diagnostic precision, recruitment and sampling year. The atlas is a curated selection of accessible study tables. Regional samples, country totals and published compilations can reuse participants. Neither the record count nor the number of areas represents independent studies. Some panels use predicted assignments or estimated frequencies. See the individual source notes. Percentages come from explicit counts, published rates or sums of separate study categories. Numbers are rounded for display. A numerator is shown only when explicit counts or assignments were used.</p>'+
 '<p>In overview modes, “Export CSV” lists the nonzero root shares, measured subtotals and any unresolved remainder used for the color of each sample. In frequency mode, “Export CSV” includes every sample for the active group and filters, even outside the current map view. The file includes source links, table references and the basis for each location.</p>'+
 '<h3>Sources for '+typ[line]+' · '+h(activeName)+' · '+h(levelLabels[$('level').value])+'</h3><p>'+h(info()[2])+'</p>'+used.map(sourceBlock).join('')+
 '<details><summary>Other source tables ('+(ids.length-used.length)+')</summary>'+ids.filter(k=>!used.includes(k)).map(sourceBlock).join('')+'</details><br>'+credits();
 if(!one)$('getoutlines').onclick=saveOutlines;
 if(one)$('showall').onclick=()=>showSources(false);
 if(!$('modal').open)$('modal').showModal();$('modal').scrollTop=0;
}
$('close').onclick=()=>$('modal').close();
$('modal').onclick=e=>{if(e.target===$('modal')){let b=$('modal').getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)$('modal').close()}};
$('sources').onclick=$('help').onclick=()=>showSources();
$('updates').onclick=()=>showUpdates();
$('subscribe').onclick=showSubscription;
$('paper').onclick=()=>showSources(true);
$('export').onclick=csvExport;
$('sample').onchange=e=>{
 const d=active.find(d=>d.ref===e.target.value);
 // Keep the frequency map's sample menu available for navigating between sites.
 if(overview())inspect(d,true);else choose(d,true);
};
function switchTo(t){if(t!==line)changeLine(t)}
$('y').onclick=()=>switchTo('y');$('m').onclick=()=>switchTo('m');
$('group').onchange=e=>setGroup(e.target.value==='all'?historyMode[line]:e.target.value);
$('branch').onchange=e=>setGroup(e.target.value);
function recolor(k){
 if(g===k||!overview())return;
 g=historyMode[line]=k;branchMenu();legend();
 activeName=info()[1];$('mapgroup').textContent=activeName;$('definition').textContent=info()[2];
 choose(current,false,clicked,!!promoted);
}
$('blend').onclick=()=>recolor('blend');
$('lead').onclick=()=>recolor('lead');
$('level').onchange=$('size').onchange=()=>chooseGroup();
const base=$('ground'),canvas=$('points'),wrap=$('map'),B=base.getContext('2d'),lettering=$('lettering'),C=lettering.getContext('2d');
const view=d3.select(canvas);
let w=0,h=0,ratio=1,unit=1,ox=0,oy=0,z=d3.zoomIdentity,raf=0,settle=0,moving=false,down=null;
const maxZoom=350;
const clamp=(a,b,c)=>Math.max(a,Math.min(b,c));
const sx=x=>z.x+z.k*(ox+x*unit),sy=y=>z.y+z.k*(oy+y*unit);
const visible=d=>sx(anchor(d)[0])>4&&sx(anchor(d)[0])<w-4&&sy(anchor(d)[1])>4&&sy(anchor(d)[1])<h-4;
const screen=(x,y,n=14)=>sx(x)>-n&&sx(x)<w+n&&sy(y)>-n&&sy(y)<h+n;
let pad=0,painted=null,inkPose=null,inkState=null,layout=[],frameKey='',lastScale='',mapRatio=1,sceneId='',pendingWheel=null,wheelTime=0;
const smooth=(a,b,x)=>{const u=clamp(0,(x-a)/(b-a),1);return u*u*(3-2*u)};
const toPath=a=>{
 const path=new Path2D();
 let x=a[4],y=a[5];path.moveTo(x,y);
 for(let i=6;i<a.length;i+=2){x+=a[i];y+=a[i+1];path.lineTo(x,y)}
 return path;
};
for(const key of ['adm0','adm1','lakes'])for(const item of geography[key])item.geom=toPath(item);
function resize(){
 const oldw=w,oldh=h,xx=oldw?((oldw/2-z.x)/z.k-ox)/unit:0,yy=oldh?((oldh/2-z.y)/z.k-oy)/unit:0;
 const ww=wrap.clientWidth,hh=wrap.clientHeight;
 if(!ww||!hh||ww===oldw&&hh===oldh)return;
 w=ww;h=hh;pad=Math.ceil(Math.min(235,Math.max(w,h)*.205));
 ratio=Math.min(2.4,Math.max(1.5,devicePixelRatio||1));
 mapRatio=Math.min(2,Math.max(1,devicePixelRatio||1));
 const bw=w+2*pad,bh=h+2*pad;
 lettering.style.width=bw+'px';lettering.style.height=bh+'px';
 lettering.width=Math.round(bw*ratio);lettering.height=Math.round(bh*ratio);
 C.setTransform(lettering.width/bw,0,0,lettering.height/bh,lettering.width/bw*pad,lettering.height/bh*pad);
 inkPose=null;
 base.style.width=bw+'px';base.style.height=bh+'px';
 base.width=Math.round(bw*mapRatio);base.height=Math.round(bh*mapRatio);
 B.setTransform(base.width/bw,0,0,base.height/bh,base.width/bw*pad,base.height/bh*pad);
 const mw=w<550?15:28,mh=w<550?60:34;
 const [left,top,right,bottom]=atlasExtent;
 unit=Math.min((w-2*mw)/(right-left),(h-mh-33)/(bottom-top));
 ox=w/2-(left+right)*unit/2;oy=(h+mh-33)/2-(top+bottom)*unit/2;
 zoom.translateExtent([[-.7*w,-.7*h],[w*1.7,h*1.7]]);
 painted=null;frameKey='';
 if(oldw&&z.k>1.001){
  const tx=w/2-z.k*(ox+xx*unit),ty=h/2-z.k*(oy+yy*unit);
  view.call(zoom.transform,d3.zoomIdentity.translate(tx,ty).scale(z.k));
 }
 drawMap();
}
function lands(key,fill,border,width){
 const k=unit*z.k/10;
 B.save();B.translate(sx(0),sy(0));B.scale(k,k);
 const minX=(-pad-sx(0))/k,minY=(-pad-sy(0))/k,maxX=(w+pad-sx(0))/k,maxY=(h+pad-sy(0))/k;
 B.lineJoin=B.lineCap='round';B.lineWidth=width/k;
 const all=new Path2D();
 for(const a of geography[key]){
  if(a[2]<minX||a[3]<minY||a[0]>maxX||a[1]>maxY)continue;
  if((a[2]-a[0]+a[3]-a[1])*k<1)continue;
  all.addPath(a.geom);
 }
 if(fill){B.fillStyle=fill;B.fill(all)}
 if(border){B.strokeStyle=border;B.stroke(all)}
 B.restore();
}
function paintBackground(){
 B.fillStyle='#dfecef';B.fillRect(-pad-1,-pad-1,w+2*pad+2,h+2*pad+2);
 B.beginPath();
 for(const arr of atlas.grid){
  arr.forEach(([x,y],i)=>{if(!i)B.moveTo(sx(x),sy(y));else B.lineTo(sx(x),sy(y))});
 }
 B.lineWidth=.65;B.strokeStyle='#cddfe3';B.stroke();
 const detail=smooth(.15,.55,unit*z.k);
 lands('adm0','#e8e9e3','#a3b2b1',.84+detail*.27);
 if(detail>0){
  B.globalAlpha=detail;lands('adm1',null,'#cbcec8',.8);B.globalAlpha=1;
 }
 drawTiles();
 lands('adm0',null,'rgba(63,73,71,.52)',.72+.42*detail);
 lands('lakes','#dfecef','rgba(176,199,202,'+detail+')',.65);
 painted=z;
}
function drawMap(){
 if(!w||!h)return;
 const key=orderKey;
 if(key!==sceneId){
  sceneId=key;painted=null;frameKey='';
 }
 if(!frameKey){layout=labelPlan();frameKey=key}
 const q=painted?z.k/painted.k:1;
 let dx=painted?z.x-(painted.x+pad)*q:0,dy=painted?z.y-(painted.y+pad)*q:0;
 const needs=!painted||q>1.32||q<.79||dx>-4||dy>-4||dx+(w+2*pad)*q<w+4||dy+(h+2*pad)*q<h+4;
 if(needs||(!moving&&!pendingWheel&&Math.abs(q-1)>.006))paintBackground();
 const factor=z.k/painted.k;
 dx=z.x-(painted.x+pad)*factor;dy=z.y-(painted.y+pad)*factor;
 base.style.transform='translate3d('+dx+'px,'+dy+'px,0) scale('+factor+')';
 const len=Math.min(92,Math.floor(w*.2));
 const distance=len/(unit*z.k);
 const label=(distance>100?Math.round(distance):distance>=10?distance.toFixed(1):distance.toFixed(2))+' km';
 if(label!==lastScale){$('scale').textContent=label;$('scale').style.width=len+'px';lastScale=label}
 $('plusBtn').disabled=z.k>=maxZoom-.02;$('minusBtn').disabled=z.k<=1.001;
 mapmarks=order.filter(d=>fitBounds(tileOf(d))).map(d=>({d,tile:tileOf(d),x:sx(anchor(d)[0]),y:sy(anchor(d)[1])}));
 drawMarks();
}
const unproject=(x,y)=>[(x-sx(0))/(unit*z.k),(y-sy(0))/(unit*z.k)];
function fitBounds(t){
 const [x0,y0,x1,y1]=t.b;
 return sx(x1)>=0&&sy(y1)>=0&&sx(x0)<w&&sy(y0)<h;
}
function makePattern(light){
 const pattern=document.createElement('canvas');
 pattern.width=pattern.height=32;
 const ctx=pattern.getContext('2d');
 ctx.lineWidth=light?4:3.75;
 ctx.strokeStyle=light?'rgba(255,255,255,.26)':'rgba(66,43,22,.18)';
 ctx.beginPath();
 for(const x of [-32,0,32]){ctx.moveTo(x,32);ctx.lineTo(x+32,0)}
 ctx.stroke();
 return B.createPattern(pattern,'repeat');
}
const hatches=[makePattern(false),makePattern(true)],hatches2=[makePattern(false),makePattern(true)];
function withWorld(ctx){
 const unitScale=unit*z.k;
 ctx.save();ctx.translate(sx(0),sy(0));ctx.scale(unitScale,unitScale);
 ctx.lineCap=ctx.lineJoin='round';
 return unitScale;
}
function drawTiles(){
 const sc=withWorld(B);
 const freq=Math.log2(8/sc),lev=Math.floor(freq),mix=smooth(0,1,freq-lev);
 const patterns=hatches.map((p,i)=>[p,hatches2[i]]);
 for(const [a,b] of patterns){
  const size=2**lev/32;
  a.setTransform(new DOMMatrix([size,0,0,size,0,0]));
  b.setTransform(new DOMMatrix([2*size,0,0,2*size,0,0]));
 }
 for(const d of order){
  const tile=tileOf(d);
  const [x0,y0,x1,y1]=tile.b;
  if(sx(x1)<-pad||sy(y1)<-pad||sx(x0)>w+pad||sy(y0)>h+pad)continue;
  const path=tile.path;
  B.fillStyle=paint(d);B.fill(path,'evenodd');
  if(d.proxy){
   const [a,b]=patterns[isDark(d)?1:0];
   if(mix<.99){B.globalAlpha=1-mix;B.fillStyle=a;B.fill(path,'evenodd')}
   if(mix>.01){B.globalAlpha=mix;B.fillStyle=b;B.fill(path,'evenodd')}
   B.globalAlpha=1;
  }
  B.lineWidth=clamp(.65,.62+z.k*.115,1.35)/sc;
  B.strokeStyle='rgba(255,255,245,.94)';B.stroke(path);
  B.strokeStyle='rgba(79,54,38,.44)';
  B.lineWidth=(.36+.16*smooth(1.4,2.6,z.k))/sc;B.stroke(path);
 }
 B.restore();
}
function outline(d,isHover=false){
 if(!d)return;
 const [x0,y0,x1,y1]=tileOf(d).b;
 if(sx(x1)<-pad||sy(y1)<-pad||sx(x0)>w+pad||sy(y0)>h+pad)return;
 const sc=withWorld(C),path=tileOf(d).path;
 const width=clamp(1.25,1.6+Math.log2(z.k)*.22,2.7)*(w<520?.84:1);
 C.strokeStyle='#fffff6';C.lineWidth=(width+1.9)/sc;C.stroke(path);
 C.strokeStyle=isHover?'#182b36':'#005355';C.lineWidth=width/sc;C.stroke(path);
 C.restore();
}
// Compute collisions in projected coordinates once. Panning only translates the plan.
function labelPlan(){
 const items=[],names=new Set(),places=[],samples=[],context=[],towns=[];
 const small=w<600;
 const measure=(s,font)=>{C.font=font;C.letterSpacing='0px';return Math.ceil(C.measureText(s).width)};
 const add=(arr,x,y,lines,style,start,end=Infinity,fade=.22,d=null)=>{
  const width=Math.max(...lines.map((s,i)=>measure(s,style.font[i])))+6;
  arr.push({x,y,lines,style,start,end,fade,d,width,height:lines.length*15+2});
 };
 for(let i=0;i<atlas.names.length;i++){
  const [name,x,y]=atlas.names[i],size=small?10:11;
  const start=(i<16||['Turkey','Türkiye','Syria','Georgia','Morocco','Algeria','Libya','Egypt','Iran','Saudi Arabia','Kazakhstan','Sudan','Mauritania','Uzbekistan','Afghanistan'].includes(name))?(small&&i>7&&i<16?.051:0):i<30?.095:.15;
  add(places,x,y,[name.toUpperCase()],{font:['500 '+size+'px Arial'],ink:'#30433f',halo:'#fffef2d9'},start,.433);
 }
 for(const [name,x,y] of atlas.seas){
  const start=['Adriatic Sea','Baltic Sea','Mediterranean Sea'].includes(name)?.25:.088;
  add(places,x,y,[name],{font:['italic 13px Georgia'],ink:'#597f89',halo:'#e1edf0bc'},start,.49);
 }
 for(const d of order){
  const t=tileOf(d),[x,y]=t.at;
  if(atXY(x,y)!==d)continue;
  if(d.ref==='yBH-HUB'&&d!==promoted&&order.some(a=>a.source==='yBH'&&a.scope==='l'))continue;
  names.add(d.area);
  const dark=isDark(d);
  const style={font:['600 12px Arial','600 12px Arial'],ink:dark?'#fffef9':'#312520',halo:dark?'#4b152ea8':'#fffbe8c7'};
  const name=d.layer==='SVK3'?d.area.split(' (')[0]:d.area;
  const start=Math.max(.285,9/Math.max(1,t.r));
  const two=Math.max(start,measure(name,style.font[0])/(4.3*Math.max(1,t.r)),14/Math.max(1,t.r));
  add(samples,x,y,[name,caption(d)],style,two,Infinity,.21,d);
 }
 for(const [name,x,y,pop,cap] of geography.towns){
  if(names.has(name))continue;
  const start=Math.max(.395,cap?.42:.14*Math.pow(12500000/Math.max(pop,100),.40));
  if(start>unit*(maxZoom+2))continue;
  add(towns,x,y,[cap?name.toUpperCase():name],{font:[cap?'600 11px Arial':'400 11px Arial'],ink:'#405452',halo:'#fffff7dd'},start,Infinity,.24);
 }
 function placeLabels(arr){
  const prev=[];
  for(const a of arr){
   let s=a.start;
   for(const b of prev){
    const dx=Math.abs(a.x-b.x),dy=Math.abs(a.y-b.y);
    const safe=Math.min((a.width+b.width+7)/(2*dx||.00001),(a.height+b.height+6)/(2*dy||.00001));
    if(safe>s&&b.start<a.end&&b.end>s)s=Math.min(safe,b.end);
   }
   if(s>=a.end||s>unit*(maxZoom+2))continue;
   a.start=s;prev.push(a);items.push(a);
  }
  return prev;
 }
 const regional=placeLabels(places);
 const detail=samples.concat(towns).sort((a,b)=>(a.start*(a.d?.68:1))-(b.start*(b.d?.68:1)));
 for(const a of detail)for(const b of regional){
  if(Math.abs(a.x-b.x)*a.start<(a.width+b.width)/2&&Math.abs(a.y-b.y)*a.start<(a.height+b.height)/2)a.start=Math.max(a.start,.385);
 }
 placeLabels(detail);
 C.letterSpacing='0px';
 return items;
}
function selectedBadge(){
 const t=tileOf(current);
 const p=clicked&&atXY(...t.at)!==current?clicked:t.at;
 const x=sx(p[0]),y=sy(p[1]);
 C.font='600 12px Arial';
 const suffix='  ·  '+caption(current);
 let core=current.area;
 if(C.measureText(core+suffix).width>w-45){
  while(core.length>3&&C.measureText(core+'…'+suffix).width>w-45)core=core.slice(0,-1);
  core+='…';
 }
 const txt=core+suffix;
 const ww=C.measureText(txt).width+21,hh=28;
 const sc=unit*z.k;
 const settle=smooth(ww*.18,ww*.65,t.r*sc);
 const offset=(1-settle)*37;
 const bx=x-ww/2,by=y+offset-hh/2;
 const alpha=w<525?smooth(1.08,1.8,z.k):1;
 return {x,y,txt,ww,hh,bx,by,alpha};
}
function drawBadge(a){
 if(a.alpha<=.005)return;
 const {x,y,txt,ww,hh,bx,by}=a;
 C.globalAlpha=a.alpha;
 if(by>y){
  C.beginPath();C.moveTo(x,y);C.lineTo(x,by);
  C.lineWidth=1.5;C.strokeStyle='#17494c';C.stroke();
 }
 C.fillStyle='#123e40';C.beginPath();C.roundRect(bx,by,ww,hh,6);C.fill();
 C.font='600 12px Arial';C.fillStyle='white';C.textAlign='center';C.textBaseline='middle';C.fillText(txt,x,by+hh/2+.5);
 C.globalAlpha=1;
}
function drawMarks(){
 if(!w)return;
 const state=[sceneId,current?.ref,hover?.ref,clicked?.[0],clicked?.[1]].join('|');
 // A drag is a single fractional translation of both cached layers, including type.
 // The overscan lets new labels enter at the edge without a layout pass.
 if(inkPose&&state===inkState&&inkPose.k===z.k&&Math.abs(z.x-inkPose.x)<pad-8&&Math.abs(z.y-inkPose.y)<pad-8){
  lettering.style.transform='translate3d('+(z.x-inkPose.x-pad)+'px,'+(z.y-inkPose.y-pad)+'px,0)';
  $('empty').classList.toggle('show',!mapmarks.length&&!moving&&!pendingWheel);
  return;
 }
 inkState=state;inkPose=z;
 lettering.style.transform='translate3d('+(-pad)+'px,'+(-pad)+'px,0)';
 C.clearRect(-pad-1,-pad-1,w+pad*2+2,h+pad*2+2);
 C.textAlign='center';C.textBaseline='middle';C.letterSpacing='0px';
 const sc=unit*z.k;
 outline(current);
 if(hover&&hover!==current)outline(hover,true);
 const badge=current?selectedBadge():{x:0,by:0,ww:0,hh:0,alpha:0};
 C.lineJoin='round';C.lineWidth=2.7;
 for(const a of layout){
  if(sc<a.start||sc>=a.end||a.d===current)continue;
  const x=sx(a.x),y=sy(a.y);
  if(x+a.width/2< -pad||x-a.width/2>w+pad||y+a.height/2< -pad||y-a.height/2>h+pad)continue;
  let alpha=smooth(a.start,a.start*(1+a.fade)+.001,sc)*(a.end===Infinity?1:1-smooth(a.end*.74,a.end,sc));
  const distX=Math.abs(x-badge.x)-(a.width+badge.ww)*.5;
  const distY=Math.abs(y-badge.by-badge.hh*.5)-(a.height+badge.hh)*.5;
  alpha*=1-badge.alpha*(1-smooth(-2,8,Math.max(distX,distY)));
  if(alpha<.006)continue;
  C.globalAlpha=alpha;C.strokeStyle=a.style.halo;C.fillStyle=a.style.ink;
  for(let i=0;i<a.lines.length;i++){
   C.font=a.style.font[i];const yy=y+15*(i-(a.lines.length-1)*.5);
   C.strokeText(a.lines[i],x,yy);C.fillText(a.lines[i],x,yy);
  }
 }
 C.globalAlpha=1;
 drawBadge(badge);
 $('empty').classList.toggle('show',!mapmarks.length&&!moving&&!pendingWheel);
}
function hit(x,y){
 const [gx,gy]=unproject(x,y);
 return inWater(gx,gy)?null:mapmarks.findLast(m=>contains(m.d,gx,gy));
}
function highlight(d,x,y){
 const el=$('hover');
 if(hover!==d){hover=d;drawMarks()}
 if(!d||moving){el.hidden=true;return}
 const a=mapmarks.find(m=>m.d===d);
 if(x===undefined&&(!a||!visible(d))){el.hidden=true;return}
 x=x??a.x;y=y??a.y;
 if(el.hidden||el.dataset.ref!==d.ref||el.dataset.hg!==line+g){
  el.dataset.ref=d.ref;el.dataset.hg=line+g;
  el.innerHTML='<b>'+escapeHtml(d.area)+' · '+escapeHtml(caption(d))+'</b>'+escapeHtml(locLabel(d))+' · n='+fmt(d.n)+'<br><span>'+escapeHtml(sources[d.source].cite)+(d.proxy?'<br>Approximate area':'')+'</span>';
  el.hidden=false;
 }
 el.style.left='14px';el.style.bottom='37px';
}
function repaint(){
 if(raf)return;
 raf=requestAnimationFrame(t=>{
  raf=0;
  if(pendingWheel){
   const target=pendingWheel;
   const mix=1-Math.exp(-clamp(4,t-wheelTime,40)/46);
   wheelTime=t;
   const rem=Math.max(Math.abs(z.x-target.x),Math.abs(z.y-target.y),Math.abs(z.k-target.k)*Math.max(w,h));
   if(rem<.12||reduced()){z=target;pendingWheel=null}
   else{
    z=d3.zoomIdentity.translate(z.x+(target.x-z.x)*mix,z.y+(target.y-z.y)*mix).scale(z.k+(target.k-z.k)*mix);
    repaint();
   }
  }
  drawMap();
 });
}
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const zoom=d3.zoom().scaleExtent([1,maxZoom]).clickDistance(5)
 .on('start',()=>{moving=true;hover=null;$('hover').hidden=true})
 .on('zoom',e=>{
  if(e.sourceEvent?.type==='wheel'&&!reduced()){
   if(!pendingWheel)wheelTime=performance.now()-12;
   pendingWheel=e.transform;
  }else{pendingWheel=null;z=e.transform}
  repaint();
 })
 .on('end',()=>{moving=false;repaint()});
// D3 can recognize a double tap after pointerup has already opened the chart.
const zoomFilter=zoom.filter();
zoom.filter(event=>!$('modal').open&&zoomFilter(event));
view.call(zoom);
function motion(){view.interrupt();pendingWheel=null;canvas.__zoom=z;return reduced()?view:view.transition().duration(470).ease(d3.easeCubicInOut)}
function home(){motion().call(zoom.transform,d3.zoomIdentity)}
$('mapCredits').onclick=()=>{
 $('sources').click();
 const pane=$('methods').querySelector('#getoutlines').closest('details');
 pane.open=true;
 pane.scrollIntoView({block:'start'});
};
const regionViews={
 northafrica:[81, 3094, 7238, 3528],
 maghreb:[-658, 2723, 5465, 2636],
 morocco:[-1946, 2294, 2155, 1567],
 algeria:[-833, 2615, 2497, 2329],
 tunisia:[-43, 2014, 462, 935],
 nile:[2226, 3245, 2090, 3166],
 mideast:[3640, 1860, 3206, 3993],
 arabia:[3688, 2490, 3035, 2482],
 gulf:[4006, 1761, 1253, 618],
 emirates:[4328, 1761, 479, 618],
 yemen:[4227, 2985, 1568, 1293],
 iraq:[3133, 1357, 1175, 984],
 iran:[3906, 896, 2565, 1679],
 centralasia:[3773, -966, 2992, 3563],
 kazakhstan:[3691, -1146, 2795, 3130],
 uzbekistan:[4007, -441, 1531, 1134],
 kyrgyzstan:[4632, -1027, 570, 1132],
 tajikistan:[4726, -541, 705, 704],
 turkmenistan:[3930, 130, 1436, 932],
 afghanistan:[4690, 59, 932, 1913],

 isles:[-890, -420, 1230, 1440],
 nordic:[68, -1310, 3990, 2290],
 baltic:[886, -625, 910, 940],
 poland:[650, -43, 970, 950],
 cyprus:[2105, 1563, 360, 260],
 mingrelia:[2557, 504, 170, 165],
 galilee:[2357, 1725, 185, 158],

 basque:[-978,921,410,311],
 alps:[147,621,308,232],
 sard:[-85.8,1325.4,259,336],
 mani:[1116,1613,50,62],
 harghita:[1174,499,126,102],
 albania:[846,1159,445,494],
 corsica:[-76.3, 1093.3, 244, 300],
 sicily:[372.3, 1597.1, 365, 293],
 iberia:[-1190.8, 1201.4, 1280, 1120],
 bodrog:[872,341,53,42],
 hungary:[718,487,687,440],
 balkans:[875,992,1540,1520],
 carpathians:[1151.1, 573.4, 907, 700],
 euro:[310,-133,4220,4180],
 levant:[2440,1599,980,1130],
 anatolia:[2180,1030,1870,1140],
 cauc:[2730,406,1600,1160],
 rus:[2040,-960,2900,3700]
};
$('go').onchange=e=>{
 const code=e.target.value,area=regionViews[code];e.target.value='';
 if(!area)return home();
 const [x,y,dx,dy]=area,k=Math.min(maxZoom,Math.max(1.03,Math.min(w/dx,(h-40)/dy)/unit));
 const countries={
  northafrica:["Morocco", "Western Sahara", "Mauritania", "Algeria", "Tunisia", "Libya", "Egypt", "Sudan"],
  maghreb:["Morocco", "Western Sahara", "Algeria", "Tunisia", "Libya", "Mauritania"],
  morocco:["Morocco"],
  algeria:["Algeria"],
  tunisia:["Tunisia"],
  nile:["Egypt", "Sudan"],
  mideast:["Iran", "Iraq", "Saudi Arabia", "Syria", "Oman", "Yemen", "Kuwait", "Israel", "Lebanon", "United Arab Emirates", "Jordan", "Qatar", "Bahrain"],
  arabia:["Saudi Arabia", "Oman", "Yemen", "United Arab Emirates", "Qatar", "Kuwait", "Bahrain"],
  gulf:["Kuwait", "Qatar", "United Arab Emirates", "Bahrain"],
  emirates:["United Arab Emirates"],
  yemen:["Yemen"],
  iraq:["Iraq"],
  iran:["Iran"],
  centralasia:["Kazakhstan", "Uzbekistan", "Turkmenistan", "Kyrgyzstan", "Tajikistan"],
  kazakhstan:["Kazakhstan"],
  uzbekistan:["Uzbekistan"],
  kyrgyzstan:["Kyrgyzstan"],
  tajikistan:["Tajikistan"],
  turkmenistan:["Turkmenistan"],
  afghanistan:["Afghanistan"],
  isles:['United Kingdom', 'Ireland', 'Isle of Man'],nordic:['Norway', 'Sweden', 'Denmark', 'Finland', 'Iceland', 'Faroe Islands'],baltic:['Estonia', 'Latvia', 'Lithuania'],poland:['Poland'],cyprus:['Cyprus'],mingrelia:['Georgia'],galilee:['Israel', 'Golan Heights'],alps:['Austria','Italy'],basque:['Spain','France'],albania:['Albania'],mani:['Greece'],harghita:['Romania'],sard:['Italy'],corsica:['France'],iberia:['Spain','Portugal'],sicily:['Italy'],carpathians:['Romania'],hungary:['Hungary','Hungary and Slovakia'],bodrog:['Hungary','Slovakia','Hungary and Slovakia'],balkans:['Serbia','Montenegro','Croatia','Kosovo','North Macedonia','Bosnia and Herzegovina','Bulgaria','Albania','Greece','Slovenia'],anatolia:['Turkey'],levant:['Lebanon','Syria','Jordan','Israel','Palestine','Golan Heights'],cauc:['Armenia','Azerbaijan','Georgia','Russia'],rus:['Russia']}[code];
 if(countries){
  if(promoted)resetTiles();
  const candidates=order.filter(d=>{
   const [a,b]=anchor(d);
   return countries.includes(d.country)&&Math.abs(a-x)<dx*.5&&Math.abs(b-y)<dy*.49&&atXY(a,b)===d;
  });
  const score=d=>Math.hypot(anchor(d)[0]-x,anchor(d)[1]-y)+(d.scope==='b'?dy*.5:0)+(code==='bodrog'&&d.scope!=='l'?dy:0);
  const choice=candidates.sort((a,b)=>score(a)-score(b))[0];
  if(choice&&choice!==current)choose(choice);
 }
 motion().call(zoom.transform,d3.zoomIdentity.translate(w/2-k*(ox+unit*x),h/2-k*(oy+unit*y)).scale(k));
};
function fly(d,k){
 if(k<=1.001){home();return}
 motion().call(zoom.transform,d3.zoomIdentity.translate(w/2-k*(ox+unit*anchor(d)[0]),h/2-k*(oy+unit*anchor(d)[1])).scale(k));
}
function magnify(factor){
 const pos=current&&visible(current)&&factor>1?[sx(anchor(current)[0]),sy(anchor(current)[1])]:[w/2,h/2];
 if(z.k*factor<=1.001)home();else motion().call(zoom.scaleBy,factor,pos);
}
$('resetBtn').onclick=home;
$('clearFilters').onclick=()=>{$('level').value='all';$('size').checked=false;chooseGroup()};
$('back').onclick=()=>active.length?home():$('clearFilters').click();
$('plusBtn').onclick=()=>magnify(1.65);$('minusBtn').onclick=()=>magnify(1/1.65);
function zoomFor(d){
 const [x0,y0,x1,y1]=tileOf(d).b;
 const room=clamp(8,Math.max(x1-x0,y1-y0)*.66,80);
 const fit=Math.min(w/(x1-x0+room),h/(y1-y0+room))*.71/unit;
 const suitable=clamp(1.45,fit,Math.min(maxZoom,Math.max(7,85/(tileOf(d).r*unit))));
 return Math.max(suitable,Math.min(maxZoom,12/(tileOf(d).r*unit)));
}
$('focus').onclick=()=>fly(current,zoomFor(current));
canvas.addEventListener('pointermove',ev=>{
 if(ev.pointerType==='touch'||ev.buttons||moving||pendingWheel)return;
 const a=hit(ev.offsetX,ev.offsetY);
 canvas.style.cursor=a?'pointer':'grab';highlight(a?.d||null,ev.offsetX,ev.offsetY)
});
canvas.addEventListener('pointerleave',()=>highlight(null));
canvas.addEventListener('pointerdown',e=>{
 if(pendingWheel){pendingWheel=null;canvas.__zoom=z}
 if(moving){view.interrupt();canvas.__zoom=z}
 down=e.isPrimary&&e.button===0?[e.clientX,e.clientY]:null;
});
canvas.addEventListener('pointermove',e=>{
 if(down&&Math.hypot(e.clientX-down[0],e.clientY-down[1])>(e.pointerType==='mouse'?2:6))down=null;
});
canvas.addEventListener('pointercancel',()=>{down=null});
canvas.addEventListener('pointerup',e=>{
 if(!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>(e.pointerType==='mouse'?2:6))return;
 down=null;const a=hit(e.offsetX,e.offsetY,e.pointerType!=='mouse');
 if(a&&!pendingWheel)inspect(a.d,false,unproject(e.offsetX,e.offsetY))
});
// The dialog opens on pointerup. Cancel the synthetic click before D3
// handles touchend so it cannot activate a chart control under the finger.
canvas.addEventListener('touchend',e=>{
 if($('modal').open&&e.cancelable)e.preventDefault();
},{capture:true,passive:false});
canvas.addEventListener('keydown',e=>{
 const shifts={ArrowUp:[0,70],ArrowDown:[0,-70],ArrowLeft:[70,0],ArrowRight:[-70,0]};
 if(e.key in shifts){let [x,y]=shifts[e.key];motion().call(zoom.translateBy,x/z.k,y/z.k)}
 else if(['+','='].includes(e.key))magnify(1.65);
 else if(e.key==='-')magnify(1/1.65);
 else if(e.key==='Home')home();
 else return;
 e.preventDefault();
});
changeLine('y');resize();
new ResizeObserver(resize).observe(wrap);
function openUpdateLink(){
 if(location.hash==='#subscribe')return showSubscription();
 if(location.hash==='#update-log')return showUpdates();
 const params=new URLSearchParams(location.search);
 const stamp=params.get('update'),day=params.get('digest');
 if(!stamp&&!day)return;
 const matches=updates.filter(e=>stamp?String(Date.parse(e.at))===stamp:e.digest===day);
 if(matches.length)showUpdates(new Set(matches.map(e=>e.at)));
}
window.addEventListener('hashchange',openUpdateLink);
openUpdateLink();
