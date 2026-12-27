/**
 * Render the To-do Plus frontend with fictional household data and capture
 * README screenshots plus a short demo video. No Home Assistant instance or
 * personal data is used.
 *
 *   NODE_PATH=/tmp/todo-plus-demo/node_modules node scripts/capture-demo.mjs
 */
import {createServer} from "node:http";
import {mkdirSync, readFileSync, writeFileSync} from "node:fs";
import {dirname, join} from "node:path";
import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";

const require = createRequire(import.meta.url);
const {chromium} = require("playwright");

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const frontend = join(root, "custom_components/todo_plus/frontend");
const media = join(root, "docs/media");
mkdirSync(media, {recursive: true});

const fixture = {
  today: "2026-12-27",
  timezone: "America/Chicago",
  next_midnight: "2026-12-28T00:00:00-06:00",
  user_id: "demo-user",
  groups: [{id: "g-home", name: "Household", parent_id: null}],
  lists: [
    {id: "l-projects", name: "Home Projects", role: "owner", owner_id: "demo-user", group_id: "g-home", is_default: false, shares: {}, calendar_visibility: "off"},
    {id: "l-groc", name: "Groceries", role: "owner", owner_id: "demo-user", group_id: "g-home", is_default: false, shares: {}, calendar_visibility: "off"},
    {id: "l-smart", name: "Smart Home", role: "owner", owner_id: "demo-user", group_id: "g-home", is_default: false, shares: {}, calendar_visibility: "off"},
    {id: "l-weekend", name: "Weekend Errands", role: "owner", owner_id: "demo-user", group_id: null, is_default: true, shares: {}, calendar_visibility: "off"},
  ],
  tasks: [
    {id: "t1", list_id: "l-projects", title: "Patch hallway drywall", notes: "Spackle, sand, and match the existing paint.", completed: false, important: true, due: "2026-12-28", reminder: null, tags: ["repair"], steps: [{id: "s1", title: "Buy patch kit", completed: true}, {id: "s2", title: "Sand and prime", completed: false}, {id: "s3", title: "Paint two coats", completed: false}], repeat: null, assigned_to: null},
    {id: "t2", list_id: "l-groc", title: "Restock breakfast staples", notes: "Oats, oat milk, berries.", completed: false, important: false, due: "2026-12-27", reminder: null, tags: ["shop"], steps: [], repeat: null, assigned_to: null},
    {id: "t3", list_id: "l-smart", title: "Replace hallway motion sensor battery", notes: "Use the spare CR2032 in the utility drawer.", completed: false, important: true, due: "2026-12-29", reminder: null, tags: ["maintenance"], steps: [{id: "s4", title: "Confirm sensor model", completed: true}, {id: "s5", title: "Swap battery", completed: false}], repeat: null, assigned_to: null},
    {id: "t4", list_id: "l-weekend", title: "Return library holds", notes: "", completed: false, important: false, due: "2026-12-28", reminder: null, tags: [], steps: [], repeat: null, assigned_to: null},
    {id: "t5", list_id: "l-smart", title: "Label spare remotes", notes: "Living room, guest room, patio.", completed: false, important: false, due: null, reminder: null, tags: ["organize"], steps: [], repeat: null, assigned_to: null},
    {id: "t6", list_id: "l-projects", title: "Tighten loose cabinet hinge", notes: "", completed: true, important: false, due: "2026-12-20", reminder: null, tags: [], steps: [], repeat: null, assigned_to: null},
  ],
  my_day: ["t1", "t2", "t3"],
  suggestions: ["t4"],
  reminders_due: [],
  smart: {important: ["t1", "t3"], planned: ["t1", "t2", "t3", "t4"], assigned_to_me: [], completed: ["t6"]},
};

const haLists = {
  lists: [
    {entity_id: "todo.shopping_list", name: "Shopping List", open: 6, completed: 2, available: true},
    {entity_id: "todo.household_chores", name: "Household Chores", open: 4, completed: 1, available: true},
    {entity_id: "todo.filter_reminders", name: "Filter Reminders", open: 3, completed: 0, available: true},
  ],
};

const html = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>To-do Plus demo</title>
<style>
  html,body{margin:0;background:#eef3f8;color:#203246;font-family:"Segoe UI",system-ui,sans-serif}
  .shell{max-width:1120px;margin:0 auto;padding:18px}
  todo-plus-panel,todo-plus-card,todo-plus-card-editor{display:block}
  todo-plus-panel{min-height:720px;background:#fff;border-radius:18px;box-shadow:0 16px 40px #18324a22}
  ha-icon{display:inline-flex;width:19px;height:19px;align-items:center;justify-content:center}
  ha-icon svg{width:19px;height:19px;fill:currentColor}
</style>
<todo-plus-panel></todo-plus-panel>
<script>
customElements.define("ha-icon", class extends HTMLElement {
  connectedCallback(){
    const name=this.getAttribute("icon")||"";
    const paths={
      "mdi:weather-sunny":"M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10m0-5 1.8 3.6L18 4.2l-.6 4.1L21 10l-3.6 1.8.6 4.1-4.2-1.4L12 18l-1.8-3.5-4.2 1.4.6-4.1L3 10l3.6-1.7L6 4.2l4.2 1.4z",
      "mdi:star-outline":"m12 17.3 6.2 3.7-1.6-7L22 9.2l-7.2-.6L12 2 9.2 8.6 2 9.2 7.4 14l-1.6 7z",
      "mdi:star":"m12 17.3 6.2 3.7-1.6-7L22 9.2l-7.2-.6L12 2 9.2 8.6 2 9.2 7.4 14l-1.6 7z",
      "mdi:calendar-blank-outline":"M19 4h-1V2h-2v2H8V2H6v2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2m0 16H5V10h14zm0-12H5V6h14z",
      "mdi:format-list-bulleted":"M7 5h14v2H7zm0 6h14v2H7zm0 6h14v2H7zM3 5h2v2H3zm0 6h2v2H3zm0 6h2v2H3z",
      "mdi:account-check-outline":"M12 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8m0 10c4.4 0 8 1.8 8 4v2H4v-2c0-2.2 3.6-4 8-4m7.6-8.6 1.4 1.4-4.2 4.2-2.1-2.1 1.4-1.4.7.7z",
      "mdi:check-all":"m2.5 12.5 1.4-1.4 3.1 3.1 1.1-1.1 1.4 1.4-2.5 2.5zm6 0 1.4-1.4 3.1 3.1 7.1-7.1 1.4 1.4-8.5 8.5z",
      "mdi:format-list-checkbox":"M3 5h2v2H3zm4 0h14v2H7zM3 11h2v2H3zm4 0h14v2H7zM3 17h2v2H3zm4 0h14v2H7z",
      "mdi:folder-outline":"M4 4h6l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2m0 4v10h16V8z",
      "mdi:plus":"M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z",
      "mdi:menu":"M3 6h18v2H3zm0 5h18v2H3zm0 5h18v2H3z",
      "mdi:close":"M6.4 5 12 10.6 17.6 5 19 6.4 13.4 12 19 17.6 17.6 19 12 13.4 6.4 19 5 17.6 10.6 12 5 6.4z",
      "mdi:dots-horizontal":"M6 10a2 2 0 1 1 0 4 2 2 0 0 1 0-4m6 0a2 2 0 1 1 0 4 2 2 0 0 1 0-4m6 0a2 2 0 1 1 0 4 2 2 0 0 1 0-4",
      "mdi:refresh":"M12 6V3L8 7l4 4V8a4 4 0 1 1-4 4H6a6 6 0 1 0 6-6",
      "mdi:magnify":"M10 4a6 6 0 1 1 0 12 6 6 0 0 1 0-12m8.7 13.3 3 3-1.4 1.4-3-3z",
      "mdi:volume-high":"M4 9v6h4l5 4V5L8 9zm11.5 3a3.5 3.5 0 0 0-1.5-2.9v5.8A3.5 3.5 0 0 0 15.5 12",
      "mdi:volume-off":"M4 9v6h4l5 4V5L8 9zm12.5 3 2.1-2.1 1.4 1.4L17.9 13.4 20 15.5l-1.4 1.4-2.1-2.1-2.1 2.1-1.4-1.4 2.1-2.1-2.1-2.1 1.4-1.4z",
      "mdi:chevron-down":"M7 10h10l-5 5z",
      "mdi:chevron-right":"M10 7v10l5-5z",
      "mdi:check":"M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z",
      "mdi:information-outline":"M11 7h2v2h-2zm0 4h2v6h-2zm1-9a10 10 0 1 0 0 20 10 10 0 0 0 0-20",
      "mdi:tag-outline":"M21.4 11.6 12.4 2.6A2 2 0 0 0 11 2H4a2 2 0 0 0-2 2v7a2 2 0 0 0 .6 1.4l9 9a2 2 0 0 0 2.8 0l7-7a2 2 0 0 0 0-2.8M6.5 8A1.5 1.5 0 1 1 8 6.5 1.5 1.5 0 0 1 6.5 8",
      "mdi:lightbulb-on-outline":"M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2m-2 17h4v1a2 2 0 0 1-4 0z",
      "mdi:import":"M14 12 10 8v3H3v2h7v3zm5-7H5a2 2 0 0 0-2 2v3h2V7h14v10H5v-3H3v3a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2"
    };
    this.innerHTML='<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true"><path fill="currentColor" d="'+(paths[name]||paths["mdi:check"])+'"/></svg>';
  }
});
</script>
<script type="module">
import "/todo-plus-card.js";
const fixture = ${JSON.stringify(fixture)};
const haLists = ${JSON.stringify(haLists)};
window.AudioContext=class{constructor(){this.state="running";this.currentTime=0;this.destination={};}createOscillator(){return {frequency:{},connect(){},start(){},stop(){}}}createGain(){return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){}}}};
const card=document.querySelector("todo-plus-panel");
card.setConfig({});
card.hass={user:{id:"demo-user",name:"Demo Planner"},callWS:async req=>{
  if(req.type==="todo_plus/state") return structuredClone(fixture);
  if(req.type==="todo_plus/ha_lists") return structuredClone(haLists);
  if(req.type==="todo_plus/import_ha"){
    const imported=[
      {id:"imp-shop",name:"Shopping List",role:"owner",owner_id:"demo-user",group_id:null,is_default:false,shares:{},calendar_visibility:"off"},
      {id:"imp-chores",name:"Household Chores",role:"owner",owner_id:"demo-user",group_id:null,is_default:false,shares:{},calendar_visibility:"off"},
      {id:"imp-filters",name:"Filter Reminders",role:"owner",owner_id:"demo-user",group_id:null,is_default:false,shares:{},calendar_visibility:"off"},
    ];
    fixture.lists.push(...imported.filter(list=>!fixture.lists.some(existing=>existing.name===list.name)));
    return {...structuredClone(fixture), ack:{lists_imported:3, lists_reused:0, tasks_imported:13, tasks_skipped:0, failed:[]}};
  }
  const d=req.data||{};
  if(req.action==="update_task"){
    const task=fixture.tasks.find(item=>item.id===d.task_id);
    const transition=d.changes?.completed===true && !task.completed;
    Object.assign(task, d.changes||{});
    if(d.changes?.steps) task.steps=d.changes.steps;
    fixture.smart.completed=fixture.tasks.filter(item=>item.completed).map(item=>item.id);
    fixture.smart.important=fixture.tasks.filter(item=>item.important&&!item.completed).map(item=>item.id);
    return {...structuredClone(fixture), ack:{completed_transition:transition}};
  }
  if(req.action==="set_my_day"){
    fixture.my_day=fixture.my_day.filter(id=>id!==d.task_id);
    if(d.selected) fixture.my_day.push(d.task_id);
  }
  return {...structuredClone(fixture), ack:{completed_transition:false}};
}};
</script>
`;

const server = createServer((req, res) => {
  const file = req.url.slice(1);
  if (file === "todo-plus-card.js" || file === "quick-capture.mjs") {
    res.setHeader("Content-Type", "text/javascript");
    res.end(readFileSync(join(frontend, file)));
    return;
  }
  res.setHeader("Content-Type", "text/html");
  res.end(html);
});

await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const base = "http://127.0.0.1:" + server.address().port;
const videoDir = join(media, ".capture");
mkdirSync(videoDir, {recursive: true});

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM_PATH || "/usr/bin/google-chrome",
});

try {
  const shot = await browser.newPage({viewport: {width: 1280, height: 860}, deviceScaleFactor: 2});
  await shot.goto(base);
  await shot.getByRole("heading", {name: "My Day"}).waitFor();
  await shot.screenshot({path: join(media, "my-day.png")});
  await shot.locator('button.rowtitle[data-do="task:t1"]').click();
  await shot.getByRole("dialog").waitFor();
  await shot.screenshot({path: join(media, "task-details.png")});
  await shot.keyboard.press("Escape");
  await shot.getByRole("button", {name: "Import from HA"}).click();
  await shot.getByRole("dialog").getByText("Shopping List").waitFor();
  await shot.screenshot({path: join(media, "import-from-ha.png")});
  await shot.close();

  const page = await browser.newPage({viewport: {width: 1200, height: 800}});
  await page.goto(base);
  await page.getByRole("heading", {name: "My Day"}).waitFor();
  let frame = 0;
  const snap = async (hold = 1) => {
    for (let i = 0; i < hold; i += 1) {
      const name = String(frame).padStart(3, "0") + ".png";
      await page.screenshot({path: join(videoDir, name)});
      frame += 1;
    }
  };
  await snap(10);
  await page.locator('button[data-view="important"]').click();
  await snap(8);
  await page.locator('button[data-view="planned"]').click();
  await snap(8);
  await page.locator('button[data-view="list:l-projects"]').click();
  await snap(7);
  await page.locator('button.rowtitle[data-do="task:t1"]').click();
  await page.getByRole("dialog").waitFor();
  await snap(12);
  await page.keyboard.press("Escape");
  await snap(4);
  await page.locator('button[data-view="day"]').click();
  await snap(5);
  await page.getByRole("checkbox", {name: /Complete Restock breakfast staples/}).click();
  await snap(9);
  await page.getByRole("button", {name: "Import from HA"}).click();
  await page.getByRole("dialog").getByText("Shopping List").waitFor();
  await snap(12);
  await page.getByRole("button", {name: "Import", exact: true}).click();
  await page.getByText("Imported 3 lists, 13 tasks.").waitFor();
  await snap(10);
  await page.close();
  console.log("Captured screenshots and", frame, "demo frames");
} finally {
  await browser.close();
  server.close();
}
