const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const vm=require("node:vm");
const path=require("node:path");
const js=fs.readFileSync(path.join(__dirname,"../custom_components/todo_plus/frontend/todo-plus-card.js"),"utf8");

function load(){
  const elements=new Map();
  const context=vm.createContext({
    HTMLElement:class{attachShadow(){this.shadowRoot={querySelector(){return undefined}}}},
    customElements:{get:k=>elements.get(k),define:(k,v)=>elements.set(k,v)},
    window:{},document:{createElement(){return {}}},clearTimeout,setTimeout,Intl,Date,localStorage:{getItem(){return null}},
  });
  new vm.Script(js,{filename:"todo-plus-card.js"}).runInContext(context);
  const item=new (elements.get("todo-plus-panel"))();
  item.render=()=>{};
  return {item,window:context.window};
}

const lists=[
  {entity_id:"todo.groceries",name:"Groceries",open:4,completed:2,available:true},
  {entity_id:"todo.smart_home",name:"Smart Home",open:3,completed:0,available:true},
  {entity_id:"todo.offline",name:"Offline List",open:0,completed:0,available:false},
];

test("import summary describes lists, tasks, skips, and failures",()=>{
  const {item,window}=load();
  assert.equal(item.importSummary({lists_imported:3,tasks_imported:42}),"Imported 3 lists, 42 tasks.");
  assert.equal(window.todoPlusImportSummary({lists_imported:1,lists_reused:1,tasks_imported:1,tasks_skipped:2}),
    "Imported 2 lists, 1 task, skipped 2 already imported.");
  assert.match(item.importSummary({lists_imported:0,tasks_imported:0,failed:[{entity_id:"todo.x"}]}),/1 list could not be read/);
});

test("import list counts hide completed items until the toggle is on",()=>{
  const {item}=load();
  assert.equal(item.importListMeta(lists[0],false),"4 open");
  assert.equal(item.importListMeta(lists[0],true),"4 open · 2 completed");
  assert.equal(item.importListMeta(lists[2],true),"Unavailable");
});

test("import dialog lists discovered entities with checkboxes and the completed toggle",()=>{
  const {item}=load();
  item.importLists=lists;
  item.importSelected=new Set(["todo.groceries","todo.smart_home"]);
  item.includeCompleted=false;
  const html=item.importDialogBody();
  assert.match(html,/Include completed items/);
  assert.match(html,/data-import="todo.groceries"/);
  assert.match(html,/Groceries/);
  assert.match(html,/4 open/);
  assert.doesNotMatch(html,/4 open · 2 completed/);
  assert.match(html,/data-import="todo.offline"[^>]*disabled/);
  assert.match(html,/Original lists stay unchanged/);
  item.includeCompleted=true;
  assert.match(item.importDialogBody(),/4 open · 2 completed/);
});

test("import dialog shows loading, empty, progress, and result states",()=>{
  const {item}=load();
  item.importBusy=true;
  item.importLists=[];
  assert.match(item.importDialogBody(),/Looking for Home Assistant lists/);
  assert.match(item.importDialogBody(),/data-run-import/);
  assert.match(item.importDialogBody(),/Cancel/);
  item.importBusy=false;
  assert.match(item.importDialogBody(),/No Home Assistant to-do lists were found/);
  item.importLists=lists.slice(0,1);
  item.importSelected=new Set(["todo.groceries"]);
  item.importBusy=true;
  assert.match(item.importDialogBody(),/Importing selected lists/);
  item.importBusy=false;
  item.importResult="Imported 1 list, 4 tasks.";
  assert.match(item.importDialogBody(),/Imported 1 list, 4 tasks/);
});

test("sidebar markup includes the Import from HA control",()=>{
  assert.match(js,/data-do="import-ha"/);
  assert.match(js,/Import from HA/);
  assert.match(js,/todo_plus\/ha_lists/);
  assert.match(js,/todo_plus\/import_ha/);
});
