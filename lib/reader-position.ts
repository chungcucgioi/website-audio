// The offset is a UTF-16 position within the bounded page, independent of line wrapping.
export type ReaderPosition = {offset:number|null, top:number, scrollY:number, fontSize:number};
export function validPosition(value:any): value is ReaderPosition {
  return !!value && (value.offset===null || (Number.isInteger(value.offset) && value.offset>=0 && value.offset<=98304))
    && Number.isFinite(value.top) && Math.abs(value.top)<=10000000
    && Number.isFinite(value.scrollY) && value.scrollY>=0 && value.scrollY<=10000000
    && Number.isInteger(value.fontSize) && value.fontSize>=16 && value.fontSize<=28;
}
function textNodes(el:HTMLElement) {
  const walker=document.createTreeWalker(el, NodeFilter.SHOW_TEXT), nodes:Text[]=[];
  while(walker.nextNode()) if(walker.currentNode.textContent?.length) nodes.push(walker.currentNode as Text);
  return nodes;
}
function characterRect(node:Text, offset:number) {
  const range=document.createRange();
  range.setStart(node,offset); range.setEnd(node,offset+1);
  return range.getBoundingClientRect();
}
export function capturePosition(el:HTMLElement|null,fontSize:number):ReaderPosition {
  const result:ReaderPosition={offset:null,top:0,scrollY:Math.max(0,window.scrollY||0),fontSize};
  if(!el || !result.scrollY) return result;
  const target=parseFloat(getComputedStyle(el).getPropertyValue('--reader-header-offset')) || 0;
  if(el.getBoundingClientRect().top>target) return result;
  let base=0;
  const nodes=textNodes(el);
  for(const node of nodes) {
    if(characterRect(node,node.length-1).bottom>=target || node===nodes.at(-1)){
      let lo=0,hi=node.length-1;
      while(lo<hi){const mid=Math.floor((lo+hi)/2);if(characterRect(node,mid).bottom<target)lo=mid+1;else hi=mid}
      const rect=characterRect(node,lo);
      if(rect.height) return {...result,offset:base+lo,top:rect.top};
    }
    base+=node.length;
  }
  return result;
}
export function restorePosition(el:HTMLElement|null,position:ReaderPosition|null) {
  let y=position?.scrollY||0;
  if(el && position && position.offset!==null){
    let i=position.offset;
    for(const node of textNodes(el)){
      if(i<node.length){const rect=characterRect(node,i);if(rect.height)y=window.scrollY+rect.top-position.top;break}
      i-=node.length;
    }
  }
  window.scrollTo({top:Math.max(0,y),behavior:'instant'});
}
