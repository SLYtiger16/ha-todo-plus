const assert=require("node:assert/strict");
const http=require("node:http");
const fs=require("node:fs");
const path=require("node:path");
// Run with Playwright and a Chromium browser installed. CHROMIUM_PATH is optional.
const {chromium}=require("playwright");
const dir=path.join(__dirname,"../custom_components/todo_plus/frontend");
const html=`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
<todo-plus-panel></todo-plus-panel><script type="module">
import "/todo-plus-card.js";
const title = 'Pick clay <img src=x onerror=alert(1)>';
const fixture = {today:"2026-11-22", timezone:"America/Chicago", next_midnight:"", lists:[{id:"l",name:"Workshop",role:"owner",is_default:true,group_id:"g2",owner_id:"u",shares:{}},{id:"l2",name:"Shared",role:"viewer",owner_id:"v"}],groups:[{id:"g1",name:"Home",parent_id:null},{id:"g2",name:"Projects",parent_id:"g1"}],tasks:[{id:"t",title,list_id:"l",completed:false,important:true,notes:"Shelf",steps:[],due:"2026-11-22"},{id:"v1",title:"View-only task",list_id:"l2",completed:false,important:true,steps:[]}],my_day:[],suggestions:["t"],reminders_due:[]};
const stats = window.stats = {requests:[],ding:0,fail:false};
window.fixture=fixture;
window.AudioContext=class{constructor(){this.state="running";this.currentTime=0;this.destination={};}createOscillator(){return {frequency:{},connect(){},start(){stats.ding++},stop(){}}}createGain(){return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){}}}};
const card=document.querySelector("todo-plus-panel");card.setConfig({});card.hass={user:{id:"u",name:"Test Planner"},callWS:async req=>{
  stats.requests.push(req);
  if(req.type==="todo_plus/state")return structuredClone(fixture);
  if(stats.fail){stats.fail=false;throw Error("Test failure");}
  const d=req.data;let transition=false;
  if(req.action==="set_my_day"){
    if(d.date!==fixture.today)throw Error("Stale day");fixture.my_day=fixture.my_day.filter(x=>x!==d.task_id);if(d.selected)fixture.my_day.push(d.task_id);
  }
  if(req.action==="update_task"){const t=fixture.tasks.find(t=>t.id===d.task_id);transition=d.changes.completed===true&&!t.completed;Object.assign(t,d.changes);}
  if(req.action==="create_task"){if(d.my_day){if(d.date!==fixture.today)throw Error("Stale day");fixture.my_day.push("new");} fixture.tasks.push({id:"new",title:d.title,list_id:d.list_id,due:d.due,steps:[]});}
  return {...structuredClone(fixture),ack:{completed_transition:transition}};
}};
</script>`;
(async()=>{
const server=http.createServer((req,res)=>{
  const routes=["todo-plus-card.js","quick-capture.mjs"];
  const file=req.url.slice(1);
  if(routes.includes(file)){res.setHeader("Content-Type","text/javascript");res.end(fs.readFileSync(path.join(dir,file)));}else {res.setHeader("Content-Type","text/html");res.end(html);}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
let browser;
try{
browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH});
const page=await browser.newPage({viewport:{width:1000,height:900}});
const base='http://127.0.0.1:'+server.address().port;
await page.goto(base);
await page.getByRole("heading",{name:"Build your day"}).waitFor();
assert.equal(await page.locator('todo-plus-panel img').count(),0);
await page.getByRole("button",{name:"Choose existing tasks"}).click();
const dialog=page.getByRole("dialog");
await dialog.getByRole("button",{name:"Add",exact:true}).first().click();
await dialog.getByRole("button",{name:"Remove",exact:true}).waitFor();
assert.equal(await page.evaluate(()=>window.fixture.tasks.length),2);
await page.keyboard.press("Escape");
await page.getByRole("heading",{name:"Plan the rest of today"}).waitFor();
const tick=page.getByRole("checkbox",{name:/Complete Pick clay/});
await page.evaluate(()=>window.stats.fail=true);
await tick.click();
await page.getByRole("alert").getByText("Test failure").waitFor();
assert.equal(await page.evaluate(()=>window.stats.ding),0);
await tick.click();
await page.getByRole("button",{name:"Completed (1)",exact:true}).waitFor();
assert.equal(await page.evaluate(()=>window.stats.ding),2);
await page.getByRole("button",{name:"Completed (1)",exact:true}).click();
await page.getByRole("checkbox",{name:/Reopen Pick clay/}).click();
await tick.waitFor();
assert.equal(await page.evaluate(()=>window.stats.ding),2);
await page.getByRole("button",{name:/Pick clay/}).first().click();
await dialog.getByRole("button",{name:"Add step"}).click();
await dialog.getByRole("textbox",{name:"Step title"}).fill("Cut test");
await dialog.getByRole("checkbox",{name:"Step completed"}).check();
await dialog.getByRole("button",{name:"Save",exact:true}).click();
await page.getByText("1/1 steps").waitFor();
await page.evaluate(()=>{window.fixture.today="2026-11-23";window.fixture.my_day=[];});
await page.getByRole("button",{name:"Refresh tasks"}).click();
await page.getByRole("heading",{name:"Build your day"}).waitFor();
assert.equal(await page.evaluate(()=>window.fixture.tasks[0].completed),false);
const entry=page.getByRole("textbox",{name:"New task title"});
await entry.fill("Pack boxes due tomorrow");
await page.getByRole("button",{name:/Add with due date/}).click();
await page.getByRole("button",{name:/Pack boxes/}).waitFor();
assert.equal(await page.evaluate(()=>window.fixture.tasks.find(t=>t.id==="new").due),"2026-11-24");
await page.getByRole("button",{name:"All tasks",exact:false}).click();
assert.equal(await page.getByRole("checkbox",{name:"Complete View-only task"}).isDisabled(),true);
await page.getByRole("button",{name:"Manage Workshop"}).click();
await dialog.getByText("Enabled events may be visible", {exact:false}).waitFor();
await page.keyboard.press("Escape");
await page.setViewportSize({width:390,height:800});
await page.getByRole("button",{name:"Show lists"}).click();
await page.getByRole("button",{name:"Workshop",exact:false}).first().waitFor({state:"visible"});
await page.keyboard.press("Escape");
assert.equal(await page.getByRole("button",{name:"Show lists"}).getAttribute("aria-expanded"),"false");
console.log("Chromium smoke passed: mobile navigation, My Day selection/reset, editor steps, immutable viewer, confirmed completion ding, optional parsing and calendar warning.");
}finally{if(browser)await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
