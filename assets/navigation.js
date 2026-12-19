/* Shared menu behavior for every public website language. */
(()=>{'use strict';
// The static Programs link still works without JavaScript.
function programsMenu(header){
 const link=header.querySelector('nav a[href$="/programs/"]');
 if(!link||header.querySelector('#programs-panel'))return;
 const trigger=document.createElement('button');
 trigger.type='button';
 trigger.textContent=link.textContent;
 trigger.setAttribute('aria-controls','programs-panel');
 trigger.setAttribute('aria-expanded','false');
 const panel=document.createElement('section');
 panel.id='programs-panel';
 panel.className='nav-panel';
 panel.hidden=true;
 panel.setAttribute('aria-label',trigger.textContent);
 const list=document.createElement('ul'),item=document.createElement('li'),guide=document.createElement('a');
 guide.href=link.href;
 guide.textContent='Beside You';
 guide.lang='en';
 item.append(guide);list.append(item);panel.append(list);
 link.replaceWith(trigger);
 header.append(panel);
 function measure(){
  if(!panel.hidden)header.style.setProperty('--panel-height',panel.offsetHeight+'px');
 }
 function close(){
  if(panel.hidden)return;
  panel.hidden=true;
  trigger.setAttribute('aria-expanded','false');
  if(!header.querySelector('.nav-panel:not([hidden])'))header.style.setProperty('--panel-height','0px');
 }
 function open(){
  header.querySelectorAll('[data-panel][aria-expanded="true"]').forEach(other=>{
   other.setAttribute('aria-expanded','false');
   document.getElementById(other.dataset.panel).hidden=true;
  });
  trigger.setAttribute('aria-expanded','true');
  panel.hidden=false;
  measure();
 }
 trigger.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse')open()});
 trigger.addEventListener('click',e=>{if(e.pointerType==='mouse'||panel.hidden)open();else close()});
 trigger.addEventListener('keydown',e=>{
  if(e.key==='ArrowDown'||(e.key==='Tab'&&!e.shiftKey&&!panel.hidden)){
   e.preventDefault();open();guide.focus();
  }
 });
 guide.addEventListener('keydown',e=>{
  if(e.key==='Tab'){
   e.preventDefault();close();
   (e.shiftKey?trigger:trigger.nextElementSibling||trigger).focus();
  }
 });
 header.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!panel.hidden){close();trigger.focus()}
 });
 for(const target of header.querySelectorAll('[data-panel],[data-menu-only],.site-wordmark,.header-tools button')){
  target.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse')close()});
  target.addEventListener('focus',close);
  target.addEventListener('click',close,true);
 }
 let timer;
 header.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse')timer=setTimeout(close,150)});
 header.addEventListener('pointerenter',()=>clearTimeout(timer));
 document.addEventListener('pointerdown',e=>{if(!header.contains(e.target))close()});
 document.addEventListener('focusin',e=>{if(!header.contains(e.target))close()});
 window.addEventListener('resize',measure);
}
function start(){
 const header=document.querySelector('.site-header');if(!header)return;
 programsMenu(header);
 const style=document.createElement('style');style.id='scroll-menu-style';
 style.textContent=`.site-header{transition:transform .22s ease;will-change:transform}.site-header.scroll-menu-hidden{transform:translateY(calc(-100% - 2px))}.site-header #search-panel{left:clamp(8px,2vw,24px);right:clamp(8px,2vw,24px);border:1px solid #e7dfcb;border-radius:28px;box-shadow:0 16px 44px #16372c24}.site-header #search-panel input[type=search]{border-radius:12px}@media(max-width:600px){.site-header #search-panel{border-radius:20px}}.nav-reveal-zone{display:none;position:fixed;top:0;left:0;right:0;height:var(--site-header-height,76px);z-index:21;pointer-events:none}@media(hover:hover){html.nav-menu-hidden .nav-reveal-zone{display:block;pointer-events:auto}}@media(prefers-reduced-motion:reduce){.site-header{transition:none}}@media print{.site-header.scroll-menu-hidden{transform:none}.nav-reveal-zone{display:none!important}}`;
 document.head.append(style);
 const revealZone=document.createElement('div');revealZone.className='nav-reveal-zone';revealZone.setAttribute('aria-hidden','true');document.body.append(revealZone);
 let lastY=Math.max(0,window.scrollY),travel=0,direction=0,scheduled=false,pointerInMenu=false;
 function show(){header.classList.remove('scroll-menu-hidden');document.documentElement.classList.remove('nav-menu-hidden')}
 function hide(){header.classList.add('scroll-menu-hidden');document.documentElement.classList.add('nav-menu-hidden')}
 function protectedMenu(){return pointerInMenu||header.contains(document.activeElement)||!!header.querySelector('[aria-expanded="true"]')||!!document.querySelector('dialog[open]')}
 function update(){scheduled=false;const max=Math.max(0,document.documentElement.scrollHeight-window.innerHeight),y=Math.min(max,Math.max(0,window.scrollY)),delta=y-lastY;lastY=y;
  if(y<=12||protectedMenu()){show();travel=0;direction=0;return}
  if(Math.abs(delta)<1)return;const next=delta>0?1:-1;if(next!==direction){travel=0;direction=next}travel+=Math.abs(delta);
  if(travel<10)return;if(direction>0)show();else hide();travel=0;
 }
 window.addEventListener('scroll',()=>{if(!scheduled){scheduled=true;requestAnimationFrame(update)}},{passive:true});
 header.addEventListener('pointerenter',event=>{if(event.pointerType!=='touch'){pointerInMenu=true;show()}});
 header.addEventListener('pointerleave',()=>{pointerInMenu=false});
 revealZone.addEventListener('pointerenter',event=>{if(event.pointerType!=='touch')show()});
 header.addEventListener('focusin',show);
 new MutationObserver(()=>{if(protectedMenu())show()}).observe(header,{subtree:true,attributes:true,attributeFilter:['aria-expanded']});
 document.addEventListener('keydown',event=>{if(event.key==='Tab')show()});
 window.addEventListener('pageshow',()=>{lastY=Math.max(0,window.scrollY);travel=0;direction=0;show()});
 show();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();

