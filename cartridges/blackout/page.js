// What the Blackout adds to the page (out of index.html and style.css in v23.3): the grid chip under your cash, the bolt in the
// phone's status line, and the radar put away in the Underlay.
export const CHIP = '<div class="gridchip" id="gridChip" data-level="dark"><span class="gridicon">⚡</span><span id="gridLabel">BLACKOUT</span><span class="gridlease" id="gridLease"></span></div>';
export const BOLT = '<span id="mPower" data-level="dark">⚡</span>';
export const CSS = `
.gridchip{display:none;margin-top:7px;padding-top:7px;border-top:1px solid var(--line);align-items:center;gap:8px;font-size:9.5px;letter-spacing:.2em;font-weight:900}
.gridchip.show{display:flex}
.gridchip[data-level=dark]{color:#ff8b7e}
.gridchip[data-level=part]{color:var(--gold)}
.gridchip[data-level=full]{color:#6be38f}
.gridchip[data-level=dark] .gridicon{animation:gridflick 2.6s steps(1) infinite}
@keyframes gridflick{0%,100%{opacity:1}46%{opacity:.25}48%{opacity:1}52%{opacity:.2}}
.gridchip{font-weight:700;border-top-color:rgba(255,43,214,.35)}
.gridchip[data-level=dark]{color:#ff3a5e;text-shadow:0 0 10px rgba(255,58,94,.7)}
.gridchip[data-level=part]{color:var(--gold);text-shadow:0 0 10px rgba(255,178,62,.6)}
.gridchip[data-level=full]{color:#39ff9c;text-shadow:0 0 10px rgba(57,255,156,.6)}
@media (prefers-reduced-motion:reduce){.gridchip .gridicon{animation:none!important}}
.gridchip .gridlease{margin-left:auto;color:var(--cyan);text-shadow:0 0 8px var(--cyan);font-variant-numeric:tabular-nums;letter-spacing:.12em}
.gridchip .gridlease.low{color:var(--mag);text-shadow:0 0 8px var(--mag);animation:leasepulse 1s steps(2) infinite}
@keyframes leasepulse{50%{opacity:.35}}
body.mobile #mPower[data-level=dark]{color:#ff5470}
body.mobile #mPower[data-level=part]{color:#ffbf3c}
body.mobile #mPower[data-level=full]{color:#39ff9c}
.under .mapbox{visibility:hidden}
`;
