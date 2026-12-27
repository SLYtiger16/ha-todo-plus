let quickCapture = () => null;
void import("./quick-capture.mjs").then(m=>{quickCapture=m.parseQuickCapture;}).catch(()=>{});
const esc = (v = "") => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const icons = {today:"mdi:weather-sunny",important:"mdi:star-outline",planned:"mdi:calendar-blank-outline",all:"mdi:format-list-bulleted",assigned:"mdi:account-check-outline",done:"mdi:check-all",list:"mdi:format-list-checkbox",group:"mdi:folder-outline",plus:"mdi:plus",menu:"mdi:menu",close:"mdi:close",more:"mdi:dots-horizontal",refresh:"mdi:refresh",search:"mdi:magnify",volume:"mdi:volume-high",mute:"mdi:volume-off",expand:"mdi:chevron-down",collapse:"mdi:chevron-right",star:"mdi:star",check:"mdi:check",info:"mdi:information-outline",tag:"mdi:tag-outline",bulb:"mdi:lightbulb-on-outline",import:"mdi:import",open:"mdi:open-in-new"};
const importSummary = (ack = {}) => {
  const lists = Number(ack.lists_imported||0) + Number(ack.lists_reused||0);
  const tasks = Number(ack.tasks_imported||0);
  const skipped = Number(ack.tasks_skipped||0);
  const failed = Array.isArray(ack.failed) ? ack.failed.length : 0;
  let text = "Imported "+lists+" list"+(lists===1?"":"s")+", "+tasks+" task"+(tasks===1?"":"s");
  if(skipped) text += ", skipped "+skipped+" already imported";
  if(failed) text += ", "+failed+" list"+(failed===1?"":"s")+" could not be read";
  return text + ".";
};
const importListMeta = (list, includeCompleted=false) => {
  const open = Number(list?.open||0), done = Number(list?.completed||0);
  if(list && list.available===false) return "Unavailable";
  return includeCompleted ? open+" open · "+done+" completed" : open+" open";
};
const icon = name => '<ha-icon aria-hidden="true" icon="' + icons[name] + '"></ha-icon>';
const smart = [["day","today","My Day"],["important","important","Important"],["planned","planned","Planned"],["assigned","assigned","Assigned to me"],["all","all","All tasks"],["done","done","Completed"]];
const fallback = {lists:[],groups:[],tasks:[],my_day:[],suggestions:[],today:""};
const ruleNames = {daily:"Daily",weekdays:"Weekdays",weekly:"Weekly",monthly:"Monthly",yearly:"Yearly"};
const yes = (v, name = "checked") => v ? " " + name : "";
const shortDate = (v) => {
  if (!v) return "";
  const x = new Date(v.length === 10 ? v+"T12:00:00" : v);
  return Number.isNaN(+x) ? "" : new Intl.DateTimeFormat(undefined,{month:"short",day:"numeric"}).format(x);
};
const localDateTime = (v,zone) => {
  if (!v) return "";
  const d = new Date(v);
  if (Number.isNaN(+d)) return "";
  try {
    const parts=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(d).map(p=>[p.type,p.value]));
    return parts.year+"-"+parts.month+"-"+parts.day+"T"+parts.hour+":"+parts.minute;
  } catch { return new Date(+d - d.getTimezoneOffset()*60000).toISOString().slice(0,16); }
};
const style = `
:host {display:block;color:var(--primary-text-color,#203246);--muted:var(--secondary-text-color,#52647a);--accent:var(--primary-color,#185f9c);--surface:var(--ha-card-background,var(--card-background-color,#fff));--line:var(--divider-color,#dbe4ec);--soft:color-mix(in srgb,var(--accent) 8%,var(--surface));--strong:color-mix(in srgb,var(--accent) 22%,var(--surface));font-family:var(--ha-font-family, system-ui,sans-serif);container-type:inline-size}
*{box-sizing:border-box} [hidden]{display:none!important} ha-icon{--mdc-icon-size:19px;display:inline-flex;flex:0 0 auto} button,input,select,textarea{font:inherit;color:inherit} button{border:0;background:none;cursor:pointer} button[disabled]{cursor:wait;opacity:.55} :focus-visible{outline:2px solid var(--accent);outline-offset:2px} ha-card{display:block;overflow:hidden;background:var(--surface)} .layout{min-height:30rem;display:grid;grid-template-columns:14.5rem minmax(0,1fr);position:relative}
.sidebar{background:var(--soft);padding:16px 10px;border-right:1px solid var(--line);min-width:0}.brand{padding:4px 8px 14px;color:var(--accent);font-weight:750;letter-spacing:.02em}.brand span{font-size:.72rem;color:var(--muted);display:block;font-weight:500}.nav{display:flex;width:100%;align-items:center;gap:9px;text-align:left;min-height:38px;padding:7px 8px;border-radius:9px}.nav span,.tree-label{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.nav:hover,.tool:hover,.row:hover{background:var(--soft)} .sidebar .nav:hover,.tree .tool:hover{background:var(--strong)} .nav[aria-current=true]{background:var(--strong);font-weight:700}.count{color:var(--muted);margin-inline-start:auto;flex:0 0 auto;font-size:.75rem}.section{font-size:.72rem;text-transform:uppercase;letter-spacing:.12em;color:var(--muted);font-weight:750;padding:15px 8px 5px}.tree{display:flex;align-items:center;min-width:0;padding-inline-start:calc(var(--depth)*9px);}.tree .nav{width:auto;flex:1}.tool{width:39px;height:39px;border-radius:10px;display:inline-grid;place-items:center;flex:0 0 auto}.tool.mini{width:29px;height:34px}.side-actions{display:flex;flex-wrap:wrap;gap:5px;padding:8px 4px}.pill,.primary,.secondary{padding:8px 11px;min-height:38px;border-radius:9px;display:inline-flex;align-items:center;justify-content:center;gap:6px}.pill,.secondary{background:var(--soft);border:1px solid var(--line)}.primary{background:var(--accent);color:var(--text-primary-color,#fff);font-weight:700}.pill:hover,.secondary:hover{background:var(--strong)}.pill[aria-pressed=true]{background:var(--strong);border-color:var(--accent)}.main{min-width:0;padding:20px clamp(14px,3.1cqw,34px) 24px}.header{display:flex;gap:8px;align-items:center}.header .hero{margin-inline-end:auto}.eyebrow{font-size:.72rem;text-transform:uppercase;letter-spacing:.12em;color:var(--accent);font-weight:800}.header h2{font-size:clamp(1.4rem,4.7cqw,2.15rem);margin:3px 0 1px;line-height:1.1;overflow-wrap:anywhere}.hint,.empty,.small{color:var(--muted)}.hint{margin:8px 0 15px;font-size:.88rem}.mobile-menu,.nav-cover,.nav-close{display:none}
.filter,.addbar{display:flex;gap:8px;align-items:center;margin:12px 0}.filter input,.addbar input{flex:1;min-width:0}.addbar{background:var(--soft);padding:6px;border:1px solid var(--line);border-radius:12px}.addbar input{border:0;background:transparent;padding:7px}.filter input,.field input,.field select,.field textarea,.step input{background:var(--surface);border:1px solid var(--line);border-radius:8px;padding:8px 10px;min-height:41px;width:100%;color:inherit}.toolbar{display:flex;gap:7px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin-block:7px}.sort{padding:6px 8px;border-radius:7px;background:var(--surface);border:1px solid var(--line)}
.rows{list-style:none;padding:0;margin:8px 0}.row{display:flex;gap:8px;align-items:center;border-bottom:1px solid var(--line);padding:5px 0;min-height:52px}.rowtitle{text-align:left;align-self:stretch;flex:1;min-width:0;padding:4px 3px}.title{display:block;overflow-wrap:anywhere;font-weight:630}.title.finished{text-decoration:line-through;color:var(--muted)}.meta{display:flex;flex-wrap:wrap;gap:3px 8px;font-size:.74rem;color:var(--muted);margin-top:3px}.meta .late{color:var(--error-color,#a92131);font-weight:700}.tick{width:42px;height:44px;display:grid;place-items:center;flex:0 0 auto;cursor:pointer}.tick input,.step input[type=checkbox]{accent-color:var(--accent);width:19px;height:19px}.starred{color:var(--warning-color,#916000)}.empty{padding:19px 10px;border:1px dashed var(--line);border-radius:11px;margin-top:13px;text-align:center}.suggestions{border:1px solid var(--line);padding:11px;border-radius:11px;margin-top:17px}.suggestions h3{font-size:1rem;margin:0 0 4px;display:flex;gap:6px}.suggestion{display:flex;justify-content:space-between;gap:9px;align-items:center;padding:4px 0}.alert{padding:8px 10px;border-radius:8px;border:1px solid var(--error-color,#a92131);color:var(--error-color,#a92131)}.sr{clip:rect(0,0,0,0);clip-path:inset(50%);width:1px;height:1px;overflow:hidden;white-space:nowrap;position:absolute}
dialog{background:var(--surface);color:var(--primary-text-color,#203246);border:1px solid var(--line);border-radius:17px;width:min(34rem,calc(100% - 22px));max-height:min(90vh,850px);padding:0;box-shadow:0 18px 70px #0005}dialog::backdrop{background:#15223380}.dialog-inner{padding:18px}.dialog-head{display:flex;justify-content:space-between;align-items:center;gap:10px}.dialog-head h3{margin:0;font-size:1.23rem}.fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:12px 0}.field{display:grid;gap:4px;font-size:.8rem;color:var(--muted);min-width:0}.field input,.field textarea,.field select{font-size:1rem;color:var(--primary-text-color,#203246)}.wide{grid-column:1/-1}.field textarea{resize:vertical;min-height:72px}.checks{display:flex;flex-wrap:wrap;gap:8px 15px;padding:6px 0}.checks label{display:flex;align-items:center;gap:5px}.checks input{accent-color:var(--accent)}.step{display:flex;align-items:center;gap:7px;margin:4px 0}.step input[type=checkbox]{min-height:0;width:19px;flex:0 0 auto}.step .tool{height:36px;width:33px}.steps-title{font-weight:700;margin:9px 0 3px}.dialog-footer{display:flex;gap:8px;justify-content:flex-end;align-items:center;margin-top:13px}.danger{margin-inline-end:auto;color:var(--error-color,#a92131);font-weight:700}.small{font-size:.78rem}.import-list{display:grid;gap:6px;margin:10px 0;max-height:16rem;overflow:auto}.import-row{display:flex;gap:9px;align-items:flex-start;padding:8px 9px;border:1px solid var(--line);border-radius:10px}.import-row input{margin-top:3px;accent-color:var(--accent);width:18px;height:18px}.import-row strong{display:block}.import-progress{margin:8px 0;color:var(--accent);font-weight:650}.import-result{margin:8px 0;padding:9px 10px;border-radius:9px;background:var(--soft)}
@container (max-width:670px){.layout{grid-template-columns:minmax(0,1fr)}.sidebar{display:none;position:absolute;top:0;bottom:0;left:0;z-index:3;width:min(83%,16rem);overflow:auto;box-shadow:0 8px 25px #0004}.layout.open .sidebar{display:block}.mobile-menu,.nav-close{display:inline-grid}.layout.open .nav-cover{display:block;position:absolute;inset:0;background:#0004;z-index:2}.brand{display:flex;justify-content:space-between;align-items:center;padding-bottom:7px}.brand span{display:none}.header{gap:3px}.header .tool{width:36px;height:40px}.main{padding:15px 12px}.side-actions{padding-bottom:16px}}
@media(max-width:420px){.fields{grid-template-columns:minmax(0,1fr)}.dialog-inner{padding:12px}}
`;
class TodoPlusWorkspace extends HTMLElement {
  constructor(){
    super();
    this.attachShadow({mode:"open"});
    this.data={...fallback}; this.config={}; this.view="day"; this.sort="default"; this.search="";
    this.collapsed=new Set(); this.showDone=false; this.openNav=false; this.ready=false; this.busy=false;
    this.sound=null; this.version=0; this.error=""; this.notice=""; this.selected=null;
    this.importLists=[]; this.importSelected=new Set(); this.includeCompleted=false; this.importBusy=false; this.importResult="";
  }
  setConfig(config){this.config={...config};this.render();}
  set hass(hass){
    this._hass=hass;
    if(!this.ready&&!this.loading&&!this.error&&this.isConnected) void this.refresh();
  }
  get hass(){return this._hass;}
  getCardSize(){return 10;}
  getGridOptions(){return {columns:12,min_columns:6,rows:10,min_rows:7};}
  get soundOn(){
    try { const saved=localStorage.getItem("ha-todo-plus-sound:"+this._hass?.user?.id); if(saved!==null) return saved==="true"; } catch {}
    return this.sound ?? this.config.completion_sound!==false;
  }
  connectedCallback(){
    this.render();
    this.refresh();
    this.timer=setInterval(()=>{if(!document.hidden&&!this.dialogOpen()) this.refresh({quiet:true});},30000);
    this.onVisible=()=>{if(!document.hidden&&!this.dialogOpen()) this.refresh({quiet:true});};
    document.addEventListener("visibilitychange",this.onVisible);
  }
  disconnectedCallback(){clearInterval(this.timer);clearTimeout(this.midnight);document.removeEventListener("visibilitychange",this.onVisible);}
  dialogOpen(){return this.shadowRoot.querySelector("dialog[open]");}
  apply(incoming){
    if(!Array.isArray(incoming?.tasks) || !Array.isArray(incoming?.lists)) throw new Error("To Do Plus returned an invalid response.");
    this.data={...fallback,...incoming};this.ready=true;
    clearTimeout(this.midnight);
    const delay=Date.parse(incoming.next_midnight)-Date.now()+300;
    if(Number.isFinite(delay)&&delay>0&&delay<2147483647)this.midnight=setTimeout(()=>this.refresh({quiet:true}),delay);
    if(this.view.startsWith("list:")&&!this.data.lists.some(x=>x.id===this.view.slice(5)))this.view="day";
  }
  async refresh({quiet=false}={}){
    if(!this._hass||this.loading||this.busy)return;
    this.loading=true;const version=this.version;
    if(!quiet&&!this.ready){this.error="";this.render();}
    try {
      const payload=await this._hass.callWS({type:"todo_plus/state"});if(version===this.version&&!this.busy){this.apply(payload);this.error="";}
    } catch(e){if(!quiet||!this.ready)this.error=e?.message||"Could not load To Do Plus.";}
    finally {this.loading=false;if(!this.dialogOpen())this.render();}
  }
  awaitAudio(){
    if(!this.soundOn)return;
    try{const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;this.audio??=new AC();
      if(this.audio.state==="suspended")void this.audio.resume().catch(()=>{});
    }catch{}
  }
  ding(){
    if(!this.soundOn || this.audio?.state!=="running")return;
    try{const a=this.audio,t=a.currentTime;[587.33,783.99].forEach((f,i)=>{
      const o=a.createOscillator(),g=a.createGain(),s=t+i*.085;o.type="sine";o.frequency.value=f;
      g.gain.setValueAtTime(.0001,s);g.gain.exponentialRampToValueAtTime(.09,s+.018);g.gain.exponentialRampToValueAtTime(.0001,s+.24);
      o.connect(g);g.connect(a.destination);o.start(s);o.stop(s+.25);
    });}catch{}
  }
  async act(action,data,{ding=false,success="Changes saved.",keepDialog=false}={}){
    if(this.busy||!this._hass)return false;
    if(ding)this.awaitAudio();
    this.busy=true;this.version++;this.error="";
    const root=this.shadowRoot, button=root.activeElement;
    if(button?.tagName==="BUTTON")button.disabled=true;
    try {
      const response=await this._hass.callWS({type:"todo_plus/action",action,data});
      this.apply(response);this.notice=success;
      if(ding&&response.ack?.completed_transition===true)this.ding();
      if(!keepDialog)this.dialogOpen()?.close();
      return true;
    } catch(e) {
      this.error=e?.message||"Could not save. Please try again.";
      const dlg=this.dialogOpen(), error=dlg?.querySelector(".dialog-error");
      if(error){error.textContent=this.error;error.hidden=false;this.error="";}
      return false;
    } finally{
      this.busy=false;
      if(button?.tagName==="BUTTON")button.disabled=false;
      if(!this.dialogOpen())this.render();
    }
  }
  get activeList(){return this.data.lists.find(x=>"list:"+x.id===this.view);}
  smartMatch(t,v=this.view){
    if(v==="day")return this.data.my_day.includes(t.id);
    if(v==="important")return t.important;
    if(v==="planned")return !!(t.due||t.reminder);
    if(v==="assigned")return !!t.assigned_to&&t.assigned_to===this._hass?.user?.id;
    if(v==="done")return t.completed;
    if(v.startsWith("list:"))return t.list_id===v.slice(5);
    return true;
  }
  navBtn(view, ico, label, count=0){
    return '<button class="nav" type="button" data-view="'+esc(view)+'" aria-current="'+(this.view===view)+'" data-key="view-'+esc(view)+'">'+icon(ico)+'<span>'+esc(label)+'</span>'+(count||view==="important"?'<small class="count">'+count+'</small>':"")+'</button>';
  }
  tool(label,ico,act,extra=""){
    return '<button type="button" class="tool '+extra+'" title="'+esc(label)+'" aria-label="'+esc(label)+'" data-do="'+esc(act)+'"'+(extra==="mobile-menu"?' aria-controls="task-nav" aria-expanded="'+this.openNav+'"':"")+' data-key="'+esc(act)+'">'+icon(ico)+'</button>';
  }
  importSummary(ack){return importSummary(ack);}
  importListMeta(list, includeCompleted=this.includeCompleted){return importListMeta(list, includeCompleted);}
  importDialogBody(){
    const loading=this.importBusy && !this.importLists.length && !this.importResult;
    const rows=this.importLists.map(list=>{
      const checked=this.importSelected.has(list.entity_id);
      const disabled=list.available===false?" disabled":"";
      return '<label class="import-row"><input type="checkbox" data-import="'+esc(list.entity_id)+'"'+(checked?" checked":"")+disabled+'><span><strong>'+esc(list.name)+'</strong><small class="small">'+esc(list.entity_id)+' · '+esc(this.importListMeta(list))+'</small></span></label>';
    }).join("");
    const empty=loading?'<p class="empty">Looking for Home Assistant lists…</p>':this.importLists.length?"":'<p class="empty">No Home Assistant to-do lists were found.</p>';
    const progress=this.importBusy&&this.importLists.length?'<p class="import-progress" role="status">Importing selected lists…</p>':"";
    const result=this.importResult?'<p class="import-result" role="status">'+esc(this.importResult)+'</p>':"";
    return '<p class="small">Copies selected Home Assistant <code>todo.*</code> lists into To-do Plus. Original lists stay unchanged.</p>'+
      '<label class="checks"><input type="checkbox" data-include-completed'+(this.includeCompleted?" checked":"")+'> Include completed items</label>'+
      '<div class="import-list" data-import-list>'+(rows||empty)+'</div>'+progress+result+
      '<div class="dialog-footer"><button type="button" class="secondary" data-close-import>Cancel</button><button type="button" class="primary" data-run-import'+(this.importBusy||!this.importSelected.size?" disabled":"")+'>Import</button></div>';
  }
  tree(){
    const lists=this.data.lists,groups=this.data.groups;
    const drawList=(l,depth)=>'<div class="tree" style="--depth:'+depth+'">'+this.navBtn("list:"+l.id,"list",l.name,this.data.tasks.filter(t=>t.list_id===l.id&&!t.completed).length)+(this.role(l.id)==="owner"?this.tool("Manage "+l.name,"more","list:"+l.id,"mini"):"")+'</div>';
    const drawGroup=(g,depth,seen)=>{
      if(seen.has(g.id))return "";
      const ns=new Set([...seen,g.id]), open=!this.collapsed.has(g.id);
      return '<div class="tree" style="--depth:'+Math.min(depth,7)+'"><button type="button" class="nav" data-do="fold:'+esc(g.id)+'" aria-expanded="'+open+'">'+icon(open?"expand":"collapse")+icon("group")+'<span>'+esc(g.name)+'</span></button>'+this.tool("Manage "+g.name,"more","group:"+g.id,"mini")+'</div>'+(open?groups.filter(x=>x.parent_id===g.id).map(x=>drawGroup(x,depth+1,ns)).join("")+lists.filter(l=>l.group_id===g.id).map(l=>drawList(l,Math.min(depth+1,7))).join(""):"");
    };
    return groups.filter(g=>!g.parent_id||!groups.some(x=>x.id===g.parent_id)).map(g=>drawGroup(g,0,new Set())).join("")+lists.filter(l=>!l.group_id||!groups.some(x=>x.id===l.group_id)).map(l=>drawList(l,0)).join("");
  }
  visibleTasks(){
    const q=this.search.trim().toLocaleLowerCase();
    let tasks=this.data.tasks.filter(t=>q?[t.title,t.notes,...(t.tags||[]),...(t.steps||[]).map(x=>x.title)].join(" ").toLocaleLowerCase().includes(q):this.smartMatch(t));
    if(this.sort==="title")tasks=[...tasks].sort((a,b)=>a.title.localeCompare(b.title));
    if(this.sort==="due")tasks=[...tasks].sort((a,b)=>(a.due||"9999").localeCompare(b.due||"9999"));
    if(this.sort==="important")tasks=[...tasks].sort((a,b)=>+b.important-+a.important);
    return tasks;
  }
  taskRow(t){
    const list=this.data.lists.find(x=>x.id===t.list_id), steps=t.steps??[], meta=[], disabled=this.writable(t.list_id)?"":" disabled";
    if(list&&this.view!=="list:"+list.id)meta.push(esc(list.name));
    if(t.due)meta.push('<span class="'+(t.due<this.data.today&&!t.completed?"late":"")+'">'+esc(shortDate(t.due))+'</span>');
    if(t.reminder)meta.push("Reminder "+esc(shortDate(t.reminder)));
    if(t.repeat?.frequency)meta.push(esc(ruleNames[t.repeat.frequency]??t.repeat.frequency));
    if(steps.length)meta.push(steps.filter(x=>x.completed).length+"/"+steps.length+" steps");
    if(t.tags?.length)meta.push(esc(t.tags.map(x=>"#"+x).join(" ")));
    return '<li class="row"><label class="tick"><input type="checkbox" data-complete="'+esc(t.id)+'" data-key="complete-'+esc(t.id)+'" aria-label="'+esc((t.completed?"Reopen ":"Complete ")+t.title)+'"'+yes(t.completed)+disabled+'></label><button class="rowtitle" type="button" data-do="task:'+esc(t.id)+'" data-key="task-'+esc(t.id)+'"><span class="title '+(t.completed?"finished":"")+'">'+esc(t.title)+'</span><span class="meta">'+meta.join(" · ")+'</span></button><button type="button" class="tool '+(t.important?"starred":"")+'" aria-pressed="'+!!t.important+'" aria-label="'+esc("Important: "+t.title)+'" data-do="star:'+esc(t.id)+'" data-key="star-'+esc(t.id)+'"'+disabled+'>'+icon(t.important?"star":"important")+'</button></li>';
  }
  render(){
    if(this.dialogOpen())return;
    const root=this.shadowRoot, active=root.activeElement, key=active?.dataset?.key, addDraft=root.querySelector(".addbar input")?.value??"", cursor=active?.selectionStart, draftList=root.querySelector(".addbar select")?.value;
    const viewInfo=smart.find(x=>x[0]===this.view), title=this.activeList?.name??viewInfo?.[2]??"Tasks";
    const tasks=this.visibleTasks(), working=tasks.filter(t=>!t.completed), done=tasks.filter(t=>t.completed);
    const my=this.view==="day"&&!this.search, names=new Map(this.data.tasks.map(t=>[t.id,t])), suggestions=this.data.suggestions.map(id=>names.get(id)).filter(t=>t&&!t.completed&&!this.data.my_day.includes(t.id));
    const writableLists=this.data.lists.filter(l=>this.writable(l.id)), defaultList=this.activeList?.id??writableLists.find(l=>l.is_default)?.id??writableLists[0]?.id;
    const listOptions=writableLists.map(l=>'<option value="'+esc(l.id)+'"'+yes(defaultList===l.id,"selected")+'>'+esc(l.name)+'</option>').join("");
    const dueReminders=(this.data.reminders_due??[]).map(id=>names.get(id)).filter(Boolean);
    const reminders=dueReminders.length?'<section class="suggestions" aria-label="Due reminders"><h3>'+icon("planned")+' Reminders due</h3>'+dueReminders.slice(0,5).map(t=>'<div class="suggestion"><button type="button" class="rowtitle" data-do="task:'+esc(t.id)+'">'+esc(t.title)+'</button><button type="button" class="pill" data-do="ack:'+esc(t.id)+'">Dismiss</button></div>').join("")+'</section>':"";
    let headerNote=my?(this.data.today?"A fresh focus list for "+shortDate(this.data.today)+".":"A fresh focus list every day."):this.search?"Searching titles, notes, tags, and steps across your lists.":working.length+" open · "+done.length+" completed";
    let empty=this.search?"No tasks match your search.":my?"No tasks selected for today yet.":this.view==="done"?"No completed tasks yet.":"Nothing to do here yet.";
    const hero=my&&this.ready?'<section class="suggestions"><h3>'+icon("bulb")+' '+(this.data.my_day.length?"Plan the rest of today":"Build your day")+'</h3><p class="small">Pick tasks from your lists. They stay in their original lists, and only this selection clears overnight.</p><button class="pill" type="button" data-do="pick">Choose existing tasks</button></section>':"";
    const suggested=my&&suggestions.length?'<section class="suggestions" aria-label="Suggested tasks"><h3>'+icon("bulb")+' Suggested for today</h3>'+suggestions.slice(0,8).map(t=>'<div class="suggestion"><span>'+esc(t.title)+' '+(t.due?'<small class="small">'+esc(shortDate(t.due))+'</small>':"")+'</span><button type="button" class="pill" data-do="day:'+esc(t.id)+'" aria-label="'+esc("Add "+t.title+" to My Day")+'">'+icon("plus")+' Add</button></div>').join("")+'</section>':"";
    root.innerHTML='<style>'+style+'</style><ha-card><div class="layout'+(this.openNav?" open":"")+'"><button tabindex="-1" class="nav-cover" type="button" data-do="nav" aria-label="Close lists"></button><aside class="sidebar" aria-label="Task lists" id="task-nav"><div class="brand">To Do Plus<span>Your tasks in Home Assistant</span>'+this.tool("Close lists","close","nav","nav-close")+'</div><nav aria-label="Smart lists">'+smart.map(([v,i,l])=>this.navBtn(v,i,l,this.data.tasks.filter(t=>this.smartMatch(t,v)&&(v==="done"?t.completed:!t.completed)).length)).join("")+'</nav><div class="section">Your lists</div>'+this.tree()+'<div class="side-actions"><button type="button" class="pill" data-do="new-list">'+icon("plus")+' List</button><button type="button" class="pill" data-do="new-group">'+icon("plus")+' Group</button><button type="button" class="pill" data-do="import-ha">'+icon("import")+' Import from HA</button></div></aside><main class="main"><header class="header">'+this.tool("Show lists","menu","nav","mobile-menu")+'<div class="hero"><div class="eyebrow">To Do Plus</div><h2 tabindex="-1">'+esc(title)+'</h2></div>'+(this.activeList&&this.role(this.activeList.id)==="owner"?this.tool("Manage this list","more","list:"+this.activeList.id):"")+'<button class="tool" type="button" aria-pressed="'+this.soundOn+'" aria-label="Completion sound" title="Completion sound '+(this.soundOn?"on":"off")+'" data-do="sound" data-key="sound">'+icon(this.soundOn?"volume":"mute")+'</button>'+this.tool("Task preferences","more","settings")+this.tool("Refresh tasks","refresh","refresh")+'</header><p class="hint">'+esc(headerNote)+'</p><span class="sr" role="status">'+esc(this.notice)+'</span>'+(this.error?'<div class="alert" role="alert">'+esc(this.error)+'</div>':"")+
    (!this.ready?(this.loading?'<p class="empty">Loading tasks…</p>':'<p class="empty">Tasks are unavailable. Use Refresh to try again.</p>'):
       '<label class="filter">'+icon("search")+'<input type="search" aria-label="Search all tasks" placeholder="Search all tasks" data-key="search" value="'+esc(this.search)+'"></label>'+hero+reminders+
       (listOptions&&this.view!=="done"&&(!this.activeList||this.writable(this.activeList.id))?'<form class="addbar"><input name="title" aria-label="New task title" placeholder="Add a task" required maxlength="300" data-key="add" value="'+esc(addDraft)+'">'+
        (!this.activeList&&writableLists.length>1?'<select name="list" class="sort" aria-label="List for new task">'+listOptions+'</select>':'<input name="list" type="hidden" value="'+esc(defaultList)+'">')+'<button class="primary" type="submit">'+icon("plus")+' Add</button></form><div class="small" data-quick hidden></div>':"")+
       '<div class="toolbar"><span class="small">'+(this.search?"All matching tasks":working.length+" open")+'</span><label class="small">Sort <select class="sort" data-key="sort"><option value="default"'+yes(this.sort==="default","selected")+'>List order</option><option value="due"'+yes(this.sort==="due","selected")+'>Due date</option><option value="title"'+yes(this.sort==="title","selected")+'>Title</option><option value="important"'+yes(this.sort==="important","selected")+'>Importance</option></select></label></div>'+
       ((working.length||this.view==="done"&&done.length||this.search&&done.length)?'<ul class="rows">'+(this.view==="done"?done:(this.search?tasks:working)).map(t=>this.taskRow(t)).join("")+'</ul>':'<div class="empty">'+esc(empty)+(this.data.lists.length?"":' <button type="button" class="pill" data-do="new-list">Create a list</button>')+'</div>')+
       (done.length&&!this.search&&this.view!=="done"?'<button class="pill" type="button" data-do="done" data-key="show-done" aria-expanded="'+this.showDone+'">'+icon(this.showDone?"expand":"collapse")+' Completed ('+done.length+')</button>'+(this.showDone?'<ul class="rows">'+done.map(t=>this.taskRow(t)).join("")+'</ul>':""):"")+suggested)+
    '</main></div></ha-card><dialog aria-labelledby="dialog-title"></dialog>';
    root.querySelector(".layout").onkeydown=e=>{if(e.key==="Escape"&&this.openNav){this.openNav=false;this.render();this.shadowRoot.querySelector(".mobile-menu")?.focus();}};
    root.querySelectorAll("button[data-do],button[data-view]").forEach(b=>b.addEventListener("click",()=>this.handle(b)));
    root.querySelectorAll("input[data-complete]").forEach(c=>c.addEventListener("change",async()=>{c.disabled=true;const complete=c.checked;const ok=await this.act("update_task",{task_id:c.dataset.complete,changes:{completed:complete}},{ding:complete,success:complete?"Task completed.":"Task reopened."});if(!ok&&c.isConnected){c.checked=!complete;c.disabled=false;}}));
    const f=root.querySelector(".addbar");
    if(f){
      const field=f.querySelector("input[name=title]"), quick=root.querySelector("[data-quick]"), listSelector=f.querySelector("select[name=list]");
      if(draftList&&listSelector&&Array.from(listSelector.options).some(o=>o.value===draftList))listSelector.value=draftList;
      const add=async(parsed=null)=>{
        const fd=new FormData(f),title=parsed?.title??String(fd.get("title")).trim();if(!title)return;
        const data={list_id:fd.get("list"),title};
        if(parsed)data.due=parsed.due;
        if(this.view==="day"){data.my_day=true;data.date=this.data.today;}if(this.view==="important")data.important=true;
        const ok=await this.act("create_task",data,{success:"Task added."});
        if(ok){const newField=this.shadowRoot.querySelector(".addbar input");if(newField){newField.value="";newField.dispatchEvent(new Event("input"));newField.focus();}}else if(field.isConnected)field.focus();
      };
      const paintQuick=()=>{
        const parsed=quickCapture(field.value,this.data.today);
        quick.hidden=!parsed;
        quick.innerHTML=parsed?'<button type="button" class="pill">'+icon("planned")+' Add with due date '+esc(shortDate(parsed.due))+'</button> <span>Regular Add keeps your text as typed.</span>':"";
        if(parsed)quick.querySelector("button").onclick=()=>add(parsed);
      };
      field.addEventListener("input",paintQuick);paintQuick();
      f.addEventListener("submit",e=>{e.preventDefault();void add();});
    }
    root.querySelector('input[data-key="search"]')?.addEventListener("input",e=>{this.search=e.target.value;this.render();});
    root.querySelector('[data-key="sort"]')?.addEventListener("change",e=>{this.sort=e.target.value;this.render();});
    if(key){const next=Array.from(root.querySelectorAll("[data-key]")).find(e=>e.dataset.key===key);
      if(next){next.focus({preventScroll:true});if(cursor!==null&&cursor!==undefined)try{next.setSelectionRange(cursor,cursor);}catch{}}}
  }
  handle(b){
    if(b.dataset.view){const focusMain=this.openNav;this.view=b.dataset.view;this.search="";this.showDone=false;this.openNav=false;this.render();if(focusMain)this.shadowRoot.querySelector("h2")?.focus();return;}
    const [cmd,id]=b.dataset.do.split(":");
    const t=this.data.tasks.find(x=>x.id===id);
    if(cmd==="nav"){this.openNav=!this.openNav;this.render();this.shadowRoot.querySelector(this.openNav?"#task-nav .nav":".mobile-menu")?.focus();return;}
    if(cmd==="settings"){this.openSettings();return;}
    if(cmd==="import-ha"){this.openImport();return;}
    if(cmd==="ack"&&t){this.act("ack_reminder",{task_id:id},{success:"Reminder dismissed."});return;}
    if(cmd==="refresh"){this.refresh();return;}
    if(cmd==="sound"){const on=!this.soundOn;this.sound=on;try{localStorage.setItem("ha-todo-plus-sound:"+this._hass?.user?.id,String(on));}catch{}this.notice="Completion sound "+(on?"enabled.":"disabled.");this.render();return;}
    if(cmd==="done"){this.showDone=!this.showDone;this.render();return;}
    if(cmd==="fold"){this.collapsed.has(id)?this.collapsed.delete(id):this.collapsed.add(id);this.render();Array.from(this.shadowRoot.querySelectorAll("[data-do]")).find(e=>e.dataset.do==="fold:"+id)?.focus();return;}
    if(cmd==="star"&&t){this.act("update_task",{task_id:id,changes:{important:!t.important}},{success:t.important?"Importance removed.":"Marked important."});return;}
    if(cmd==="day"&&t){this.act("set_my_day",{task_id:id,selected:!this.data.my_day.includes(id),date:this.data.today},{success:this.data.my_day.includes(id)?"Removed from My Day.":"Added to My Day."});return;}
    if(cmd==="task"&&t){this.openTask(t);return;}
    if(cmd==="pick"){this.openPicker();return;}
    if(cmd==="list"||cmd==="new-list"){this.openFolder("list",id);return;}
    if(cmd==="group"||cmd==="new-group")this.openFolder("group",id);
  }
  openDialog(title,body,setup){
    const dlg=this.shadowRoot.querySelector("dialog"), old=this.shadowRoot.activeElement;
    dlg.innerHTML='<div class="dialog-inner"><header class="dialog-head"><h3 id="dialog-title">'+esc(title)+'</h3><button class="tool" type="button" aria-label="Close details" data-close>'+icon("close")+'</button></header><div class="alert dialog-error" role="alert" hidden></div>'+body+'</div>';
    dlg.querySelector("[data-close]").onclick=()=>{if(!this.busy)dlg.close();};
    dlg.addEventListener("cancel",e=>{if(this.busy)e.preventDefault();});
    dlg.addEventListener("close",()=>{if(old?.isConnected)old.focus({preventScroll:true});this.render();},{once:true});
    setup(dlg);dlg.showModal();
  }
  openPicker(){
    const date=this.data.today,tasks=this.data.tasks.filter(t=>!t.completed), selected=new Set(this.data.my_day), suggest=new Set(this.data.suggestions);
    const getList=t=>this.data.lists.find(l=>l.id===t.list_id)?.name??"";
    const draw=(q="")=>tasks.filter(t=>!q||[t.title,getList(t)].join(" ").toLocaleLowerCase().includes(q.toLocaleLowerCase())).sort((a,b)=>Number(suggest.has(b.id))-Number(suggest.has(a.id))).map(t=>
      '<div class="suggestion"><span>'+esc(t.title)+' <small class="small">'+esc(getList(t))+(suggest.has(t.id)?" · Suggested":"")+'</small></span><button type="button" class="pill" data-pick="'+esc(t.id)+'" aria-pressed="'+selected.has(t.id)+'">'+(selected.has(t.id)?"Remove":"Add")+'</button></div>').join("");
    this.openDialog("Choose tasks for My Day",'<p class="small">This changes your focus list only. It never copies, moves, or completes a task.</p><label class="field">Find a task<input type="search" autofocus></label><div data-results></div>',dlg=>{
      const results=dlg.querySelector("[data-results]"), search=dlg.querySelector("input");
      const paint=()=>{
        results.innerHTML=draw(search.value)||'<p class="empty">No matching open tasks.</p>';
        results.querySelectorAll("[data-pick]").forEach(b=>b.onclick=async()=>{
          const id=b.dataset.pick, on=!selected.has(id);
          if(await this.act("set_my_day",{task_id:id,selected:on,date},{keepDialog:true,success:on?"Added to My Day.":"Removed from My Day."})){
            on?selected.add(id):selected.delete(id);
            b.setAttribute("aria-pressed",String(on));b.textContent=on?"Remove":"Add";
          }
        });
      };
      search.oninput=paint;paint();
    });
  }
  role(listId){return this.data.lists.find(l=>l.id===listId)?.role??"owner";}
  writable(listId){return this.role(listId)!=="viewer";}
  groupsOptions(selected,excluded=null){
    const groups=this.data.groups;
    const denied=new Set(excluded?[excluded]:[]);
    for(let i=0;i<groups.length;i++)for(const g of groups)if(denied.has(g.parent_id))denied.add(g.id);
    const label=g=>{let name=g.name,p=g.parent_id,seen=new Set([g.id]);while(p&&!seen.has(p)){const x=groups.find(y=>y.id===p);if(!x)break;seen.add(p);name=x.name+" / "+name;p=x.parent_id;}return name;};
    return '<option value="">No group</option>'+groups.filter(g=>!denied.has(g.id)).map(g=>'<option value="'+esc(g.id)+'"'+yes(g.id===selected,"selected")+'>'+esc(label(g))+'</option>').join("");
  }
  openFolder(kind,id){
    const group=kind==="group", entity=(group?this.data.groups:this.data.lists).find(x=>x.id===id);
    if(entity&&!group&&entity.role&&entity.role!=="owner")return;
    const title=(entity?"Manage ":"New ")+kind;
    const isDefault=!!entity?.is_default;
    const canDelete=entity&&!isDefault;
    const parentLabel=group?"Parent group":"Group";
    const initialGroup=group?entity?.parent_id:entity?.group_id;
    const calendar=entity&&!group?'<label class="field wide">Home Assistant calendar<select name="calendar"><option value="off"'+yes((entity.calendar_visibility??"off")==="off","selected")+'>Off (private)</option><option value="busy"'+yes(entity.calendar_visibility==="busy","selected")+'>Generic “Task due” events</option><option value="title"'+yes(entity.calendar_visibility==="title","selected")+'>Show task titles</option></select><span>Enabled events may be visible to all Home Assistant calendar users. Notes are never included.</span></label>':"";
    const shares=entity&&!group?'<section class="suggestions"><h3>Sharing</h3><p class="small">A viewer can read this list. An editor can change its tasks. Only share with an intended Home Assistant user.</p>'+Object.entries(entity.shares??{}).map(([id,role])=>'<div class="suggestion"><span>'+esc(id)+' · '+esc(role)+'</span><button type="button" class="pill" data-revoke="'+esc(id)+'">Revoke</button></div>').join("")+'<form data-share><div class="fields"><label class="field">Home Assistant user ID<input name="user_id" required></label><label class="field">Role<select name="role"><option value="viewer">Viewer</option><option value="editor">Editor</option></select></label></div><button type="submit" class="pill">Save sharing</button></form></section>':"";
    const form='<form data-folder><div class="fields"><label class="field wide">'+(group?"Group":"List")+' name<input name="name" value="'+esc(entity?.name)+'" required maxlength="100" autofocus></label><label class="field wide">'+parentLabel+'<select name="parent">'+this.groupsOptions(initialGroup,group?entity?.id:null)+'</select></label>'+calendar+'</div>'+(isDefault?'<p class="small">This list is the default for quick capture.</p>':"")+'<div class="dialog-footer">'+(canDelete?'<button class="secondary danger" type="button" data-delete>Delete</button>':'')+'<button type="submit" class="primary">Save</button></div></form>'+shares;
    this.openDialog(title,form,dlg=>{
      const f=dlg.querySelector("form");
      f.onsubmit=event=>{
        event.preventDefault();
        const fd=new FormData(f),name=String(fd.get("name")).trim();if(!name)return;
        const data={name,[group?"parent_id":"group_id"]:fd.get("parent")||null};if(entity)data[group?"group_id":"list_id"]=entity.id;if(entity&&!group)data.calendar_visibility=fd.get("calendar")||"off";
        this.act((entity?"update_":"create_")+kind,data);
      };
      const share=dlg.querySelector("[data-share]");
      if(share)share.onsubmit=e=>{e.preventDefault();const d=new FormData(share), user=String(d.get("user_id")).trim();if(user)this.act("share_list",{list_id:entity.id,user_id:user,role:d.get("role")},{success:"List sharing updated."});};
      dlg.querySelectorAll("[data-revoke]").forEach(b=>b.onclick=()=>{if(b.dataset.confirm!=="yes"){b.dataset.confirm="yes";b.textContent="Confirm revoke";return;}this.act("share_list",{list_id:entity.id,user_id:b.dataset.revoke,role:null},{success:"List access revoked."});});
      this.wireDelete(dlg,group?"Delete group? Lists will not be deleted.":"Delete this list and its tasks?",()=>this.act("delete_"+kind,{[group?"group_id":"list_id"]:entity.id},{success:"Deleted."}));
    });
  }
  openSettings(){
    this.openDialog("Task preferences",'<form><label class="field">My Day time zone<input name="timezone" required maxlength="100" value="'+esc(this.data.timezone??"")+'" placeholder="America/Chicago" autofocus></label><p class="small">My Day clears at midnight in this time zone. Completion sound is a preference on this browser.</p><div class="dialog-footer"><button type="button" class="pill" data-import-from-settings>Import from HA</button><button class="primary" type="submit">Save</button></div></form>',dlg=>{
      const f=dlg.querySelector("form");f.onsubmit=e=>{e.preventDefault();const zone=String(new FormData(f).get("timezone")).trim();if(zone)this.act("set_timezone",{timezone:zone},{success:"Time zone updated."});};
      dlg.querySelector("[data-import-from-settings]").onclick=()=>{if(!this.busy){dlg.close();this.openImport();}};
    });
  }
  openImport(){
    this.importLists=[]; this.importSelected=new Set(); this.includeCompleted=false; this.importBusy=true; this.importResult=""; this.error="";
    this.openDialog("Import from HA", this.importDialogBody(), dlg=>{
      const paint=()=>{
        const inner=dlg.querySelector(".dialog-inner");
        const head=inner.querySelector(".dialog-head").outerHTML;
        const err=inner.querySelector(".dialog-error").outerHTML;
        inner.innerHTML=head+err+this.importDialogBody();
        inner.querySelector("[data-close]").onclick=()=>{if(!this.busy&&!this.importBusy)dlg.close();};
        inner.querySelector("[data-close-import]")?.addEventListener("click",()=>{if(!this.importBusy)dlg.close();});
        inner.querySelector("[data-include-completed]")?.addEventListener("change",e=>{this.includeCompleted=e.target.checked;paint();});
        inner.querySelectorAll("[data-import]").forEach(box=>box.addEventListener("change",()=>{
          box.checked?this.importSelected.add(box.dataset.import):this.importSelected.delete(box.dataset.import);
          paint();
        }));
        const runBtn=inner.querySelector("[data-run-import]");
        if(runBtn)runBtn.onclick=()=>void run();
      };
      const run=async()=>{
        if(this.importBusy||!this.importSelected.size||!this._hass)return;
        this.importBusy=true;this.importResult="";paint();
        try{
          const response=await this._hass.callWS({type:"todo_plus/import_ha",entity_ids:[...this.importSelected],include_completed:this.includeCompleted});
          this.apply(response);
          this.importResult=this.importSummary(response.ack||{});
          this.notice=this.importResult;
        }catch(e){
          const box=dlg.querySelector(".dialog-error");
          box.textContent=e?.message||"Could not import those lists.";
          box.hidden=false;
        }finally{
          this.importBusy=false;paint();
        }
      };
      paint();
      void (async()=>{
        try{
          const payload=await this._hass.callWS({type:"todo_plus/ha_lists"});
          this.importLists=Array.isArray(payload?.lists)?payload.lists:[];
          this.importSelected=new Set(this.importLists.filter(list=>list.available!==false).map(list=>list.entity_id));
        }catch(e){
          this.importLists=[];
          const box=dlg.querySelector(".dialog-error");
          box.textContent=e?.message||"Could not load Home Assistant lists.";
          box.hidden=false;
        }finally{
          this.importBusy=false;paint();
        }
      })();
    });
  }
  wireDelete(dlg,prompt,action){
    const btn=dlg.querySelector("[data-delete]");if(!btn)return;
    btn.addEventListener("click",()=>{if(btn.dataset.confirm==="yes"){void action();return;}
      btn.dataset.confirm="yes";btn.textContent="Confirm delete";
      const p=document.createElement("p");p.className="small";p.textContent=prompt;btn.parentNode.before(p);
    });
  }
  openTask(t){
    const owner=this.writable(t.list_id), seenDate=this.data.today, disabled=owner?"":" disabled", original=t.steps??[];
    const source=this.data.lists.find(l=>l.id===t.list_id), audience=l=>JSON.stringify(Object.entries(l?.shares??{}).sort());
    const viewIds=this.data.lists.filter(l=>l.id===t.list_id||(source?.role==="owner"&&l.role==="owner"&&audience(l)===audience(source)));
    const selected=this.data.my_day.includes(t.id);
    const listSelect=viewIds.map(l=>'<option value="'+esc(l.id)+'"'+yes(l.id===t.list_id,"selected")+'>'+esc(l.name)+'</option>').join("");
    const members=new Set([source?.owner_id,...Object.keys(source?.shares??{}),this._hass?.user?.id]);
    const pattern=(this.data.users??[]).filter?.(u=>members.has(typeof u==="string"?u:u?.id))??[];
    const people=Array.isArray(pattern)?pattern.map(v=>typeof v==="string"?{id:v,name:v}:v).filter(v=>v?.id):[];
    if(this._hass?.user&&!people.some(u=>u.id===this._hass.user.id))people.push(this._hass.user);
    for(const id of members)if(id&&!people.some(u=>id===u.id))people.push({id,name:id});
    if(t.assigned_to&&!people.some(u=>u.id===t.assigned_to))people.push({id:t.assigned_to,name:t.assigned_to});
    const peopleOptions='<option value="">Unassigned</option>'+people.map(u=>'<option value="'+esc(u.id)+'"'+yes(u.id===t.assigned_to,"selected")+'>'+esc(u.name??u.id)+'</option>').join("");
    const repeatOptions='<option value="">Never</option>'+Object.entries(ruleNames).map(([x,y])=>'<option value="'+x+'"'+yes(x===t.repeat?.frequency,"selected")+'>'+y+'</option>').join("");
    const due=t.due??"";
    const html='<form data-edit><div class="fields"><label class="field wide">Task title<input name="title" value="'+esc(t.title)+'" maxlength="300" required autofocus'+disabled+'></label><label class="field wide">Notes<textarea name="notes" rows="3"'+disabled+'>'+esc(t.notes)+'</textarea></label><label class="field">List<select name="list_id"'+disabled+'>'+listSelect+'</select></label><label class="field">Assigned to<select name="assigned_to"'+disabled+'>'+peopleOptions+'</select></label><label class="field">Due date<input type="date" name="due" value="'+esc(due)+'"'+disabled+'></label><label class="field">Reminder<input type="datetime-local" name="reminder" value="'+esc(localDateTime(t.reminder,this.data.timezone))+'"'+disabled+'></label><label class="field">Repeat<select name="frequency"'+disabled+'>'+repeatOptions+'</select></label><label class="field">Repeat every<input type="number" name="interval" value="'+esc(t.repeat?.interval??1)+'" min="1" max="365"'+disabled+'></label><label class="field wide">Tags (comma-separated)<input name="tags" value="'+esc((t.tags??[]).join(", "))+'"'+disabled+'></label></div><div class="checks"><label><input type="checkbox" name="important"'+yes(t.important)+disabled+'> Important</label><label><input type="checkbox" name="completed"'+yes(t.completed)+disabled+'> Completed</label></div><div class="steps-title">Steps</div><div data-steps></div>'+(owner?'<button type="button" class="pill" data-addstep>'+icon("plus")+' Add step</button>':'<p class="small">Shared with view-only access.</p>')+'<div class="dialog-footer">'+(owner?'<button class="secondary danger" type="button" data-delete>Delete task</button>':'')+'<button class="secondary" type="button" data-today>'+icon("today")+' '+(selected?"Remove from My Day":"Add to My Day")+'</button>'+(owner?'<button class="primary" type="submit">Save</button>':'')+'</div></form>';
    this.openDialog("Task details",html,dlg=>{
      const f=dlg.querySelector("form"), rows=dlg.querySelector("[data-steps]"), today=dlg.querySelector("[data-today]");
      let myDay=selected;
      const addStep=s=>{
        const div=document.createElement("div");div.className="step";
        div.innerHTML='<input type="checkbox" aria-label="Step completed"'+yes(s?.completed)+disabled+'><input type="text" aria-label="Step title" maxlength="300" value="'+esc(s?.title)+'"'+disabled+'>'+(owner?'<button class="tool" type="button" aria-label="Remove step">'+icon("close")+'</button>':'');
        if(s?.id)div.dataset.id=s.id;
        div.querySelector("button")?.addEventListener("click",()=>div.remove());rows.append(div);return div;
      };
      original.forEach(addStep);
      dlg.querySelector("[data-addstep]")?.addEventListener("click",()=>addStep().querySelector("input[type=text]").focus());
      today.onclick=async()=>{
        if(await this.act("set_my_day",{task_id:t.id,selected:!myDay,date:seenDate},{keepDialog:true,success:myDay?"Removed from My Day.":"Added to My Day."})){
          myDay=!myDay;today.innerHTML=icon("today")+" "+(myDay?"Remove from My Day":"Add to My Day");
        }
      };
      if(owner)f.onsubmit=e=>{
        e.preventDefault();
        const fd=new FormData(f), get=k=>String(fd.get(k)??"").trim(), freq=get("frequency");
        const recurring=freq?{frequency:freq,interval:Number(get("interval"))||1}:null;
        if(recurring&&t.repeat?.timezone)recurring.timezone=t.repeat.timezone;
        if(recurring&&!get("due")){const x=dlg.querySelector(".dialog-error");x.textContent="Set a due date before repeating this task.";x.hidden=false;f.querySelector('[name="due"]').focus();return;}
        const reminder=get("reminder");let isoReminder=null;
        if(reminder)isoReminder=localDateTime(t.reminder,this.data.timezone)===reminder?t.reminder:reminder;
        const changes={title:get("title"),notes:get("notes"),list_id:get("list_id"),assigned_to:get("assigned_to")||null,due:get("due")||null,reminder:isoReminder,repeat:recurring,important:fd.has("important"),completed:fd.has("completed"),tags:[...new Set(get("tags").split(",").map(s=>s.trim()).filter(Boolean))],
          steps:Array.from(rows.children).map(x=>({id:x.dataset.id,title:x.querySelector('input[type="text"]').value.trim(),completed:x.querySelector('input[type="checkbox"]').checked})).filter(x=>x.title)};
        if(!changes.title)return;
        if(changes.list_id!==t.list_id&&changes.assigned_to&&!new Set([viewIds.find(l=>l.id===changes.list_id)?.owner_id,...Object.keys(viewIds.find(l=>l.id===changes.list_id)?.shares??{})]).has(changes.assigned_to))changes.assigned_to=null;
        this.act("update_task",{task_id:t.id,changes},{ding:changes.completed&&!t.completed,success:changes.completed&&!t.completed?"Task completed.":"Task updated."});
      };
      this.wireDelete(dlg,"Delete this task and its steps?",()=>this.act("delete_task",{task_id:t.id},{success:"Task deleted."}));
    });
  }
}

if(!customElements.get("todo-plus-panel")){
  class TodoPlusPanel extends TodoPlusWorkspace{
    set panel(value){this._panel=value;if(value?.config)this.setConfig(value.config);}
    get panel(){return this._panel;}
  }
  customElements.define("todo-plus-panel",TodoPlusPanel);
}
window.todoPlusImportSummary=importSummary;
window.todoPlusImportListMeta=importListMeta;

const CARD_DOC_URL = "https://github.com/SLYtiger16/ha-todo-plus#dashboard-card";
const CARD_DEFAULTS = {
  view: "day",
  title: "",
  show_quick_add: true,
  show_completed: false,
  compact: false,
  show_meta: true,
  max_tasks: 10,
  show_open_panel: true,
  show_view_switcher: true,
  completion_sound: true,
};
const normalizeMaxTasks = (value) => {
  if (value === 0 || value === "0" || value === "all" || value === "All") return 0;
  const n = Number(value);
  if (n === 5 || n === 10 || n === 20) return n;
  if (Number.isFinite(n) && n > 0) return Math.min(100, Math.round(n));
  return CARD_DEFAULTS.max_tasks;
};
const normalizeCardConfig = (config = {}) => {
  if (config == null || typeof config !== "object" || Array.isArray(config)) {
    throw new Error("Invalid To-do Plus card configuration");
  }
  const view = typeof config.view === "string" && config.view.trim()
    ? config.view.trim()
    : (typeof config.list === "string" && config.list.trim() ? "list:" + config.list.trim() : CARD_DEFAULTS.view);
  return {
    ...config,
    type: config.type || "custom:todo-plus-card",
    view,
    title: typeof config.title === "string" ? config.title : CARD_DEFAULTS.title,
    show_quick_add: config.show_quick_add !== false,
    show_completed: config.show_completed === true,
    compact: config.compact === true,
    show_meta: config.show_meta !== false,
    max_tasks: config.max_tasks === undefined ? CARD_DEFAULTS.max_tasks : normalizeMaxTasks(config.max_tasks),
    show_open_panel: config.show_open_panel !== false,
    show_view_switcher: config.show_view_switcher !== false,
    completion_sound: config.completion_sound !== false,
  };
};
const cardStyle = `
:host {display:block;color:var(--primary-text-color,#203246);--muted:var(--secondary-text-color,#52647a);--accent:var(--primary-color,#185f9c);--surface:var(--ha-card-background,var(--card-background-color,#fff));--line:var(--divider-color,#dbe4ec);--soft:color-mix(in srgb,var(--accent) 8%,var(--surface));--strong:color-mix(in srgb,var(--accent) 18%,var(--surface));--warn:var(--warning-color,#916000);--late:var(--error-color,#a92131);font-family:var(--ha-font-family,var(--paper-font-body1_-_font-family,system-ui,sans-serif));container-type:inline-size}
*{box-sizing:border-box} [hidden]{display:none!important} ha-icon{--mdc-icon-size:18px;display:inline-flex;flex:0 0 auto} button,input,select{font:inherit;color:inherit} button{border:0;background:none;cursor:pointer} button[disabled]{cursor:wait;opacity:.55} :focus-visible{outline:2px solid var(--accent);outline-offset:2px}
ha-card{display:block;overflow:hidden;background:var(--surface);color:inherit}
.card{padding:12px 14px 14px} .card.compact{padding:8px 10px 10px}
.head{display:flex;align-items:center;gap:8px;min-width:0} .head h2{margin:0;font-size:1.12rem;font-weight:700;line-height:1.2;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;min-width:0}
.pill-count{flex:0 0 auto;min-width:1.6rem;padding:2px 8px;border-radius:999px;background:var(--soft);color:var(--accent);font-size:.75rem;font-weight:750;text-align:center}
.icon-btn{width:36px;height:36px;border-radius:10px;display:inline-grid;place-items:center;flex:0 0 auto;color:var(--muted)} .icon-btn:hover{background:var(--soft);color:var(--accent)}
.switcher{display:flex;flex-wrap:wrap;gap:6px;padding:10px 0 2px} .chip{flex:0 0 auto;padding:5px 10px;border-radius:999px;border:1px solid var(--line);background:var(--surface);font-size:.78rem;color:var(--muted)} .chip[aria-pressed=true]{background:var(--strong);border-color:var(--accent);color:var(--primary-text-color,#203246);font-weight:700}
.addbar{display:flex;gap:8px;align-items:center;margin:10px 0 4px;background:var(--soft);padding:5px;border:1px solid var(--line);border-radius:12px} .addbar input{flex:1;min-width:0;border:0;background:transparent;padding:7px 8px} .add{padding:7px 11px;border-radius:9px;background:var(--accent);color:var(--text-primary-color,#fff);font-weight:700}
.quick{margin:4px 2px 0;font-size:.78rem;color:var(--muted)} .quick button{color:var(--accent);font-weight:700}
.rows{list-style:none;padding:0;margin:8px 0 0} .row{display:flex;gap:6px;align-items:flex-start;border-bottom:1px solid var(--line);padding:7px 0} .card.compact .row{padding:4px 0}
.tick{width:36px;height:36px;display:grid;place-items:center;flex:0 0 auto;cursor:pointer} .tick input{accent-color:var(--accent);width:18px;height:18px}
.body{flex:1;min-width:0;text-align:left;padding:4px 2px} .title{display:block;overflow-wrap:anywhere;font-weight:630} .title.finished{text-decoration:line-through;color:var(--muted)}
.meta{display:flex;flex-wrap:wrap;gap:4px 6px;margin-top:4px} .badge{display:inline-flex;align-items:center;padding:1px 7px;border-radius:999px;background:var(--soft);color:var(--muted);font-size:.72rem;font-weight:650} .badge.today{background:color-mix(in srgb,var(--accent) 16%,var(--surface));color:var(--accent)} .badge.late{background:color-mix(in srgb,var(--late) 14%,var(--surface));color:var(--late)}
.star{width:36px;height:36px;border-radius:10px;display:inline-grid;place-items:center;flex:0 0 auto;color:var(--muted)} .star[aria-pressed=true]{color:var(--warn)}
.details{margin:6px 0 2px 42px;padding:8px 10px;border-radius:10px;background:var(--soft);font-size:.82rem;color:var(--muted)} .details p{margin:0 0 6px} .steps{margin:0;padding-left:1.1rem}
.empty,.status{padding:16px 10px;border:1px dashed var(--line);border-radius:11px;margin-top:12px;text-align:center;color:var(--muted)} .alert{padding:8px 10px;border-radius:8px;border:1px solid var(--late);color:var(--late);margin-top:10px}
.more{margin-top:8px;color:var(--muted);font-size:.78rem} .sr{clip:rect(0,0,0,0);clip-path:inset(50%);width:1px;height:1px;overflow:hidden;white-space:nowrap;position:absolute}
.editor{display:grid;gap:12px;padding:4px 0 8px;color:var(--primary-text-color,#203246);font-family:var(--ha-font-family,system-ui,sans-serif)} .editor label{display:grid;gap:4px;font-size:.82rem;color:var(--secondary-text-color,#52647a)} .editor input[type=text],.editor select{width:100%;min-height:40px;border:1px solid var(--divider-color,#dbe4ec);border-radius:8px;padding:8px 10px;background:var(--card-background-color,#fff);color:var(--primary-text-color,#203246);font:inherit}
.toggles{display:grid;gap:8px} .toggles label{display:flex;align-items:center;gap:8px;color:var(--primary-text-color,#203246);font-size:.92rem} .toggles input{accent-color:var(--primary-color,#185f9c);width:18px;height:18px}
`;
const viewLabel = (view, lists=[]) => {
  const smartView = smart.find(x => x[0] === view);
  if (smartView) return smartView[2];
  if (String(view).startsWith("list:")) return lists.find(l => l.id === view.slice(5))?.name || "List";
  return "Tasks";
};
const dueBadge = (task, today) => {
  if (!task?.due) return "";
  const late = task.due < today && !task.completed;
  const isToday = task.due === today && !task.completed;
  const cls = late ? " late" : isToday ? " today" : "";
  const label = late ? "Overdue " + shortDate(task.due) : isToday ? "Today" : shortDate(task.due);
  return '<span class="badge'+cls+'">'+esc(label)+'</span>';
};

class TodoPlusCard extends HTMLElement {
  constructor(){
    super();
    this.attachShadow({mode:"open"});
    this.data={...fallback}; this.config=normalizeCardConfig({}); this.view=this.config.view;
    this.ready=false; this.busy=false; this.loading=false; this.error=""; this.notice="";
    this.expanded=null; this.sound=null; this.version=0; this.addDraft="";
  }
  static getConfigElement(){ return document.createElement("todo-plus-card-editor"); }
  static getStubConfig(){ return {type:"custom:todo-plus-card", ...CARD_DEFAULTS}; }
  getConfigElement(){ return TodoPlusCard.getConfigElement(); }
  getStubConfig(){ return TodoPlusCard.getStubConfig(); }
  setConfig(config){
    this.config=normalizeCardConfig(config);
    this.view=this.config.view;
    this.render();
  }
  set hass(hass){
    this._hass=hass;
    if(!this.ready && !this.loading && !this.error && this.isConnected) void this.refresh();
  }
  get hass(){ return this._hass; }
  getCardSize(){
    const rows = this.config.max_tasks || 8;
    return Math.max(3, Math.min(12, 3 + Math.ceil(rows / 2)));
  }
  getGridOptions(){ return {columns:12, min_columns:6, rows:this.getCardSize(), min_rows:4}; }
  get soundOn(){
    try { const saved=localStorage.getItem("ha-todo-plus-sound:"+this._hass?.user?.id); if(saved!==null) return saved==="true"; } catch {}
    return this.sound ?? this.config.completion_sound !== false;
  }
  connectedCallback(){
    this.render();
    this.refresh();
    this.timer=setInterval(()=>{ if(!document.hidden) this.refresh({quiet:true}); }, 30000);
    this.onVisible=()=>{ if(!document.hidden) this.refresh({quiet:true}); };
    document.addEventListener("visibilitychange", this.onVisible);
  }
  disconnectedCallback(){
    clearInterval(this.timer);
    clearTimeout(this.midnight);
    document.removeEventListener("visibilitychange", this.onVisible);
  }
  apply(incoming){
    if(!Array.isArray(incoming?.tasks) || !Array.isArray(incoming?.lists)) throw new Error("To-do Plus returned an invalid response.");
    this.data={...fallback, ...incoming}; this.ready=true;
    clearTimeout(this.midnight);
    const delay=Date.parse(incoming.next_midnight)-Date.now()+300;
    if(Number.isFinite(delay) && delay>0 && delay<2147483647) this.midnight=setTimeout(()=>this.refresh({quiet:true}), delay);
    if(this.view.startsWith("list:") && !this.data.lists.some(x => x.id === this.view.slice(5))) this.view=this.config.view.startsWith("list:") ? "day" : this.config.view;
  }
  async refresh({quiet=false}={}){
    if(!this._hass || this.loading || this.busy) return;
    this.loading=true; const version=this.version;
    if(!quiet && !this.ready){ this.error=""; this.render(); }
    try {
      const payload=await this._hass.callWS({type:"todo_plus/state"});
      if(version===this.version && !this.busy){ this.apply(payload); this.error=""; }
    } catch(e){ if(!quiet || !this.ready) this.error=e?.message || "Could not load To-do Plus."; }
    finally { this.loading=false; this.render(); }
  }
  awaitAudio(){
    if(!this.soundOn) return;
    try{
      const AC=window.AudioContext||window.webkitAudioContext; if(!AC) return;
      this.audio??=new AC();
      if(this.audio.state==="suspended") void this.audio.resume().catch(()=>{});
    } catch {}
  }
  ding(){
    if(!this.soundOn || this.audio?.state!=="running") return;
    try{
      const a=this.audio, t=a.currentTime;
      [587.33,783.99].forEach((f,i)=>{
        const o=a.createOscillator(), g=a.createGain(), s=t+i*.085;
        o.type="sine"; o.frequency.value=f;
        g.gain.setValueAtTime(.0001,s); g.gain.exponentialRampToValueAtTime(.09,s+.018); g.gain.exponentialRampToValueAtTime(.0001,s+.24);
        o.connect(g); g.connect(a.destination); o.start(s); o.stop(s+.25);
      });
    } catch {}
  }
  async act(action, data, {ding=false, success="Changes saved."}={}){
    if(this.busy || !this._hass) return false;
    if(ding) this.awaitAudio();
    this.busy=true; this.version++; this.error="";
    try {
      const response=await this._hass.callWS({type:"todo_plus/action", action, data});
      this.apply(response); this.notice=success;
      if(ding && response.ack?.completed_transition===true) this.ding();
      return true;
    } catch(e) {
      this.error=e?.message || "Could not save. Please try again.";
      return false;
    } finally {
      this.busy=false; this.render();
    }
  }
  role(listId){ return this.data.lists.find(l => l.id===listId)?.role ?? "owner"; }
  writable(listId){ return this.role(listId) !== "viewer"; }
  smartMatch(t, v=this.view){
    if(v==="day") return this.data.my_day.includes(t.id);
    if(v==="important") return t.important;
    if(v==="planned") return !!(t.due || t.reminder);
    if(v==="assigned") return !!t.assigned_to && t.assigned_to===this._hass?.user?.id;
    if(v==="done") return t.completed;
    if(String(v).startsWith("list:")) return t.list_id===v.slice(5);
    return true;
  }
  matchingTasks(){
    return this.data.tasks.filter(t => this.smartMatch(t));
  }
  visibleTasks(){
    const matched=this.matchingTasks();
    const open=matched.filter(t => !t.completed);
    const done=matched.filter(t => t.completed);
    const rows=this.view==="done" || this.config.show_completed ? [...open, ...done] : open;
    const limit=this.config.max_tasks;
    return limit ? rows.slice(0, limit) : rows;
  }
  hiddenCount(){
    const matched=this.matchingTasks();
    const total=(this.view==="done" || this.config.show_completed) ? matched.length : matched.filter(t => !t.completed).length;
    const shown=this.visibleTasks().length;
    return Math.max(0, total-shown);
  }
  openCount(){ return this.matchingTasks().filter(t => !t.completed).length; }
  headerTitle(){ return this.config.title.trim() || viewLabel(this.view, this.data.lists); }
  defaultListId(){
    if(String(this.view).startsWith("list:")) return this.view.slice(5);
    const writable=this.data.lists.filter(l => this.writable(l.id));
    return writable.find(l => l.is_default)?.id ?? writable[0]?.id ?? "";
  }
  taskMarkup(t){
    const steps=t.steps??[], disabled=this.writable(t.list_id)?"":" disabled";
    const meta=[];
    if(this.config.show_meta){
      const due=dueBadge(t, this.data.today); if(due) meta.push(due);
      if(steps.length) meta.push('<span class="badge">'+steps.filter(x=>x.completed).length+"/"+steps.length+"</span>");
      const list=this.data.lists.find(x=>x.id===t.list_id);
      if(list && this.view!=="list:"+list.id) meta.push('<span class="badge">'+esc(list.name)+"</span>");
    }
    const expanded=this.expanded===t.id;
    const details=expanded?'<div class="details">'+(t.notes?'<p>'+esc(t.notes)+'</p>':"<p>No notes.</p>")+(steps.length?'<ol class="steps">'+steps.map(s=>'<li>'+(s.completed?"✓ ":"")+esc(s.title)+"</li>").join("")+"</ol>":"")+"</div>":"";
    return '<li class="row"><label class="tick"><input type="checkbox" data-complete="'+esc(t.id)+'" aria-label="'+esc((t.completed?"Reopen ":"Complete ")+t.title)+'"'+(t.completed?" checked":"")+disabled+'></label><button class="body" type="button" data-expand="'+esc(t.id)+'" aria-expanded="'+expanded+'"><span class="title '+(t.completed?"finished":"")+'">'+esc(t.title)+'</span>'+(meta.length?'<span class="meta">'+meta.join("")+"</span>":"")+"</button><button type=\"button\" class=\"star\" aria-pressed=\""+!!t.important+"\" aria-label=\""+esc("Important: "+t.title)+"\" data-star=\""+esc(t.id)+"\""+disabled+">"+icon(t.important?"star":"important")+"</button></li>"+(expanded?"<li>"+details+"</li>":"");
  }
  switcherMarkup(){
    if(!this.config.show_view_switcher) return "";
    const chips=[...smart.map(([v,,label]) => [v,label]), ...this.data.lists.map(l => ["list:"+l.id, l.name])];
    return '<div class="switcher" role="tablist" aria-label="Task views">'+chips.map(([v,label]) => '<button type="button" class="chip" data-view="'+esc(v)+'" aria-pressed="'+(this.view===v)+'">'+esc(label)+"</button>").join("")+"</div>";
  }
  markup(){
    const title=this.headerTitle();
    const tasks=this.ready ? this.visibleTasks() : [];
    const hidden=this.ready ? this.hiddenCount() : 0;
    const empty=this.view==="day" ? "No tasks in My Day yet." : this.view==="done" ? "No completed tasks yet." : "Nothing to do here yet.";
    let body="";
    if(!this.ready){
      body=this.loading || !this.error ? '<p class="status">Loading tasks…</p>' : '<p class="status">Tasks are unavailable. Open To-do Plus or try again.</p>';
    } else if(!tasks.length){
      body='<div class="empty">'+esc(empty)+"</div>";
    } else {
      body='<ul class="rows">'+tasks.map(t => this.taskMarkup(t)).join("")+"</ul>"+(hidden?'<p class="more">'+hidden+" more in the full panel</p>":"");
    }
    const add=this.ready && this.config.show_quick_add && this.view!=="done" && this.defaultListId() && this.writable(this.defaultListId())
      ? '<form class="addbar"><input name="title" aria-label="New task title" placeholder="Add a task — try due tomorrow" maxlength="300" data-key="add" value="'+esc(this.addDraft)+'"><button class="add" type="submit">Add</button></form><div class="quick" data-quick hidden></div>'
      : "";
    return '<style>'+cardStyle+'</style><ha-card><div class="card'+(this.config.compact?" compact":"")+'"><header class="head"><h2>'+esc(title)+'</h2><span class="pill-count" aria-label="'+this.openCount()+' open tasks">'+this.openCount()+'</span>'+(this.config.show_open_panel?'<button type="button" class="icon-btn" data-open-panel title="Open full panel" aria-label="Open full panel">'+icon("open")+"</button>":"")+'</header>'+this.switcherMarkup()+'<span class="sr" role="status">'+esc(this.notice)+"</span>"+(this.error?'<div class="alert" role="alert">'+esc(this.error)+"</div>":"")+add+body+"</div></ha-card>";
  }
  render(){
    const root=this.shadowRoot;
    if(!root || typeof root.querySelector !== "function") return;
    const active=root.activeElement, key=active?.dataset?.key, cursor=active?.selectionStart;
    const draft=root.querySelector?.(".addbar input")?.value;
    if(typeof draft === "string") this.addDraft=draft;
    if(typeof root.innerHTML !== "string" && root.innerHTML == null) return;
    try { root.innerHTML=this.markup(); } catch { return; }
    this.bind(root);
    if(key){
      const next=Array.from(root.querySelectorAll("[data-key]")||[]).find(e => e.dataset.key===key);
      if(next){ next.focus?.({preventScroll:true}); if(cursor!=null) try{ next.setSelectionRange(cursor,cursor);}catch{} }
    }
  }
  bind(root){
    root.querySelector("[data-open-panel]")?.addEventListener("click", () => this.openPanel());
    root.querySelectorAll("[data-view]").forEach(btn => btn.addEventListener("click", () => { this.view=btn.dataset.view; this.expanded=null; this.render(); }));
    root.querySelectorAll("[data-expand]").forEach(btn => btn.addEventListener("click", () => { this.expanded=this.expanded===btn.dataset.expand?null:btn.dataset.expand; this.render(); }));
    root.querySelectorAll("[data-star]").forEach(btn => btn.addEventListener("click", () => this.toggleStar(btn.dataset.star)));
    root.querySelectorAll("input[data-complete]").forEach(box => box.addEventListener("change", async () => {
      box.disabled=true;
      const complete=box.checked;
      const ok=await this.completeTask(box.dataset.complete, complete);
      if(!ok && box.isConnected){ box.checked=!complete; box.disabled=false; }
    }));
    const form=root.querySelector(".addbar");
    if(!form) return;
    const field=form.querySelector("input[name=title]"), quick=root.querySelector("[data-quick]");
    const paint=()=>{
      const parsed=quickCapture(field.value, this.data.today);
      if(!quick) return;
      quick.hidden=!parsed;
      quick.innerHTML=parsed ? '<button type="button">Add with due date '+esc(shortDate(parsed.due))+"</button> · Enter uses this date" : "";
      if(parsed) quick.querySelector("button").onclick=() => this.quickAdd(field.value, parsed);
    };
    field?.addEventListener("input", () => { this.addDraft=field.value; paint(); });
    paint();
    form.addEventListener("submit", e => {
      e.preventDefault();
      const parsed=quickCapture(field.value, this.data.today);
      void this.quickAdd(field.value, parsed);
    });
  }
  openPanel(){
    const path="/todo-plus";
    try {
      if(this._hass?.navigate) this._hass.navigate(path);
      else {
        window.history?.pushState?.(null, "", path);
        window.dispatchEvent?.(new Event("location-changed"));
      }
    } catch { window.location.href=path; }
  }
  async completeTask(taskId, completed){
    return this.act("update_task", {task_id:taskId, changes:{completed}}, {ding:completed, success:completed?"Task completed.":"Task reopened."});
  }
  async toggleStar(taskId){
    const task=this.data.tasks.find(t => t.id===taskId);
    if(!task) return false;
    return this.act("update_task", {task_id:taskId, changes:{important:!task.important}}, {success:task.important?"Importance removed.":"Marked important."});
  }
  async quickAdd(raw, parsed=null){
    const text=String(raw||"").trim();
    const title=(parsed?.title || text).trim();
    const listId=this.defaultListId();
    if(!title || !listId) return false;
    const data={list_id:listId, title};
    if(parsed?.due) data.due=parsed.due;
    if(this.view==="day"){ data.my_day=true; data.date=this.data.today; }
    if(this.view==="important") data.important=true;
    const ok=await this.act("create_task", data, {success:"Task added."});
    if(ok) this.addDraft="";
    return ok;
  }
}

class TodoPlusCardEditor extends HTMLElement {
  constructor(){
    super();
    this.attachShadow({mode:"open"});
    this._config=normalizeCardConfig({});
    this._lists=[];
    this._loading=false;
  }
  setConfig(config){
    this._config=normalizeCardConfig(config || {});
    this.render();
  }
  set hass(hass){
    this._hass=hass;
    if(!this._lists.length && !this._loading) void this.loadLists();
    else this.render();
  }
  get hass(){ return this._hass; }
  async loadLists(){
    if(!this._hass?.callWS) return;
    this._loading=true;
    try {
      const payload=await this._hass.callWS({type:"todo_plus/state"});
      this._lists=Array.isArray(payload?.lists) ? payload.lists : [];
    } catch { this._lists=[]; }
    finally { this._loading=false; this.render(); }
  }
  viewOptions(){
    const current=this._config.view;
    const smartOpts=smart.map(([v,,label]) => '<option value="'+esc(v)+'"'+(current===v?" selected":"")+">"+esc(label)+"</option>").join("");
    const listOpts=this._lists.map(l => '<option value="list:'+esc(l.id)+'"'+(current==="list:"+l.id?" selected":"")+">"+esc(l.name)+"</option>").join("");
    const missing=current.startsWith("list:") && !this._lists.some(l => "list:"+l.id===current)
      ? '<option value="'+esc(current)+'" selected>Saved list</option>' : "";
    return smartOpts + (listOpts || missing ? '<optgroup label="Your lists">'+(listOpts||missing)+"</optgroup>" : "");
  }
  markup(){
    const c=this._config;
    const toggle=(name, label, on) => '<label><input type="checkbox" data-field="'+name+'"'+(on?" checked":"")+"> "+label+"</label>";
    return '<style>'+cardStyle+'</style><div class="editor">'+
      '<label>View or list<select data-field="view">'+this.viewOptions()+'</select></label>'+
      '<label>Header title<input type="text" data-field="title" maxlength="80" placeholder="'+esc(viewLabel(c.view, this._lists))+'" value="'+esc(c.title)+'"></label>'+
      '<label>Max visible tasks<select data-field="max_tasks">'+[["5","5"],["10","10"],["20","20"],["0","All"]].map(([v,l]) => '<option value="'+v+'"'+(String(c.max_tasks)===v || (v==="0" && !c.max_tasks)?" selected":"")+">"+l+"</option>").join("")+"</select></label>"+
      '<div class="toggles">'+
        toggle("show_quick_add","Show quick-add bar", c.show_quick_add)+
        toggle("show_completed","Show completed tasks", c.show_completed)+
        toggle("compact","Compact mode", c.compact)+
        toggle("show_meta","Show due dates & checklist progress", c.show_meta)+
        toggle("show_open_panel",'Show "Open full panel" button', c.show_open_panel)+
        toggle("show_view_switcher","Show view switcher", c.show_view_switcher)+
      "</div></div>";
  }
  render(){
    const root=this.shadowRoot;
    if(!root) return;
    try { root.innerHTML=this.markup(); } catch { return; }
    root.querySelectorAll("[data-field]").forEach(el => {
      const event=el.tagName==="SELECT" || el.type==="checkbox" ? "change" : "input";
      el.addEventListener(event, () => this.changed(el));
    });
  }
  changed(el){
    const field=el.dataset.field;
    const next={...this._config};
    if(el.type==="checkbox") next[field]=el.checked;
    else if(field==="max_tasks") next.max_tasks=normalizeMaxTasks(el.value);
    else next[field]=el.value;
    this._config=normalizeCardConfig(next);
    this.dispatchEvent(new CustomEvent("config-changed", {detail:{config:this._config}, bubbles:true, composed:true}));
  }
}

if(!customElements.get("todo-plus-card")) customElements.define("todo-plus-card", TodoPlusCard);
if(!customElements.get("todo-plus-card-editor")) customElements.define("todo-plus-card-editor", TodoPlusCardEditor);
window.customCards??=[];
if(!window.customCards.some(x => x.type==="todo-plus-card")){
  window.customCards.push({
    type: "todo-plus-card",
    name: "To-do Plus",
    description: "My Day, smart lists, quick add, and one-tap complete or star.",
    preview: true,
    documentationURL: CARD_DOC_URL,
  });
}
window.todoPlusNormalizeCardConfig=normalizeCardConfig;
window.todoPlusCardDefaults=CARD_DEFAULTS;

