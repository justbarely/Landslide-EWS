// Tiny message bus between the dashboard and the citizen app.
// Uses BroadcastChannel so two tabs in the same browser can talk with no server.
const ch = new BroadcastChannel("ews");
export const send = (type, payload) => ch.postMessage({ type, payload, ts: new Date().toISOString() });
export const on = (fn) => ch.addEventListener("message", (e) => fn(e.data));
