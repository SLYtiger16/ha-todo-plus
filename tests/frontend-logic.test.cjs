const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const path=require("node:path");
const js=fs.readFileSync(path.join(__dirname,"../custom_components/todo_plus/frontend/todo-plus-card.js"),"utf8");
function load(){
  const elements=new Map();
  const context=vm.createContext({HTMLElement:class{attachShadow(){this.shadowRoot={querySelector(){return undefined}}}},customElements:{get:k=>elements.get(k),define:(k,v)=>elements.set(k,v)},window:{},document:{createElement(){return {}}},clearTimeout,setTimeout,Intl,Date,localStorage:{getItem(){return null}}});
  new vm.Script(js,{filename:"todo-plus-card.js"}).runInContext(context);
  const item=new (elements.get("todo-plus-panel"))();
  item.render=()=>{};
  return {item,elements,window:context.window};
}
const task={id:"t",list_id:"l",title:"<i>Fix shelf</i>",important:true,steps:[],completed:false,due:"2026-11-20"};
const data={today:"2026-11-22", lists:[{id:"l",name:"Shop",role:"owner",group_id:"b"}],groups:[{id:"a",name:"Home",parent_id:null},{id:"b",name:"Shop Group",parent_id:"a"}],tasks:[task],my_day:[],suggestions:["t"]};
test("registers both card and sidebar panel",()=>{
  const {elements,window}=load();
  assert.ok(elements.has("todo-plus-card")); assert.ok(elements.has("todo-plus-panel"));
  assert.ok(elements.has("todo-plus-card-editor"));
  assert.equal(window.customCards[0].type,"todo-plus-card");
  assert.equal(window.customCards[0].name,"To-do Plus");
  assert.equal(window.customCards[0].preview,true);
  assert.match(window.customCards[0].documentationURL,/ha-todo-plus/);
});
test("keeps references and resets My Day only upon backend date change",()=>{
  const {item}=load();
  item.apply(data);assert.equal(item.visibleTasks().length,0);
  item.apply({...data,my_day:["t"]});assert.equal(item.visibleTasks()[0],task);
  item.apply({...data,today:"2026-11-23",my_day:[]});assert.equal(item.visibleTasks().length,0);
  item.view="important";assert.equal(item.visibleTasks()[0],task);assert.equal(task.completed,false);
});
test("all dynamic task text escapes HTML, nested lists build correctly",()=>{
  const {item}=load();item.apply(data);
  assert.match(item.taskRow(task),/&lt;i&gt;Fix shelf&lt;\/i&gt;/);
  assert.doesNotMatch(item.taskRow(task),/<i>Fix shelf<\/i>/);
  assert.match(item.tree(),/Home.*Shop Group.*Shop/);
  item.collapsed.add("a");assert.doesNotMatch(item.tree(),/Shop Group/);
});
test("viewer can read rows but cannot complete or star them",()=>{
  const {item}=load();item.apply({...data,lists:[{id:"l",name:"Shop",role:"viewer"}]});
  const row=item.taskRow(task);
  assert.match(row,/<input[^>]* disabled>/);assert.match(row,/<button[^>]*data-do="star:t"[^>]* disabled>/);
});
test("plays only when sync acknowledges successful completion transition",async()=>{
  const {item}=load();item.apply(data);
  let count=0;item.ding=()=>count++;
  let payload={...data,ack:{completed_transition:false}};
  item._hass={callWS:async()=>payload};
  assert.equal(await item.act("update_task",{task_id:"t",changes:{completed:true}},{ding:true}),true);
  assert.equal(count,0);
  payload={...data,ack:{completed_transition:true}};
  assert.equal(await item.act("update_task",{task_id:"t",changes:{completed:true}},{ding:true}),true);
  assert.equal(count,1);
  item._hass={callWS:async()=>{throw Error("rejected");}};
  assert.equal(await item.act("update_task",{task_id:"t",changes:{completed:true}},{ding:true}),false);
  assert.equal(count,1);
});
