// utils.js - small helpers
export const $ = (s, r=document) => r.querySelector(s);
export const $$ = (s, r=document) => Array.from(r.querySelectorAll(s));
export const clamp = (v,min,max)=>Math.max(min, Math.min(max,v));
export const now = ()=>Date.now();
export function safeParse(json, fallback){ try{return JSON.parse(json);}catch{return fallback;} }
export function uid(){ return "n_" + Math.random().toString(16).slice(2) + "_" + Date.now().toString(16); }
export function escapeHtml(s){ return String(s).replace(/[&<>"']/g,c=>({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c])); }
export function fmtLocal(ts){
  const d=new Date(ts); const p=n=>String(n).padStart(2,"0");
  return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
export function fmtShort(ts){
  const d=new Date(ts);
  return d.toLocaleString(undefined,{year:"numeric",month:"short",day:"2-digit",hour:"2-digit",minute:"2-digit"});
}
export function isValidOptionalUrl(v){
  v=(v||"").trim(); if(!v) return true;
  try{ new URL(v); return true; } catch { return false; }
}
