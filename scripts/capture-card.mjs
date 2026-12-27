/**
 * Capture sanitized Lovelace card and visual-editor screenshots with fictional data.
 *
 *   NODE_PATH=/tmp/todo-plus-demo/node_modules node scripts/capture-card.mjs
 */
import {createServer} from "node:http";
import {mkdirSync, readFileSync} from "node:fs";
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
  lists: [
    {id: "l-projects", name: "Home Projects", role: "owner", is_default: false},
    {id: "l-groc", name: "Groceries", role: "owner", is_default: true},
    {id: "l-smart", name: "Smart Home", role: "owner", is_default: false},
  ],
  tasks: [
    {id: "t1", list_id: "l-projects", title: "Patch hallway drywall", notes: "Spackle, sand, and match the existing paint.", completed: false, important: true, due: "2026-12-26", steps: [{id: "s1", title: "Buy patch kit", completed: true}, {id: "s2", title: "Sand and prime", completed: false}, {id: "s3", title: "Paint two coats", completed: false}]},
    {id: "t2", list_id: "l-groc", title: "Restock breakfast staples", notes: "Oats, oat milk, berries.", completed: false, important: false, due: "2026-12-27", steps: []},
    {id: "t3", list_id: "l-smart", title: "Replace hallway motion sensor battery", notes: "Use the spare CR2032.", completed: false, important: true, due: "2026-12-29", steps: [{id: "s4", title: "Confirm sensor model", completed: true}, {id: "s5", title: "Swap battery", completed: false}]},
    {id: "t4", list_id: "l-groc", title: "Return library holds", notes: "", completed: false, important: false, due: "2026-12-28", steps: []},
  ],
  my_day: ["t1", "t2", "t3"],
  suggestions: ["t4"],
};

const html = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>To-do Plus card demo</title>
<style>
  :root { --primary-text-color:#203246; --secondary-text-color:#52647a; --primary-color:#185f9c; --card-background-color:#fff; --ha-card-background:#fff; --divider-color:#dbe4ec; --error-color:#a92131; --warning-color:#916000; --text-primary-color:#fff; }
  html,body{margin:0;background:#eef3f8;color:#203246;font-family:"Segoe UI",system-ui,sans-serif}
  .shell{display:grid;grid-template-columns:minmax(280px,420px) minmax(280px,420px);gap:24px;max-width:920px;margin:0 auto;padding:28px}
  .frame{background:#fff;border-radius:16px;box-shadow:0 16px 40px #18324a22;overflow:hidden}
  .label{font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#52647a;margin:0 0 8px}
  ha-icon{display:inline-flex;width:18px;height:18px}
  ha-icon svg{width:18px;height:18px;fill:currentColor}
  @media (max-width:760px){.shell{grid-template-columns:1fr}}
</style>
<div class="shell">
  <section>
    <p class="label">Dashboard card</p>
    <div class="frame"><todo-plus-card></todo-plus-card></div>
  </section>
  <section>
    <p class="label">Visual editor</p>
    <div class="frame" style="padding:16px"><todo-plus-card-editor></todo-plus-card-editor></div>
  </section>
</div>
<script>
customElements.define("ha-icon", class extends HTMLElement {
  connectedCallback(){
    const name=this.getAttribute("icon")||"";
    const paths={
      "mdi:star-outline":"m12 17.3 6.2 3.7-1.6-7L22 9.2l-7.2-.6L12 2 9.2 8.6 2 9.2 7.4 14l-1.6 7z",
      "mdi:star":"m12 17.3 6.2 3.7-1.6-7L22 9.2l-7.2-.6L12 2 9.2 8.6 2 9.2 7.4 14l-1.6 7z",
      "mdi:open-in-new":"M14 3h7v7h-2V6.4l-9.3 9.3-1.4-1.4L17.6 5H14V3M5 5h6v2H7v10h10v-4h2v6H5V5z",
      "mdi:check":"M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"
    };
    this.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="'+(paths[name]||paths["mdi:check"])+'"/></svg>';
  }
});
</script>
<script type="module">
import "/todo-plus-card.js";
const fixture = ${JSON.stringify(fixture)};
const hass = {user:{id:"demo-user",name:"Demo Planner"}, callWS: async req => {
  if(req.type==="todo_plus/state") return structuredClone(fixture);
  const task = fixture.tasks.find(item => item.id === req.data?.task_id);
  if(req.action==="update_task" && task) Object.assign(task, req.data.changes||{});
  if(req.action==="create_task") fixture.tasks.push({id:"new", list_id:req.data.list_id, title:req.data.title, due:req.data.due||null, completed:false, important:!!req.data.important, notes:"", steps:[]});
  if(req.data?.my_day) fixture.my_day.push("new");
  return {...structuredClone(fixture), ack:{completed_transition:true, task_id:"new"}};
}};
const card = document.querySelector("todo-plus-card");
card.setConfig({type:"custom:todo-plus-card", view:"day"});
card.hass = hass;
const editor = document.querySelector("todo-plus-card-editor");
editor.setConfig({type:"custom:todo-plus-card", view:"day", show_quick_add:true, show_meta:true, max_tasks:10, show_open_panel:true, show_view_switcher:true});
editor.hass = hass;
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
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROMIUM_PATH || "/usr/bin/google-chrome",
});

try {
  const page = await browser.newPage({viewport: {width: 980, height: 820}, deviceScaleFactor: 2});
  await page.goto("http://127.0.0.1:" + server.address().port);
  await page.getByRole("heading", {name: "My Day"}).waitFor();
  await page.locator("todo-plus-card").screenshot({path: join(media, "dashboard-card.png")});
  await page.locator("todo-plus-card-editor").screenshot({path: join(media, "card-editor.png")});
  await page.getByRole("textbox", {name: "New task title"}).fill("Pack lunches due tomorrow");
  await page.getByRole("button", {name: /Add with due date/}).waitFor();
  await page.getByRole("button", {name: "Important: Restock breakfast staples"}).click();
  await page.getByRole("checkbox", {name: /Complete Restock breakfast staples/}).click();
  console.log("Captured dashboard card and editor screenshots");
} finally {
  await browser.close();
  server.close();
}
