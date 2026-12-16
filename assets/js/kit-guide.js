(async function(){
 const root=document.getElementById('arc-kit'); if(!root)return;
 try {
 const divisions={'Trooper':'trooper','ARC':'arc','Commando':'commando','Jump Trooper':'jumptrooper','Warden':'warden'}; const datasets={}; await Promise.all(Object.entries(divisions).map(async ([name,slug])=>{const res=await fetch(root.dataset.source+slug+'.json');if(!res.ok)throw Error(name+': HTTP '+res.status);datasets[name]=await res.json()})); let data=datasets.Trooper;
 const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e};
 const add=(parent,tag,text,cls)=>{const e=el(tag,text,cls);parent.append(e);return e};
 root.replaceChildren();add(root,'h1','SOB Kit Guide');add(root,'p','Special Operations Brigade · Equipment allowances');
 const controls=add(root,'div','','kg-controls');
 function select(label,values){const l=add(controls,'label',label);const s=add(l,'select');values.forEach(v=>{const o=add(s,'option',v);o.value=v});return s}
 const division=select('Division',Object.keys(divisions)),qual=select('Qualification',[]),mos=select('MOS',[]); function options(s,values){s.replaceChildren();values.forEach(v=>{const o=add(s,'option',v);o.value=v})} function roles(){options(mos,division.value==='Warden'&&qual.value==='Air'?['Basic Equipment']:Object.keys(data.mos))} function changeDivision(){data=datasets[division.value];options(qual,Object.keys(data.qualification));qual.parentElement.hidden=division.value==='Trooper';qual.parentElement.firstChild.textContent=division.value==='Warden'?'Detachment':'Qualification';roles();render()} division.addEventListener('change',changeDivision);qual.addEventListener('change',()=>{if(division.value==='Warden')roles();render()});
 const info=add(root,'div','','kg-info');info.id='kg-training';const filters=add(root,'div','','kg-filters');
 const search=add(filters,'input');search.type='search';search.placeholder='Search equipment or restrictions';search.setAttribute('aria-label','Search equipment');
 const groups={'All':null,'Weapons':[0,3],'Equipment':[3,8],'Armor & appearance':[8,15],'Electronics':[15,18]};
 const group=add(filters,'select');group.setAttribute('aria-label','Equipment category');Object.keys(groups).forEach(v=>add(group,'option',v));
 function check(text,initial){const l=add(filters,'label');const c=add(l,'input');c.type='checkbox';c.checked=initial;l.append(document.createTextNode(' '+text));return c}
 const basic=check('Include basic equipment',true),restricted=check('Conditions only',false);
 const actions=add(root,'div','','kg-actions');const expand=add(actions,'button','Expand all'),collapse=add(actions,'button','Collapse all'),copy=add(actions,'button','Copy displayed list');const status=add(root,'p','','kg-status');status.setAttribute('aria-live','polite');const list=add(root,'div');let copyText='';
 function render(){const q=data.qualification[qual.value],m=data.mos[mos.value];info.replaceChildren();add(info,'strong',qual.value+' · '+mos.value);if(q.training)add(info,'div','Qualification training: '+q.training);if(m.training)add(info,'div','MOS training: '+m.training);if(m.limit)add(info,'div',m.limit,'kg-condition');list.replaceChildren();let count=0;const lines=[qual.value+' · '+mos.value,'Qualification training: '+q.training,'MOS training: '+(m.training||'None additional listed'),m.limit||''];
 for(const cat of (groups[group.value]?data.categories.slice(...groups[group.value]):data.categories)){const entries=new Map();if(basic.checked||['Rifleman','Basic Equipment'].includes(mos.value)||['Headgear','Uniform','Vest','Backpack'].includes(cat))for(const v of q.equipment[cat]||[])v.trim()&&entries.set(v.trim(),'Basic / '+qual.value);for(const v of m.equipment[cat]||[])v.trim()&&entries.set(v.trim(),entries.has(v.trim())?'Basic + MOS':'MOS');const items=[...entries].filter(([v])=>v.toLowerCase().includes(search.value.toLowerCase())&&(!restricted.checked||v.includes(' | ')));if(!items.length)continue;count+=items.length;const details=add(list,'details');details.open=true;const heading=add(details,'summary',cat+' ('+items.length+')');heading.id='kg-category-'+cat.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');heading.dataset.searchHeading='2';heading.dataset.searchLabel=cat;lines.push('',cat);for(const [v,source] of items){const row=add(details,'div','','kg-item');const body=add(row,'div');const [name,...conditions]=v.split(' | ');add(body,'div',name);conditions.forEach(c=>add(body,'div',c,'kg-condition'));add(row,'small',source);lines.push('- '+v+' ['+source+']')}}
 status.textContent=count+' matching equipment entries';if(!count)add(list,'p','No matching equipment.');copyText=lines.join('\n');}
 [mos,group,basic,restricted].forEach(e=>e.addEventListener('change',render));search.addEventListener('input',render);expand.onclick=()=>list.querySelectorAll('details').forEach(d=>d.open=true);collapse.onclick=()=>list.querySelectorAll('details').forEach(d=>d.open=false);copy.onclick=async()=>{try{await navigator.clipboard.writeText(copyText);status.textContent='Equipment list copied.'}catch{status.textContent='Clipboard unavailable; select and copy the displayed text.'}};changeDivision();
 // Restore the exact equipment view from a global search result.
 const link=new URLSearchParams(location.search);
 const selectExisting=(control,value)=>{if(value&&Array.from(control.options).some(o=>o.value===value)){control.value=value;return true}return false};
 if(selectExisting(division,link.get('division')))changeDivision();
 if(selectExisting(qual,link.get('qualification'))&&division.value==='Warden')roles();
 selectExisting(mos,link.get('mos'));render();
 root.dataset.searchReady='true';
 document.dispatchEvent(new Event('sob:kit-ready'));
 }catch(e){root.textContent='Unable to load kit guide: '+e.message}
})();
