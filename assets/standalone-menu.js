/* Keep the standalone menu usable with mouse, click, touch, and keyboard. */
(()=>{'use strict';
const menu=document.querySelector('.allyspan-compact-nav');
if(!menu)return;
const top=menu.querySelector('.acn-toggle'),programs=menu.querySelector('.acn-programs');
if(!top||!programs)return;
const state=new Map();
for(const item of [top,programs]){
 const trigger=item.firstElementChild;
 const s={hover:false,timer:0};
 state.set(item,s);
 function cancel(){clearTimeout(s.timer)}
 function close(){cancel();s.hover=false;item.open=false}
 trigger.addEventListener('pointerenter',event=>{
  if(event.pointerType!=='mouse')return;
  cancel();
  if(!item.open){s.hover=true;item.open=true}
 });
 item.addEventListener('pointerenter',event=>{if(event.pointerType==='mouse')cancel()});
 item.addEventListener('pointerleave',event=>{
  if(event.pointerType!=='mouse'||!s.hover)return;
  cancel();
  s.timer=setTimeout(()=>{if(s.hover&&!item.contains(document.activeElement))close()},180);
 });
 trigger.addEventListener('click',event=>{
  cancel();
  if(event.pointerType==='mouse'&&s.hover&&item.open){event.preventDefault();s.hover=false}
  else s.hover=false;
 });
 item.addEventListener('toggle',()=>{if(!item.open){cancel();s.hover=false;if(item===top)programs.open=false}});
}
function dismiss(item){const s=state.get(item);clearTimeout(s.timer);s.hover=false;item.open=false}
menu.addEventListener('keydown',event=>{
 if(event.key!=='Escape'||!top.open)return;
 const item=programs.open?programs:top;
 event.preventDefault();dismiss(item);item.firstElementChild.focus();
});
document.addEventListener('pointerdown',event=>{if(top.open&&!menu.contains(event.target)){dismiss(programs);dismiss(top)}});
})();
