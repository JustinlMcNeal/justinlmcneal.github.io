
import { startSoftRefresh, panelActive } from "../../js/admin/brain/brainSoftRefresh.js";
let n = 0;
const doc = { visibilityState: "visible", addEventListener() {}, removeEventListener() {} };
const hidden = new Set();
const panel = { classList: { contains: (c) => hidden.has(c) } };
const h = startSoftRefresh(panel, async () => { n++; }, { doc });
if (!(await h.tick(true)) || n !== 1) throw new Error("active tick");
doc.visibilityState = "hidden"; await h.tick(true); if (n !== 1) throw new Error("hidden doc ran");
doc.visibilityState = "visible"; hidden.add("hidden"); await h.tick(true); if (n !== 1) throw new Error("hidden panel ran");
hidden.clear(); if (await h.tick(false)) throw new Error("ran early");
h.stop();
console.log("soft-refresh ok", panelActive(panel, doc));
