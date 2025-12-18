// store.js - state + persistence (localStorage + file payload)
import { safeParse, now } from "./utils.js";

const LS_KEY = "sla_board_state_v2";

export const DEFAULTS = {
  version: 2,
  settings: {
    refreshSec: 10,
    updateBehavior: "ask", // ask | reset | noreset
    colorBlind: false,
    lanes: false,
    locked: false,
    priorities: [
      { key:"P1", label:"P1", slaHours: 4 },
      { key:"P2", label:"P2", slaHours: 8 },
      { key:"P3", label:"P3", slaHours: 24 },
      { key:"P4", label:"P4", slaHours: 72 },
    ],
    colorStops: [
      { max: 0.50, name:"Healthy" },
      { max: 0.75, name:"Attention" },
      { max: 0.90, name:"At Risk" },
      { max: 1.00, name:"Critical" },
    ],
  },
  view: { x:0, y:0, zoom:1 },
  notes: []
};

const clone = (o)=> (typeof structuredClone==="function") ? structuredClone(o) : JSON.parse(JSON.stringify(o));

export function loadState(){
  const raw = localStorage.getItem(LS_KEY);
  const s = raw ? safeParse(raw, null) : null;
  if(!s || s.version !== 2) return clone(DEFAULTS);

  const merged = clone(DEFAULTS);
  merged.settings = { ...merged.settings, ...(s.settings||{}) };
  merged.view = { ...merged.view, ...(s.view||{}) };
  merged.notes = Array.isArray(s.notes) ? s.notes : [];
  return merged;
}
export function saveState(state){ localStorage.setItem(LS_KEY, JSON.stringify(state)); }
export function clearLocal(){ localStorage.removeItem(LS_KEY); }

export function makeFilePayload(state){
  return { schema:"sla-board", version: state.version, exportedAt: now(), settings: state.settings, view: state.view, notes: state.notes };
}
export function parseFilePayload(text){
  const parsed = safeParse(text, null);
  if(!parsed) return { ok:false, error:"Invalid JSON." };
  if(parsed.schema !== "sla-board") return { ok:false, error:"Unknown file schema (expected 'sla-board')." };
  if(parsed.version !== 2) return { ok:false, error:`Unsupported version (${parsed.version}).` };
  if(!Array.isArray(parsed.notes)) return { ok:false, error:"Invalid file: notes must be an array." };

  const next = clone(DEFAULTS);
  next.settings = { ...next.settings, ...(parsed.settings||{}) };
  next.view = { ...next.view, ...(parsed.view||{}) };
  next.notes = parsed.notes.map(n => ({ ...n, pos: n.pos || {x:20,y:20,z:1}, history: Array.isArray(n.history)?n.history:[] }));
  return { ok:true, state: next };
}
