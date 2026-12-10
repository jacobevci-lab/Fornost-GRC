"use client";
import {useEffect,useRef} from 'react';
export function useRecordDialog<T extends HTMLElement = HTMLDivElement>(open:boolean,onClose:()=>void){
 const ref=useRef<T>(null);
 const close=useRef(onClose);
 useEffect(()=>{close.current=onClose},[onClose]);
 useEffect(()=>{
  const dialog=ref.current;
  if(!open||!dialog)return;
  const opener=document.activeElement instanceof HTMLElement?document.activeElement:null;
  const controls=()=>Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled):not([type="hidden"]),select:not(:disabled),textarea:not(:disabled),a[href],[tabindex="0"]')).filter(node=>!node.matches(':disabled')&&node.getClientRects().length>0);
  const keydown=(event:KeyboardEvent)=>{
   if(event.defaultPrevented||event.isComposing)return;
   const top=Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')).filter(node=>node.getClientRects().length>0).at(-1);
   if(top!==dialog)return;
   if(event.key==='Escape'){
    // Native listeners on the dialog run before React's delegated input handler.
    // Let an explicitly local, expanded combobox consume its first Escape.
    if(event.target instanceof Element&&event.target.matches('[role="combobox"][aria-expanded="true"]')&&event.target.closest('[data-escape-local][data-escape-layer]'))return;
    event.preventDefault();event.stopPropagation();close.current();return;
   }
   if(event.key!=='Tab')return;
   const fields=controls(),first=fields[0],last=fields.at(-1);
   if(!first){event.preventDefault();dialog.focus();return;}
   if(event.shiftKey&&(document.activeElement===first||!dialog.contains(document.activeElement))){event.preventDefault();last?.focus();}
   else if(!event.shiftKey&&(document.activeElement===last||!dialog.contains(document.activeElement))){event.preventDefault();first.focus();}
  };
  const firstField=controls().find(node=>['INPUT','SELECT','TEXTAREA'].includes(node.tagName));
  (firstField??controls()[0]??dialog).focus({preventScroll:true});
  dialog.addEventListener('keydown',keydown);
  return()=>{dialog.removeEventListener('keydown',keydown);if(opener?.isConnected)opener.focus({preventScroll:true});};
 },[open]);
 return ref;
}
