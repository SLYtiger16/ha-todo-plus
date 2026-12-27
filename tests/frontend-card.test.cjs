const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const path=require("node:path");
const js=fs.readFileSync(path.join(__dirname,"../custom_components/todo_plus/frontend/todo-plus-card.js"),"utf8");

function shadow(){
  const root={innerHTML:"",activeElement:null,querySelector(){return null},querySelectorAll(){return []}};
  return root;
}
function load(){
  const elements=new Map();
  const context=vm.createContext({
    HTMLElement:class{
      attachShadow(){this.shadowRoot=shadow();return this.shadowRoot;}
      dispatchEvent(){return true;}
    },
    customElements:{get:k=>elements.get(k),define:(k,v)=>elements.set(k,v)},
    window:{},
    document:{createElement(name){const C=elements.get(name);return C?new C():{}}},
    CustomEvent:class{constructor(type,init){this.type=type;this.detail=init?.detail;}},
    clearTimeout,setTimeout,Intl,Date,
    localStorage:{store:{},getItem(k){return this.store[k]??null},setItem(k,v){this.store[k]=String(v)}},
  });
  new vm.Script(js,{filename:"todo-plus-card.js"}).runInContext(context);
  return {elements,window:context.window,context};
}

const fixture={
  today:"2026-12-27",
  lists:[
    {id:"l-groc",name:"Groceries",role:"owner",is_default:true},
    {id:"l-home",name:"Home Projects",role:"owner",is_default:false},
  ],
  tasks:[
    {id:"t1",list_id:"l-home",title:"Patch hallway drywall",notes:"Match paint",completed:false,important:true,due:"2026-12-26",steps:[{id:"s1",title:"Buy kit",completed:true},{id:"s2",title:"Sand",completed:false}]},
    {id:"t2",list_id:"l-groc",title:"Restock breakfast staples",notes:"",completed:false,important:false,due:"2026-12-27",steps:[]},
    {id:"t3",list_id:"l-groc",title:"Buy oat milk",notes:"",completed:true,important:false,due:null,steps:[]},
  ],
  my_day:["t1","t2"],
  suggestions:[],
};

test("card picker metadata, stub config, and visual editor are registered",()=>{
  const {elements,window}=load();
  const Card=elements.get("todo-plus-card");
  assert.equal(typeof Card.getConfigElement,"function");
  assert.equal(typeof Card.getStubConfig,"function");
  const stub=Card.getStubConfig();
  assert.equal(stub.view,"day");
  assert.equal(stub.show_quick_add,true);
  assert.equal(stub.max_tasks,10);
  const editor=Card.getConfigElement();
  assert.ok(editor instanceof elements.get("todo-plus-card-editor"));
  assert.equal(window.customCards[0].name,"To-do Plus");
  assert.equal(window.customCards[0].preview,true);
});

test("empty YAML config stays backward compatible and normalizes defaults",()=>{
  const {window}=load();
  const config=window.todoPlusNormalizeCardConfig({type:"custom:todo-plus-card"});
  assert.equal(config.view,"day");
  assert.equal(config.show_quick_add,true);
  assert.equal(config.show_completed,false);
  assert.equal(config.completion_sound,true);
  const legacy=window.todoPlusNormalizeCardConfig({completion_sound:false,list:"l-groc"});
  assert.equal(legacy.view,"list:l-groc");
  assert.equal(legacy.completion_sound,false);
});

test("card markup shows header count, quick add, due badges, and checklist progress",()=>{
  const {elements}=load();
  const card=new (elements.get("todo-plus-card"))();
  card.setConfig({view:"day",title:"Today"});
  card.apply(structuredClone(fixture));
  card.ready=true;
  const html=card.markup();
  assert.match(html,/<h2>Today<\/h2>/);
  assert.match(html,/pill-count/);
  assert.match(html,/>2<\/span>/);
  assert.match(html,/Add a task/);
  assert.match(html,/Patch hallway drywall/);
  assert.match(html,/Overdue Dec 26/);
  assert.match(html,/Today/);
  assert.match(html,/>1\/2</);
  assert.doesNotMatch(html,/Buy oat milk/);
  assert.match(html,/Open full panel/);
});

test("completed tasks, compact mode, and max visible tasks honor config",()=>{
  const {elements}=load();
  const card=new (elements.get("todo-plus-card"))();
  card.setConfig({view:"all",show_completed:true,compact:true,max_tasks:5,show_quick_add:false,show_open_panel:false,show_meta:false});
  card.apply(structuredClone(fixture));card.ready=true;
  const html=card.markup();
  assert.match(html,/card compact/);
  assert.match(html,/Buy oat milk/);
  assert.doesNotMatch(html,/Add a task/);
  assert.doesNotMatch(html,/Open full panel/);
  assert.doesNotMatch(html,/1\/2/);
});

test("empty, loading, and error states render cleanly",()=>{
  const {elements}=load();
  const card=new (elements.get("todo-plus-card"))();
  card.setConfig({});
  card.loading=true;
  assert.match(card.markup(),/Loading tasks/);
  card.loading=false;card.error="Could not load To-do Plus.";
  assert.match(card.markup(),/Could not load To-do Plus/);
  card.error="";card.apply({...structuredClone(fixture),tasks:[],my_day:[]});card.ready=true;
  assert.match(card.markup(),/No tasks in My Day yet/);
});

test("quick-add sends create_task and applies a parsed due date",async()=>{
  const {elements}=load();
  const card=new (elements.get("todo-plus-card"))();
  card.setConfig({view:"list:l-groc"});
  const data=structuredClone(fixture);
  card.apply(data);card.ready=true;
  const calls=[];
  card._hass={user:{id:"u"},callWS:async req=>{
    calls.push(req);
    if(req.action==="create_task"){
      data.tasks.push({id:"new",list_id:req.data.list_id,title:req.data.title,due:req.data.due,completed:false,important:false,steps:[]});
    }
    return {...data,ack:{task_id:"new"}};
  }};
  card.quickCapture=undefined;
  const parsed={title:"Pack boxes",due:"2026-12-28"};
  assert.equal(await card.quickAdd("Pack boxes due tomorrow",parsed),true);
  assert.equal(calls[0].action,"create_task");
  assert.equal(calls[0].data.title,"Pack boxes");
  assert.equal(calls[0].data.due,"2026-12-28");
  assert.equal(calls[0].data.list_id,"l-groc");
});

test("completion and star toggle call update_task and respect mute",async()=>{
  const {elements,context}=load();
  const card=new (elements.get("todo-plus-card"))();
  card.setConfig({});
  const data=structuredClone(fixture);
  card.apply(data);card.ready=true;
  const calls=[];
  card._hass={user:{id:"u"},callWS:async req=>{
    calls.push(req);
    const task=data.tasks.find(t=>t.id===req.data.task_id);
    const transition=req.data.changes?.completed===true && !task.completed;
    Object.assign(task,req.data.changes);
    return {...data,ack:{completed_transition:transition}};
  }};
  context.localStorage.setItem("ha-todo-plus-sound:u","false");
  assert.equal(card.soundOn,false);
  assert.equal(await card.completeTask("t2",true),true);
  assert.equal(calls[0].data.changes.completed,true);
  context.localStorage.setItem("ha-todo-plus-sound:u","true");
  assert.equal(card.soundOn,true);
  assert.equal(await card.toggleStar("t2"),true);
  assert.equal(calls[1].data.changes.important,true);
});

test("config editor lists smart views and custom lists and emits changes",async()=>{
  const {elements}=load();
  const editor=new (elements.get("todo-plus-card-editor"))();
  const events=[];
  editor.dispatchEvent=ev=>events.push(ev);
  editor.setConfig({type:"custom:todo-plus-card",view:"day"});
  editor._hass={callWS:async()=>({lists:fixture.lists})};
  await editor.loadLists();
  const html=editor.markup();
  assert.match(html,/My Day/);
  assert.match(html,/Important/);
  assert.match(html,/Planned/);
  assert.match(html,/Assigned to me/);
  assert.match(html,/All tasks/);
  assert.match(html,/Completed/);
  assert.match(html,/Groceries/);
  assert.match(html,/Home Projects/);
  assert.match(html,/Show quick-add bar/);
  assert.match(html,/Show completed tasks/);
  assert.match(html,/Compact mode/);
  assert.match(html,/Show due dates/);
  assert.match(html,/Max visible tasks/);
  assert.match(html,/Open full panel/);
  editor.changed({dataset:{field:"title"},type:"text",value:"Kitchen"});
  assert.equal(events[0].detail.config.title,"Kitchen");
  editor.changed({dataset:{field:"show_completed"},type:"checkbox",checked:true});
  assert.equal(events[1].detail.config.show_completed,true);
  editor.changed({dataset:{field:"max_tasks"},tagName:"SELECT",value:"0"});
  assert.equal(events[2].detail.config.max_tasks,0);
});
