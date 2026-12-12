import { onMounted, onUnmounted, ref, useTemplateRef, watch, type Ref } from 'vue';

const preference='cbg-library/motion';
const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
const enabled=ref(true);
let flight:Animation|undefined;
try { enabled.value=localStorage.getItem(preference)!=='off'; } catch { /* Storage is optional. */ }

export function useMotion(){
  function sync(){
    const still=reduced.matches||!enabled.value;
    document.documentElement.toggleAttribute('data-still',still);
    if(still)flight?.cancel();
  }
  sync();
  onMounted(()=>reduced.addEventListener('change',sync));
  onUnmounted(()=>reduced.removeEventListener('change',sync));
  function toggle(){
    enabled.value=!enabled.value;
    sync();
    try { localStorage.setItem(preference,enabled.value?'on':'off'); } catch { /* Session only. */ }
  }
  return {enabled,toggle};
}

function canAnimate(){
  return !document.hidden&&!document.documentElement.hasAttribute('data-still');
}

// Animate just the emblem. Full-page snapshots can swallow the next click and
// animating the actual table cell would clip it at the scroll container's edge.
export async function changeAccount(trigger:HTMLElement|null,update:()=>Promise<void>){
  flight?.cancel();
  const seal=()=>document.querySelector<SVGSVGElement>('.account-id .seal')
    ??trigger?.closest('tr')?.querySelector<SVGSVGElement>('.seal');
  const from=canAnimate()?seal()?.getBoundingClientRect():null;
  await update();
  if(!from?.width||from.bottom<0||from.top>innerHeight||!canAnimate())return;
  const target=seal();
  if(!target?.isConnected)return;
  const to=target.getBoundingClientRect();
  if(!to.width||to.bottom<0||to.top>innerHeight)return;
  const copy=target.cloneNode(true) as SVGSVGElement;
  Object.assign(copy.style,{position:'fixed',pointerEvents:'none',zIndex:2,
    top:to.y+'px',left:to.x+'px',width:to.width+'px',height:to.height+'px',transformOrigin:'top left'});
  document.body.append(copy);
  const animation=copy.animate([
    {transform:`translate(${from.x-to.x}px,${from.y-to.y}px) scale(${from.width/to.width})`},
    {transform:'none'}
  ],{duration:310,easing:'cubic-bezier(.23,.8,.3,1)'});
  flight=animation;
  target.style.visibility='hidden';
  const cancel=()=>animation.cancel();
  window.addEventListener('wheel',cancel,{passive:true});
  window.addEventListener('touchmove',cancel,{passive:true});
  try { await animation.finished; }
  catch (err) { if(!(err instanceof DOMException&&err.name==='AbortError'))throw err; }
  finally {
    copy.remove();
    target.style.removeProperty('visibility');
    window.removeEventListener('wheel',cancel);
    window.removeEventListener('touchmove',cancel);
    if(flight===animation)flight=undefined;
  }
}

// offset* gives local coordinates, unaffected by scrolling and entrance transforms.
export function useTabLine(active:Ref){
  const nav=useTemplateRef<HTMLElement>('tabLine');
  let observer:ResizeObserver;
  function align(){
    const el=nav.value;
    const tab=el?.querySelector<HTMLElement>('[aria-current], [aria-pressed=true]');
    if(!el||!tab||!tab.offsetWidth)return;
    const {offsetLeft:x,offsetTop:y,offsetWidth:w,offsetHeight:h}=tab;
    el.style.setProperty('--tab-x',x+'px');
    el.style.setProperty('--tab-y',y+h-2+'px');
    el.style.setProperty('--tab-width',w+'px');
  }
  onMounted(()=>{
    observer=new ResizeObserver(align);
    observer.observe(nav.value!);
    for(const child of Array.from(nav.value!.children))observer.observe(child);
    align();
  });
  watch(active,align,{flush:'post'});
  onUnmounted(()=>observer.disconnect());
}

// Keep native focus trapping and the backdrop until the short exit finishes.
// Waiting on the dialog itself avoids blocking on child effects or a fixed timer.
export async function dismiss(dialog?:HTMLDialogElement|null){
  if(!dialog?.open||dialog.hasAttribute('data-closing'))return;
  if(canAnimate()){
    dialog.setAttribute('data-closing','');
    await Promise.allSettled(dialog.getAnimations().map(a=>a.finished));
    dialog.removeAttribute('data-closing');
  }
  dialog.close();
}
