/* Site-wide public search. The query stays in this browser. */
(()=>{
'use strict';
const records=window.AllyspanPublicIndex;
if(!Array.isArray(records)||!records.length)return;
const header=document.querySelector('.site-header'),panel=header?.querySelector('#search-panel');
const form=panel?.querySelector('form.search-form'),input=form?.querySelector('input[type=search]');
const list=panel?.querySelector('.search-results');
if(!input||!list)return;
const language=document.documentElement.lang.toLowerCase();
const labels=language.startsWith('es')?{none:'No se encontraron páginas relacionadas.',topic:'Beside You · Recursos',site:'Allyspan'}:language.startsWith('zh')?{none:'没有找到相关页面。',topic:'Beside You · 资源指南',site:'Allyspan'}:{none:'No matching pages found.',topic:'Beside You · Benefits guide',site:'Allyspan'};
const key=s=>s.toLowerCase().normalize('NFD').replace(/\p{M}+/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const stop=new Set(['and','or','for','the','a','an','of','to','in','me','can','do','how','i','y','o','el','la','de','para','que','un','una']);
const prepared=records.filter(r=>Array.isArray(r)&&typeof r[0]==='string'&&/^\/(?!\/)/.test(r[0])).map(r=>({r,t:key(r[1]),a:key(r[3]),b:key(r[2]+' '+r[4])}));
function rank(entry,terms,phrase){
 let score=0;
 for(const word of terms){
  const exact=entry.t.split(' ').includes(word);
  if(exact)score+=32;
  else if(entry.t.includes(word))score+=19;
  else if(entry.a.split(' ').includes(word))score+=13;
  else if(entry.a.includes(word))score+=9;
  else if(entry.b.includes(word))score+=4;
  else return -1;
 }
 if(phrase&&entry.t===phrase)score+=35;
 else if(phrase&&entry.t.includes(phrase))score+=15;
 if(entry.r[5])score+=4;
 return score;
}
function render(){
 list.replaceChildren();
 const phrase=key(input.value).slice(0,90);
 if(!phrase)return;
 const all=phrase.split(' ').filter(Boolean), reduced=all.filter(x=>!stop.has(x));
 const terms=reduced.length?reduced:all;
 const results=prepared.map(e=>[rank(e,terms,terms.join(' ')),e.r]).filter(([s])=>s>=0).sort((a,b)=>b[0]-a[0]).slice(0,8);
 if(!results.length){const li=document.createElement('li');li.textContent=labels.none;list.append(li);return;}
 for(const [,r] of results){
  const li=document.createElement('li'),a=document.createElement('a'),hint=document.createElement('small');
  a.href=r[0];a.textContent=r[1];hint.textContent=r[5]?labels.topic:r[2]||labels.site;
  a.style.display='block';hint.style.display='block';hint.style.margin='0';
  li.append(a,hint);list.append(li);
 }
}
// Override older page-specific search lists at capture time; they remain a fallback.
header.addEventListener('input',e=>{if(e.target!==input)return;e.stopImmediatePropagation();render()},true);
input.addEventListener('keydown',e=>{if(e.key!=='ArrowDown')return;const first=list.querySelector('a');if(first){e.preventDefault();first.focus()}});
form.addEventListener('submit',e=>{e.preventDefault();const first=list.querySelector('a');if(first)first.focus()});
if(input.value)render();
function revealTopic(){
 const id=location.hash.slice(1);
 if(!/^beside-(?:topic|extra)-\d+$/.test(id))return;
 const d=document.getElementById(id);
 if(d?.tagName!=='DETAILS')return;
 d.open=true;
 requestAnimationFrame(()=>d.scrollIntoView({block:'start'}));
}
revealTopic();
addEventListener('hashchange',revealTopic);
})();
