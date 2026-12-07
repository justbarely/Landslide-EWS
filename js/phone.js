import { buildGrid } from "./model.js";
import { send, on } from "./bus.js";

const $ = (id) => document.getElementById(id);
const cells = buildGrid();
const me = cells.reduce((a, b) => (b.risk > a.risk ? b : a));   // demo location: the highest-risk cell
$("myLevel").textContent = me.level;
$("myLevel").className = me.level;
$("myCell").textContent = `Cell ${me.id} · updated ${new Date().toLocaleTimeString("en-IN", { hour12: false })}`;

// ---------- connectivity + offline outbox ----------
const outbox = [];
$("offline").addEventListener("change", (e) => {
  const off = e.target.checked;
  $("net").textContent = off ? "NO INTERNET — CELL BROADCAST ONLY" : "ONLINE";
  $("net").className = "chip " + (off ? "off" : "on");
  if (!off) flush();
});
const isOnline = () => !$("offline").checked;

function flush() {
  while (outbox.length) {
    const p = outbox.shift();
    send("sos.created", { ...p, wasQueued: true, queuedSeconds: Math.round((Date.now() - p.raisedAt) / 1000) });
  }
  $("queued").hidden = true;
}

// ---------- press-and-hold SOS (2 s) ----------
let timer = null, start = 0;
const ring = $("ring");
function down(e) {
  e.preventDefault(); start = Date.now();
  timer = setInterval(() => {
    const p = Math.min(1, (Date.now() - start) / 2000);
    ring.setAttribute("stroke-dashoffset", 490 * (1 - p));
    if (p >= 1) { up(); fire(); }
  }, 30);
}
function up() { clearInterval(timer); timer = null; ring.setAttribute("stroke-dashoffset", 490); }
["mousedown", "touchstart"].forEach((ev) => $("sos").addEventListener(ev, down));
["mouseup", "mouseleave", "touchend"].forEach((ev) => $("sos").addEventListener(ev, up));

function fire() {
  const p = { id: "SOS-" + Date.now().toString().slice(-6), name: "Rupam Das", cell: me.id, raisedAt: Date.now() };
  if (isOnline()) send("sos.created", p);
  else {
    outbox.push(p);
    $("queued").hidden = false;
    $("queued").textContent = `${outbox.length} REPORT QUEUED — will send when a signal returns`;
  }
  $("sosStatus").hidden = false;
  $("sosStatus").innerHTML = `<b>${p.id}</b> · ${isOnline() ? "sent — awaiting verification" : "saved on phone"}`;
}

// ---------- messages from the control room ----------
on((m) => {
  if (m.type === "sos.ack") {
    const a = m.payload;
    $("sosStatus").innerHTML = `<b>${a.id}</b> · responder ${a.responder} · ETA ${a.eta} min (25 km/h hill-road assumption)<br>
      Nearest shelter: ${a.shelter} · <a href="tel:112">Call 112</a>`;
  }
  if (m.type === "alert.authorised") {
    $("bcText").textContent = `${m.payload.level} landslide warning for cell ${m.payload.cell}. Move away from the slope base and go to the nearest shelter.`;
    $("broadcast").classList.add("show");
    siren();
  }
});
$("bcClose").addEventListener("click", () => $("broadcast").classList.remove("show"));

function siren() {
  try {
    const ctx = new AudioContext(), o = ctx.createOscillator(), g = ctx.createGain();
    o.connect(g); g.connect(ctx.destination); g.gain.value = 0.08;
    for (let i = 0; i < 6; i++) o.frequency.setValueAtTime(i % 2 ? 650 : 950, ctx.currentTime + i * 0.4);
    o.start(); o.stop(ctx.currentTime + 2.4);
  } catch { /* audio blocked until the user taps the page */ }
  navigator.vibrate?.([400, 200, 400]);
}
