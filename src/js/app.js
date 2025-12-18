// app.js - main controller
import { $, $$, clamp, now, uid, escapeHtml, fmtLocal, fmtShort, isValidOptionalUrl } from "./utils.js";
import { DEFAULTS, loadState, saveState, makeFilePayload, parseFilePayload, clearLocal } from "./store.js";

let state = loadState();
let editingUid = null;
let updatingUid = null;
let zCounter = 10;
let tickTimer = null;
let saveQueued = false;
let drag = null;
let spaceDown = false;

// ---- DOM refs ----
const dom = {
  board: $("#board"), grid: $("#grid"), notes: $("#notes"), lanes: $("#lanes"),
  resolved: document.querySelector(".resolved"), resolvedBody: $("#resolvedBody"), resolvedCount: $("#resolvedCount"), btnToggleResolved: $("#btnToggleResolved"),
  fStatus: $("#fStatus"), fPriority: $("#fPriority"), fOwner: $("#fOwner"), fText: $("#fText"),
  mTotal: $("#mTotal"), mRisk: $("#mRisk"), mCrit: $("#mCrit"), mBreach: $("#mBreach"),
  toast: $("#toast"),
  btnAdd: $("#btnAdd"), btnSettings: $("#btnSettings"), btnReset: $("#btnReset"),
  btnLanes: $("#btnLanes"), btnCB: $("#btnCB"), btnLock: $("#btnLock"),
  btnZoomOut: $("#btnZoomOut"), btnZoomIn: $("#btnZoomIn"), btnCenter: $("#btnCenter"),
  btnSaveFile: $("#btnSaveFile"), btnLoadFile: $("#btnLoadFile"), fileInput: $("#fileInput"),

  dlgAlert: $("#dlgAlert"), alertTitle: $("#alertTitle"), alertBody: $("#alertBody"), btnCloseAlert: $("#btnCloseAlert"), btnOkAlert: $("#btnOkAlert"),
  dlgTicket: $("#dlgTicket"), dlgTitle: $("#dlgTitle"), btnCloseTicket: $("#btnCloseTicket"), btnSave: $("#btnSave"),
  btnDelete: $("#btnDelete"), btnCloseTicketStatus: $("#btnCloseTicketStatus"), btnUpdate: $("#btnUpdate"),
  dlgHint: $("#dlgHint"), historyWrap: $("#historyWrap"), history: $("#history"),

  tId: $("#tId"), tPriority: $("#tPriority"), tOwner: $("#tOwner"), tAssignee: $("#tAssignee"),
  tCreated: $("#tCreated"), tDesc: $("#tDesc"), tLink: $("#tLink"), tTags: $("#tTags"), tSlaOverride: $("#tSlaOverride"),

  dlgUpdate: $("#dlgUpdate"), btnCloseUpdate: $("#btnCloseUpdate"), btnCancelUpdate: $("#btnCancelUpdate"), btnApplyUpdate: $("#btnApplyUpdate"),
  uComment: $("#uComment"), uReset: $("#uReset"), uTarget: $("#uTarget"),

  dlgSettings: $("#dlgSettings"), btnCloseSettings: $("#btnCloseSettings"), btnSettingsCancel: $("#btnSettingsCancel"), btnSettingsSave: $("#btnSettingsSave"),
  sRefresh: $("#sRefresh"), sUpdateBehavior: $("#sUpdateBehavior"), sColorBlind: $("#sColorBlind"), sLanes: $("#sLanes"), sLocked: $("#sLocked"),
  slaP1: $("#slaP1"), slaP2: $("#slaP2"), slaP3: $("#slaP3"), slaP4: $("#slaP4"),
};

// ---- UI helpers ----
function toast(msg){
  dom.toast.textContent = msg;
  dom.toast.classList.add("on");
  clearTimeout(toast._t);
  toast._t = setTimeout(()=> dom.toast.classList.remove("on"), 1600);
}
function showAlert(title, messages){
  dom.alertTitle.textContent = title || "Fix the following";
  dom.alertBody.innerHTML = "";
  const items = Array.isArray(messages) ? messages : [String(messages)];
  for(const msg of items){
    const d = document.createElement("div");
    d.className = "alert-item";
    d.textContent = msg;
    dom.alertBody.appendChild(d);
  }
  dom.dlgAlert.showModal();
}
function closeAlert(){ dom.dlgAlert.close(); }
dom.btnCloseAlert.addEventListener("click", closeAlert);
dom.btnOkAlert.addEventListener("click", closeAlert);

// ---- SLA helpers ----
const getPriority = (k)=> state.settings.priorities.find(p=>p.key===k) || state.settings.priorities[0];
function resolveSlaHours(note){ return note.slaOverrideHours && Number(note.slaOverrideHours)>0 ? Number(note.slaOverrideHours) : Number(getPriority(note.priority).slaHours); }
function computeSla(note){
  const slaH = resolveSlaHours(note);
  const start = note.slaStartAt ?? note.createdAt;
  const elapsedMs = (note.status==="closed") ? ((note.closedAt ?? start) - start) : (now()-start);
  const used = elapsedMs / (slaH*36e5 || 1);
  return { slaH, start, elapsedMs, used };
}
function statusFromUsed(used){
  if(used>1) return { bucket:"breached", label:"Breached" };
  const s=state.settings.colorStops;
  if(used<=s[0].max) return { bucket:"ok", label:s[0].name };
  if(used<=s[1].max) return { bucket:"warn", label:s[1].name };
  if(used<=s[2].max) return { bucket:"risk", label:s[2].name };
  return { bucket:"crit", label:s[3].name };
}
function colorFor(bucket){
  const cb=!!state.settings.colorBlind;
  const css=getComputedStyle(document.documentElement);
  if(bucket==="closed") return css.getPropertyValue("--closed");
  if(!cb){
    if(bucket==="ok") return css.getPropertyValue("--ok");
    if(bucket==="warn") return css.getPropertyValue("--warn");
    if(bucket==="risk") return css.getPropertyValue("--risk");
    if(bucket==="crit") return css.getPropertyValue("--crit");
    if(bucket==="breached") return css.getPropertyValue("--breach");
  }else{
    if(bucket==="ok") return css.getPropertyValue("--cb-ok");
    if(bucket==="warn") return css.getPropertyValue("--cb-warn");
    if(bucket==="risk") return css.getPropertyValue("--cb-risk");
    if(bucket==="crit") return css.getPropertyValue("--cb-crit");
    if(bucket==="breached") return css.getPropertyValue("--cb-breach");
  }
  return "#999";
}

// ---- View ----
function applyView(){
  const {x,y,zoom}=state.view;
  const t=`translate(${x}px, ${y}px) scale(${zoom})`;
  dom.grid.style.transform=t; dom.notes.style.transform=t; dom.lanes.style.transform=t;
}
function screenToWorld(sx,sy){
  const r=dom.board.getBoundingClientRect();
  const {x,y,zoom}=state.view;
  return { wx:(sx-r.left-x)/zoom, wy:(sy-r.top-y)/zoom };
}
function setZoom(next, ax=null, ay=null){
  const r=dom.board.getBoundingClientRect();
  const old=state.view.zoom;
  const z=clamp(next, .4, 2.2);
  if(Math.abs(z-old)<1e-6) return;
  const cx=ax ?? (r.left+r.width/2), cy=ay ?? (r.top+r.height/2);
  const before=screenToWorld(cx,cy);
  state.view.zoom=z;
  const r2=dom.board.getBoundingClientRect();
  state.view.x = cx - r2.left - before.wx*z;
  state.view.y = cy - r2.top - before.wy*z;
  applyView(); scheduleSave();
}

// ---- Filters + metrics ----
function rebuildOwnerFilter(){
  const owners=new Set(state.notes.map(n=>(n.owner||"").trim()).filter(Boolean));
  const assignees=new Set(state.notes.map(n=>(n.assignee||"").trim()).filter(Boolean));
  const all=[...owners,...assignees].sort((a,b)=>a.localeCompare(b));
  dom.fOwner.innerHTML = `<option value="all">Owner: All</option>` + all.map(o=>`<option value="${escapeHtml(o)}">${escapeHtml(o)}</option>`).join("");
}
function noteMatchesFilters(n){
  const fs=dom.fStatus.value, fp=dom.fPriority.value, fo=dom.fOwner.value, ft=dom.fText.value.trim().toLowerCase();
  if(fs!=="all" && n.status!==fs) return false;
  if(fp!=="all" && n.priority!==fp) return false;
  if(fo!=="all" && n.owner!==fo && n.assignee!==fo) return false;
  if(ft){
    const hay=[n.ticketId,n.owner,n.assignee,(n.tags||[]).join(","),n.priority].join(" ").toLowerCase();
    if(!hay.includes(ft)) return false;
  }
  return true;
}
function refreshMetrics(){
  const visible=state.notes.filter(noteMatchesFilters);
  let risk=0, crit=0, breach=0;
  for(const n of visible){
    if(n.status==="closed") continue;
    const {used}=computeSla(n);
    if(used>1) breach++; else if(used>=.91) crit++; else if(used>=.76) risk++;
  }
  dom.mTotal.textContent=visible.length;
  dom.mRisk.textContent=risk;
  dom.mCrit.textContent=crit;
  dom.mBreach.textContent=breach;
}

// ---- Notes render ----
function makeNoteEl(note, {resolved=false}={}){
  const el=document.createElement("div");
  el.className="note"; el.dataset.uid=note.uid; el.tabIndex=0;
  const rot=((parseInt(note.uid.slice(-2),16)||7)%7-3)*.25;
  el.style.setProperty("--rot", `${rot}deg`);
  el.innerHTML = `
    <div class="head"><div class="ticket"><div class="id"></div><div class="meta"></div></div><div class="pill" data-pill></div></div>
    <div class="body">
      <div class="desc"></div>
      <div class="row"><span>Created</span><strong data-created></strong></div>
      <div class="row"><span>SLA</span><strong data-sla></strong></div>
      <div class="row"><span>Used</span><strong data-used></strong></div>
    </div>
    <div class="actions">
      <button class="mini" data-act="edit">Edit</button>
      <button class="mini" data-act="update">Update</button>
      <button class="mini danger" data-act="close">Close</button>
      <button class="mini" data-act="link">Open ↗</button>
    </div>`;
  if(!resolved) el.addEventListener("pointerdown", onNotePointerDown);
  el.addEventListener("dblclick", ()=>openTicketModal(note.uid));
  el.addEventListener("keydown",(e)=>{ if(e.key==="Enter") openTicketModal(note.uid); });
  el.addEventListener("click",(e)=>{
    const btn=e.target.closest("button[data-act]"); if(!btn) return;
    if(state.settings.locked && btn.dataset.act!=="link"){ showAlert("Board is locked", ["Unlock to modify tickets."]); return; }
    const act=btn.dataset.act;
    if(act==="edit") openTicketModal(note.uid);
    if(act==="update") openUpdateModal(note.uid);
    if(act==="close") closeTicket(note.uid);
    if(act==="link"){
      const n=state.notes.find(x=>x.uid===note.uid);
      if(n?.link) window.open(n.link,"_blank","noopener,noreferrer"); else showAlert("No link provided", ["This ticket has no URL set."]);
    }
  });
  return el;
}
function renderNote(el, note){
  if(note.status!=="closed"){
    el.style.left=note.pos.x+"px"; el.style.top=note.pos.y+"px"; el.style.zIndex=String(note.pos.z||1);
  }
  el.querySelector(".id").textContent = note.ticketId || "(no id)";
  const meta=[];
  meta.push(`<span class="pill">${escapeHtml(note.priority)}</span>`);
  meta.push(`<span class="pill">${escapeHtml(note.owner||"—")}</span>`);
  if(note.assignee) meta.push(`<span class="pill">→ ${escapeHtml(note.assignee)}</span>`);
  if(note.tags?.length) meta.push(`<span class="pill">#${escapeHtml(note.tags.join(","))}</span>`);
  el.querySelector(".meta").innerHTML = meta.join(" ");
  el.querySelector(".desc").textContent = note.desc || "";
  el.dataset.status = note.status;

  const {slaH, used}=computeSla(note);
  const usedPct=used*100;
  const bucket = note.status==="closed" ? {bucket:"closed", label:"Resolved"} : statusFromUsed(used);
  el.classList.toggle("breached", note.status!=="closed" && bucket.bucket==="breached");
  const base=colorFor(bucket.bucket);
  el.style.background = `linear-gradient(180deg, rgba(255,255,255,.38), rgba(255,255,255,.15)), ${base}`;
  el.querySelector("[data-pill]").textContent=bucket.label;
  el.querySelector("[data-created]").textContent=fmtShort(note.createdAt);
  el.querySelector("[data-sla]").textContent=`${slaH}h`;
  el.querySelector("[data-used]").textContent = note.status==="closed" ? `${usedPct.toFixed(0)}% (frozen)` : `${usedPct.toFixed(0)}%`;

  const upd=el.querySelector('button[data-act="update"]');
  upd.disabled = (note.status==="closed");
  const closeBtn=el.querySelector('button[data-act="close"]');
  closeBtn.textContent = (note.status==="closed") ? "Reopen" : "Close";
  closeBtn.classList.toggle("danger", note.status!=="closed");
}
function renderAll(){
  const openNotes=state.notes.filter(n=>n.status!=="closed");
  const closedNotes=state.notes.filter(n=>n.status==="closed");

  // open layer
  const existing=new Map($$(".note", dom.notes).map(el=>[el.dataset.uid, el]));
  for(const n of openNotes) if(!existing.has(n.uid)) dom.notes.appendChild(makeNoteEl(n,{resolved:false}));
  for(const [id,el] of existing) if(!openNotes.some(n=>n.uid===id)) el.remove();
  for(const el of $$(".note", dom.notes)){
    const n=openNotes.find(x=>x.uid===el.dataset.uid); if(!n) continue;
    renderNote(el,n);
    el.style.display = noteMatchesFilters(n) ? "" : "none";
  }

  // resolved tray
  dom.resolvedBody.innerHTML="";
  dom.resolvedCount.textContent=String(closedNotes.length);
  closedNotes.sort((a,b)=>(b.closedAt||0)-(a.closedAt||0));
  for(const n of closedNotes){
    if(!noteMatchesFilters(n)) continue;
    const el=makeNoteEl(n,{resolved:true});
    renderNote(el,n);
    dom.resolvedBody.appendChild(el);
  }

  refreshMetrics();
  rebuildOwnerFilter();
}

// ---- Dragging open notes ----
function onNotePointerDown(e){
  if(state.settings.locked) return;
  if(e.target.closest("button")) return;
  const el=e.currentTarget;
  el.setPointerCapture(e.pointerId);
  const id=el.dataset.uid;
  const n=state.notes.find(x=>x.uid===id); if(!n) return;
  zCounter=Math.max(zCounter, (n.pos.z||1))+1; n.pos.z=zCounter; el.style.zIndex=String(n.pos.z);
  const {wx,wy}=screenToWorld(e.clientX,e.clientY);
  drag={type:"note", uid:id, offsetX: wx-n.pos.x, offsetY: wy-n.pos.y};
  e.preventDefault();
}
function onPointerMove(e){
  if(!drag) return;
  if(drag.type==="note"){
    const n=state.notes.find(x=>x.uid===drag.uid); if(!n) return;
    const {wx,wy}=screenToWorld(e.clientX,e.clientY);
    n.pos.x=Math.round(wx-drag.offsetX); n.pos.y=Math.round(wy-drag.offsetY);
    const el=dom.notes.querySelector(`.note[data-uid="${drag.uid}"]`);
    if(el){ el.style.left=n.pos.x+"px"; el.style.top=n.pos.y+"px"; }
    scheduleSave();
  }
  if(drag.type==="pan"){
    state.view.x = drag.startX + (e.clientX - drag.panStartClientX);
    state.view.y = drag.startY + (e.clientY - drag.panStartClientY);
    applyView(); scheduleSave();
  }
}
function onPointerUp(){ drag=null; }

// ---- Forms ----
function validateTicketForm(){
  const errs=[];
  if(!dom.tId.value.trim()) errs.push("Ticket ID is required.");
  if(!dom.tPriority.value) errs.push("Priority is required.");
  if(!dom.tOwner.value.trim()) errs.push("Owner is required.");
  if(!dom.tCreated.value) errs.push("Created date/time is required.");
  if(dom.tDesc.value.trim().length>200) errs.push("Description must be ≤ 200 characters.");
  if(!isValidOptionalUrl(dom.tLink.value)) errs.push("Link must be a valid URL (or left empty).");
  const so=dom.tSlaOverride.value.trim();
  if(so){
    const num=Number(so);
    if(Number.isNaN(num) || num<0) errs.push("SLA override must be a number ≥ 0 (or empty).");
  }
  return { ok: errs.length===0, errors: errs };
}
function pickNewNotePosition(){
  const r=dom.board.getBoundingClientRect();
  const {wx,wy}=screenToWorld(r.left+60, r.top+140);
  const off=(state.notes.length%6)*22;
  zCounter+=1;
  return { x:Math.round(wx+off), y:Math.round(wy+off), z:zCounter };
}
function openTicketModal(uidToEdit=null){
  editingUid=uidToEdit;
  const isEdit=!!uidToEdit;
  dom.dlgTitle.textContent=isEdit ? "Edit Ticket" : "Add Ticket";
  dom.btnDelete.style.display=isEdit?"":"none";
  dom.btnCloseTicketStatus.style.display=isEdit?"":"none";
  dom.btnUpdate.style.display=isEdit?"":"none";
  dom.historyWrap.style.display=isEdit?"":"none";
  dom.dlgHint.textContent=isEdit ? "Closed tickets are shown in the Resolved tray at the bottom." : "Only ID, priority, owner, and created time are required.";
  const n=isEdit ? state.notes.find(x=>x.uid===uidToEdit) : null;
  dom.tId.value=n?.ticketId??"";
  dom.tPriority.value=n?.priority??state.settings.priorities[0].key;
  dom.tOwner.value=n?.owner??"";
  dom.tAssignee.value=n?.assignee??"";
  dom.tCreated.value=fmtLocal(n?.createdAt ?? now());
  dom.tDesc.value=n?.desc??"";
  dom.tLink.value=n?.link??"";
  dom.tTags.value=(n?.tags??[]).join(", ");
  dom.tSlaOverride.value = (n && n.slaOverrideHours != null) ? String(n.slaOverrideHours) : "";

  if(isEdit){
    const h=(n.history||[]).slice().sort((a,b)=>b.at-a.at);
    dom.history.innerHTML = h.length ? h.map(ev=>{
      const icon=ev.type==="create"?"🟢":ev.type==="update"?"🟡":ev.type==="close"?"✅":"✏️";
      const msg=ev.type==="update"
        ? `Update${ev.reset?" (reset SLA)":""}${ev.comment?": "+escapeHtml(ev.comment):""}`
        : ev.type==="close"
          ? `Resolved${ev.comment?": "+escapeHtml(ev.comment):""}`
          : (ev.type==="edit" ? "Edited" : "Created");
      return `<div style="padding:8px 10px; border:1px solid rgba(255,255,255,.14); border-radius:12px; background:rgba(0,0,0,.14); margin:8px 0;">
        <div style="display:flex; justify-content:space-between; gap:10px;"><div>${icon} <strong>${msg}</strong></div><div style="color:rgba(255,255,255,.70)">${fmtShort(ev.at)}</div></div>
      </div>`;
    }).join("") : `<div class="hint">No history yet.</div>`;
    dom.btnCloseTicketStatus.textContent = (n.status==="closed") ? "Reopen Ticket" : "Close Ticket";
    dom.btnCloseTicketStatus.classList.toggle("danger", n.status!=="closed");
  }
  dom.dlgTicket.showModal();
  dom.tId.focus();
}
function closeTicketModal(){ dom.dlgTicket.close(); editingUid=null; }

function upsertTicket(){
  const v=validateTicketForm();
  if(!v.ok){ showAlert("Please correct the following", v.errors); return; }

  const isEdit=!!editingUid;
  const createdAt=new Date(dom.tCreated.value).getTime();
  const ticketId=dom.tId.value.trim();
  const owner=dom.tOwner.value.trim();
  const assignee=dom.tAssignee.value.trim();
  const priority=dom.tPriority.value;
  const desc=dom.tDesc.value.trim();
  const link=dom.tLink.value.trim();
  const tags=dom.tTags.value.split(",").map(s=>s.trim()).filter(Boolean);
  const slaOverride=dom.tSlaOverride.value.trim();

  if(!isEdit){
    const pos=pickNewNotePosition();
    state.notes.push({
      uid: uid(), ticketId, owner, assignee: assignee||"", priority, createdAt,
      desc: desc||"", link: link||"", tags,
      slaOverrideHours: slaOverride?Number(slaOverride):null,
      slaStartAt: createdAt,
      status:"open", closedAt:null,
      history:[{at:now(), type:"create"}],
      pos
    });
    persistAndRender();
    toast("Ticket added.");
  }else{
    const n=state.notes.find(x=>x.uid===editingUid); if(!n) return;
    n.ticketId=ticketId; n.owner=owner; n.assignee=assignee||""; n.priority=priority; n.createdAt=createdAt;
    n.desc=desc||""; n.link=link||""; n.tags=tags; n.slaOverrideHours=slaOverride?Number(slaOverride):null;
    if(!n.slaStartAt || n.slaStartAt===n.createdAt) n.slaStartAt=createdAt;
    n.history=n.history||[]; n.history.push({at:now(), type:"edit"});
    persistAndRender();
    toast("Ticket saved.");
  }
  closeTicketModal();
}
function deleteTicket(id){
  const idx=state.notes.findIndex(n=>n.uid===id);
  if(idx<0) return;
  state.notes.splice(idx,1);
  persistAndRender();
  toast("Ticket deleted.");
}
function closeTicket(id){
  const n=state.notes.find(x=>x.uid===id); if(!n) return;
  if(n.status==="closed"){
    n.status="open"; n.closedAt=null;
    n.history=n.history||[]; n.history.push({at:now(), type:"update", comment:"Reopened", reset:false});
    persistAndRender();
    toast("Ticket reopened.");
    return;
  }
  const reason = prompt("Close reason (optional):","") || "";
  n.status="closed"; n.closedAt=now();
  n.history=n.history||[]; n.history.push({at:now(), type:"close", comment:reason});
  persistAndRender();
  toast("Ticket resolved.");
}

// Update modal
function openUpdateModal(id){
  updatingUid=id;
  const n=state.notes.find(x=>x.uid===id); if(!n) return;
  if(n.status==="closed"){ showAlert("Ticket is resolved", ["Reopen the ticket to update SLA."]); return; }
  dom.uComment.value="";
  const b=state.settings.updateBehavior;
  dom.uReset.checked = b==="reset" ? true : (b==="noreset" ? false : false);
  dom.uReset.disabled = (b!=="ask");
  dom.uTarget.textContent=`${n.ticketId} • ${n.priority} • Owner: ${n.owner}`;
  dom.dlgUpdate.showModal();
  dom.uComment.focus();
}
function closeUpdateModal(){ dom.dlgUpdate.close(); updatingUid=null; }
function applyUpdate(){
  const n=state.notes.find(x=>x.uid===updatingUid); if(!n) return closeUpdateModal();
  const comment=dom.uComment.value.trim();
  const reset=!!dom.uReset.checked;
  n.history=n.history||[]; n.history.push({at:now(), type:"update", comment, reset});
  if(reset) n.slaStartAt=now();
  persistAndRender();
  closeUpdateModal();
  toast(reset ? "Updated (SLA reset)." : "Updated.");
}

// Settings
function buildPriorityOptions(){
  dom.tPriority.innerHTML="";
  for(const p of state.settings.priorities){
    const o=document.createElement("option");
    o.value=p.key; o.textContent=`${p.label} (${p.slaHours}h default)`;
    dom.tPriority.appendChild(o);
  }
  dom.fPriority.innerHTML = `<option value="all">Priority: All</option>` + state.settings.priorities.map(p=>`<option value="${p.key}">${p.key}</option>`).join("");
}
function updateLaneVisibility(){ dom.lanes.classList.toggle("on", !!state.settings.lanes); dom.btnLanes.classList.toggle("primary", !!state.settings.lanes); }
function updateCBVisibility(){ dom.btnCB.classList.toggle("primary", !!state.settings.colorBlind); }
function updateLockVisibility(){ dom.btnLock.classList.toggle("primary", !!state.settings.locked); dom.btnLock.textContent = state.settings.locked ? "Locked" : "Lock"; }
function openSettings(){
  dom.sRefresh.value=state.settings.refreshSec;
  dom.sUpdateBehavior.value=state.settings.updateBehavior;
  dom.sColorBlind.checked=!!state.settings.colorBlind;
  dom.sLanes.checked=!!state.settings.lanes;
  dom.sLocked.checked=!!state.settings.locked;
  const byKey=Object.fromEntries(state.settings.priorities.map(p=>[p.key,p.slaHours]));
  dom.slaP1.value=byKey.P1??4; dom.slaP2.value=byKey.P2??8; dom.slaP3.value=byKey.P3??24; dom.slaP4.value=byKey.P4??72;
  dom.dlgSettings.showModal(); dom.sRefresh.focus();
}
function closeSettings(){ dom.dlgSettings.close(); }
function saveSettingsFromModal(){
  state.settings.refreshSec = clamp(parseInt(dom.sRefresh.value||"10",10), 5, 3600);
  state.settings.updateBehavior = dom.sUpdateBehavior.value;
  state.settings.colorBlind = !!dom.sColorBlind.checked;
  state.settings.lanes = !!dom.sLanes.checked;
  state.settings.locked = !!dom.sLocked.checked;
  state.settings.priorities = [
    {key:"P1",label:"P1",slaHours:Number(dom.slaP1.value||4)},
    {key:"P2",label:"P2",slaHours:Number(dom.slaP2.value||8)},
    {key:"P3",label:"P3",slaHours:Number(dom.slaP3.value||24)},
    {key:"P4",label:"P4",slaHours:Number(dom.slaP4.value||72)},
  ];
  buildPriorityOptions();
  updateLaneVisibility(); updateCBVisibility(); updateLockVisibility();
  persistAndRender(); restartTicker();
  closeSettings(); toast("Settings saved.");
}

// Save/Load file (JSON)
function downloadJson(name, obj){
  const json=JSON.stringify(obj,null,2);
  const blob=new Blob([json],{type:"application/json"});
  const a=document.createElement("a");
  a.href=URL.createObjectURL(blob); a.download=name; a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1500);
}
function saveToFile(){
  const payload=makeFilePayload(state);
  const name=`sla_board_${new Date().toISOString().slice(0,19).replace(/[:T]/g,"-")}.json`;
  downloadJson(name,payload);
  toast("Saved JSON file.");
}
async function loadFromFile(file){
  const text=await file.text();
  const parsed=parseFilePayload(text);
  if(!parsed.ok){ showAlert("Cannot load file", [parsed.error]); return; }
  state=parsed.state;
  saveState(state);
  applyView(); buildPriorityOptions(); updateLaneVisibility(); updateCBVisibility(); updateLockVisibility();
  renderAll(); restartTicker();
  toast("Loaded board file.");
}

// Resolved tray
function toggleResolved(){
  dom.resolved.classList.toggle("collapsed");
  dom.btnToggleResolved.textContent = dom.resolved.classList.contains("collapsed") ? "Expand" : "Collapse";
}

// persistence + ticker
function scheduleSave(){
  if(saveQueued) return;
  saveQueued = true; setTimeout(()=>{ saveQueued=false; saveState(state); }, 250);
}

function persistAndRender(){ saveState(state); renderAll(); }
function restartTicker(){
  if(tickTimer) clearInterval(tickTimer);
  tickTimer = setInterval(()=>renderAll(), clamp(state.settings.refreshSec,5,3600)*1000);
}

// Reset
function resetBoard(){
  if(!confirm("This will clear all notes and settings stored in this browser. Continue?")) return;
  clearLocal();
  state = (typeof structuredClone==="function") ? structuredClone(DEFAULTS) : JSON.parse(JSON.stringify(DEFAULTS));
  saveState(state);
  state.view = {x:0,y:0,zoom:1};
  applyView(); buildPriorityOptions(); updateLaneVisibility(); updateCBVisibility(); updateLockVisibility();
  renderAll(); restartTicker();
  toast("Board reset.");
}

// Drag/pan wiring
dom.board.addEventListener("pointerdown",(e)=>{
  if(!spaceDown) return;
  dom.board.setPointerCapture(e.pointerId);
  drag={type:"pan", startX:state.view.x, startY:state.view.y, panStartClientX:e.clientX, panStartClientY:e.clientY};
  e.preventDefault();
});
dom.board.addEventListener("pointermove", onPointerMove);
dom.board.addEventListener("pointerup", onPointerUp);
dom.board.addEventListener("pointercancel", onPointerUp);
window.addEventListener("pointermove", onPointerMove);
window.addEventListener("pointerup", onPointerUp);

dom.board.addEventListener("wheel",(e)=>{
  if(!(e.ctrlKey||e.metaKey)) return;
  e.preventDefault();
  const factor = (-e.deltaY) > 0 ? 1.08 : 1/1.08;
  setZoom(state.view.zoom*factor, e.clientX, e.clientY);
},{passive:false});

// Buttons + filters
dom.btnAdd.addEventListener("click",()=>{ if(state.settings.locked) return showAlert("Board is locked",["Unlock to add tickets."]); openTicketModal(null); });
dom.btnSettings.addEventListener("click", openSettings);
dom.btnReset.addEventListener("click", resetBoard);

dom.btnLanes.addEventListener("click",()=>{ state.settings.lanes=!state.settings.lanes; updateLaneVisibility(); persistAndRender(); });
dom.btnCB.addEventListener("click",()=>{ state.settings.colorBlind=!state.settings.colorBlind; updateCBVisibility(); persistAndRender(); });
dom.btnLock.addEventListener("click",()=>{ state.settings.locked=!state.settings.locked; updateLockVisibility(); saveState(state); toast(state.settings.locked?"Board locked.":"Board unlocked."); });

dom.btnZoomIn.addEventListener("click",()=>setZoom(state.view.zoom*1.12));
dom.btnZoomOut.addEventListener("click",()=>setZoom(state.view.zoom/1.12));
dom.btnCenter.addEventListener("click",()=>{ state.view={x:0,y:0,zoom:1}; applyView(); saveState(state); });

dom.fStatus.addEventListener("change", renderAll);
dom.fPriority.addEventListener("change", renderAll);
dom.fOwner.addEventListener("change", renderAll);
dom.fText.addEventListener("input",()=>{ clearTimeout(dom.fText._t); dom.fText._t=setTimeout(renderAll,120); });

dom.btnSaveFile.addEventListener("click", saveToFile);
dom.btnLoadFile.addEventListener("click", ()=>dom.fileInput.click());
dom.fileInput.addEventListener("change", async ()=>{ const f=dom.fileInput.files?.[0]; dom.fileInput.value=""; if(!f) return; await loadFromFile(f); });

dom.btnToggleResolved.addEventListener("click", toggleResolved);

// Ticket modal events
dom.btnCloseTicket.addEventListener("click", closeTicketModal);
dom.btnSave.addEventListener("click", upsertTicket);
dom.btnDelete.addEventListener("click",()=>{
  if(!editingUid) return;
  const n=state.notes.find(x=>x.uid===editingUid); if(!n) return;
  if(confirm(`Delete ${n.ticketId}?`)){ deleteTicket(editingUid); closeTicketModal(); }
});
dom.btnUpdate.addEventListener("click",()=>{ if(editingUid) openUpdateModal(editingUid); });
dom.btnCloseTicketStatus.addEventListener("click",()=>{ if(editingUid) closeTicket(editingUid); openTicketModal(editingUid); });

// Update modal events
dom.btnCloseUpdate.addEventListener("click", closeUpdateModal);
dom.btnCancelUpdate.addEventListener("click", closeUpdateModal);
dom.btnApplyUpdate.addEventListener("click", applyUpdate);

// Settings modal events
dom.btnCloseSettings.addEventListener("click", closeSettings);
dom.btnSettingsCancel.addEventListener("click", closeSettings);
dom.btnSettingsSave.addEventListener("click", saveSettingsFromModal);

// Keyboard shortcuts
window.addEventListener("keydown",(e)=>{
  if(e.target && ["INPUT","TEXTAREA","SELECT"].includes(e.target.tagName)) return;
  if(e.key===" "){ spaceDown=true; dom.board.style.cursor="grab"; e.preventDefault(); }
  if(e.key.toLowerCase()==="a"){ if(state.settings.locked) return showAlert("Board is locked",["Unlock to add tickets."]); openTicketModal(null); }
  if(e.key.toLowerCase()==="s"){ openSettings(); }
});
window.addEventListener("keyup",(e)=>{ if(e.key===" "){ spaceDown=false; dom.board.style.cursor=""; }});

// Init
function init(){
  zCounter = state.notes.reduce((m,n)=>Math.max(m,n.pos?.z||1),1) + 10;
  buildPriorityOptions();
  applyView();
  updateLaneVisibility(); updateCBVisibility(); updateLockVisibility();
  renderAll();
  restartTicker();
  if(state.notes.length===0) toast("Use 'dist/index.html' for file://. Press A to add your first ticket.");
}
init();
