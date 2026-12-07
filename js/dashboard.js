import { buildGrid, COLS, ROWS, COLORS, FEATURE_IMPORTANCE } from "./model.js";
import { send, on } from "./bus.js";

const cells = buildGrid();
const byId = Object.fromEntries(cells.map((c) => [c.id, c]));
const $ = (id) => document.getElementById(id);
const fmt = (n, d = 2) => Number(n).toFixed(d);
const now = () => new Date().toLocaleTimeString("en-IN", { hour12: false });
let auditCount = 0;

// ---------- map ----------
const svg = $("map"), NS = "http://www.w3.org/2000/svg";
svg.setAttribute("viewBox", `0 0 ${COLS} ${ROWS}`);
svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
const defs = document.createElementNS(NS, "defs");
defs.innerHTML = `<pattern id="hatch" width="1" height="1" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
  <line x1="0" y1="0" x2="0" y2="1" stroke="#fff" stroke-width="0.35"/></pattern>`;
svg.appendChild(defs);
for (const c of cells) {
  const r = document.createElementNS(NS, "rect");
  Object.entries({ x: c.col, y: c.row, width: 1, height: 1, fill: COLORS[c.level], "fill-opacity": 0.75 })
    .forEach(([k, v]) => r.setAttribute(k, v));
  r.dataset.id = c.id;
  r.addEventListener("click", () => inspect(c.id));
  svg.appendChild(r);
  if (c.level === "SEVERE") {           // hatch so SEVERE is not shown by colour alone
    const h = r.cloneNode(); h.setAttribute("fill", "url(#hatch)"); h.setAttribute("fill-opacity", 1);
    h.style.pointerEvents = "none"; svg.appendChild(h);
  }
}
$("legend").innerHTML = Object.entries(COLORS)
  .map(([k, v]) => `<div><i style="background:${v}"></i>${k}</div>`).join("");

// ---------- cell inspector ----------
function inspect(id) {
  const c = byId[id];
  svg.querySelectorAll("rect.sel").forEach((r) => r.classList.remove("sel"));
  svg.querySelector(`rect[data-id="${id}"]`).classList.add("sel");
  const rows = FEATURE_IMPORTANCE.map(([f, imp], i) =>
    `<tr><td>${f}</td><td class="num">${c.features[f]}</td>
     <td style="width:90px"><div class="bar" style="width:${imp * 250}%"></div></td>
     <td class="num meta">${i < 3 ? imp.toFixed(2) : ""}</td></tr>`).join("");
  $("inspector").innerHTML = `
    <h2>Cell inspector</h2>
    <div><span class="id">${c.id}</span> · <span class="tag ${c.level}">${c.level}</span> · risk <b class="num">${fmt(c.risk)}</b></div>
    <div class="calc">susceptibility ${fmt(c.susceptibility)} × trigger ${fmt(c.trigger)} = ${fmt(c.risk)}<br>
      trigger = 0.6 × (${fmt(c.rain7d, 0)}/150 → ${fmt(c.rainTerm)})<br>
      &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;+ 0.4 × ((${fmt(c.soil)}−0.30)/0.15 → ${fmt(c.soilTerm)})</div>
    <table><tr><th>Feature</th><th>Value</th><th colspan="2">Model importance</th></tr>${rows}</table>
    <p class="meta" style="margin-top:6px">population est. ${c.population.toLocaleString("en-IN")} · sample data</p>`;
}

// ---------- alerts: the authorisation gate ----------
// No code path creates an alert as AUTHORISED. Only authorise() can, and
// SEVERE needs two different officer IDs (two-person rule).
const alerts = cells.filter((c) => c.level === "SEVERE" || c.level === "HIGH")
  .sort((a, b) => b.risk - a.risk).slice(0, 4)
  .map((c, i) => ({ id: `ALT-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${String(i + 1).padStart(3, "0")}`,
    cell: c, status: "PENDING", officers: [], expires: Date.now() + 90 * 60 * 1000 }));

function renderAlerts() {
  $("alerts").innerHTML = alerts.map((a) => {
    const left = Math.max(0, a.expires - Date.now());
    const mm = String(Math.floor(left / 60000)).padStart(2, "0"), ss = String(Math.floor(left / 1000) % 60).padStart(2, "0");
    const top = FEATURE_IMPORTANCE.slice(0, 3).map(([f]) => `${f} ${a.cell.features[f]}`).join(" · ");
    const done = a.status === "AUTHORISED" || a.status === "REJECTED";
    return `<div class="card">
      <div class="row"><span class="id">${a.id}</span><span><span class="tag ${a.cell.level}">${a.cell.level}</span> <span class="meta num cd" data-id="${a.id}">⏱ ${mm}:${ss}</span></span></div>
      <div>Cell <span class="id">${a.cell.id}</span> · risk <b class="num">${fmt(a.cell.risk)}</b></div>
      <div class="meta">top factors: ${top}</div>
      <div class="meta">population est. ${a.cell.population.toLocaleString("en-IN")} · status <b>${a.status}</b>
        ${a.officers.length ? "· by " + a.officers.join(", ") : ""}</div>
      ${a.cell.level === "SEVERE" && !done ? `<div class="warn">SEVERE — two-officer authorisation required</div>` : ""}
      <div class="acts">
        <button class="primary" data-act="auth" data-id="${a.id}" ${done ? "disabled" : ""}>AUTHORISE</button>
        <button data-act="reject" data-id="${a.id}" ${done ? "disabled" : ""}>Reject</button>
        <button data-act="inspect" data-id="${a.cell.id}">Inspect</button>
      </div></div>`;
  }).join("");
}

$("alerts").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.act === "inspect") return inspect(b.dataset.id);
  const a = alerts.find((x) => x.id === b.dataset.id);
  if (b.dataset.act === "reject") {
    const reason = prompt("Reason for rejection?"); if (!reason) return;
    a.status = "REJECTED"; log(`ALERT_REJECTED ${a.id} — ${reason}`);
  } else authorise(a, prompt("Officer ID?", a.officers.length ? "OFFICER-02" : "OFFICER-01"));
  renderAlerts(); renderKpis();
});

function authorise(a, officer) {
  if (!officer) return log(`REFUSED ${a.id} — officer ID required`);
  if (Date.now() > a.expires) return log(`REFUSED ${a.id} — alert expired`);
  if (a.officers.includes(officer)) return log(`REFUSED ${a.id} — same officer cannot approve twice`);
  a.officers.push(officer);
  if (a.cell.level === "SEVERE" && a.officers.length < 2) {
    a.status = "PENDING_SECOND"; return log(`FIRST APPROVAL ${a.id} by ${officer} — waiting for second officer`);
  }
  a.status = "AUTHORISED";
  log(`ALERT_AUTHORISED ${a.id} by ${a.officers.join(" + ")}`);
  log(`CAP 1.2 → cell-broadcast gateway (SIMULATED) msg ${a.id}`);
  send("alert.authorised", { id: a.id, cell: a.cell.id, level: a.cell.level });
}

// ---------- SOS from the citizen app ----------
on((m) => {
  if (m.type === "sos.created") {
    const p = m.payload, queued = p.wasQueued ? ` · QUEUED OFFLINE ${p.queuedSeconds}s` : "";
    log(`SOS ${p.id} from ${p.name} at ${p.cell} — UNVERIFIED${queued}`);
    send("sos.ack", { id: p.id, responder: "Team Alpha (SIMULATED)", eta: 14, shelter: "Haflong Govt. School · 2.1 km" });
  }
});

// ---------- feed, KPIs, clock ----------
function log(text) {
  auditCount++;
  $("feed").insertAdjacentHTML("afterbegin", `<div>${now()} ${text}</div>`);
  $("audit").textContent = `AUDIT CHAIN ✓ ${auditCount} entries`;
}
function renderKpis() {
  const n = (l) => cells.filter((c) => c.level === l).length;
  const pending = alerts.filter((a) => a.status.startsWith("PENDING")).length;
  $("kpis").innerHTML = [["Severe", n("SEVERE")], ["High", n("HIGH")], ["Moderate", n("MODERATE")],
    ["Pending alerts", pending], ["Cells", cells.length]]
    .map(([k, v]) => `<div class="kpi"><b class="num">${v}</b><span>${k}</span></div>`).join("");
}
function tick() {
  $("clock").textContent = new Date().toLocaleString("en-IN", { hour12: false }) + " IST";
  document.querySelectorAll(".cd").forEach((el) => {      // update countdowns only, never redraw buttons
    const a = alerts.find((x) => x.id === el.dataset.id), left = Math.max(0, a.expires - Date.now());
    el.textContent = `⏱ ${String(Math.floor(left / 60000)).padStart(2, "0")}:${String(Math.floor(left / 1000) % 60).padStart(2, "0")}`;
    el.style.color = left < 15 * 60000 ? "var(--severe)" : "";
  });
}
setInterval(tick, 1000); tick();

log("SYSTEM grid scored — scripted storm, sample data");
renderAlerts(); renderKpis();
inspect(new URLSearchParams(location.search).get("cell") || alerts[0].cell.id);
