// A fight's HUD, its markup and styles (v22.0; out of index.html and style.css in v23.3): the round's order along the top, your
// health, charge, action points and tools along the bottom; the usual HUD steps back (body.combat). fight-view.js fills it in.
export const PAGE = {
  before: 'mStatus',
  html: `
  <div class="combathud hidden" id="combatHUD" aria-label="Fight">
    <div class="cbtop"><span class="cbround" id="cbRound">ROUND 1</span><div class="cborder" id="cbOrder"></div></div>
    <div class="cbbottom">
      <div class="cbstats">
        <div class="cbbar"><span>HEALTH</span><div><i id="cbHp"></i></div><b id="cbHpT">14/14</b></div>
        <div class="cbbar charge"><span>CHARGE</span><div><i id="cbCharge"></i></div><b id="cbChargeT">100</b></div>
        <div class="cbap"><span>ACTIONS</span><span id="cbAp"></span></div>
      </div>
      <div class="cbtools" id="cbTools"></div>
      <div class="cbhint" id="cbHint"></div>
    </div>
  </div>
`,
  css: `
.combathud{position:absolute;inset:0;pointer-events:none;font-family:var(--mono);color:#e6fdff;z-index:6}
.combathud.hidden{display:none}
.cbtop{position:absolute;top:14px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:12px}
.cbround{font-weight:800;letter-spacing:.14em;font-size:12px;color:#7f8db8}
.cborder{display:flex;gap:6px}
.cbchip{display:flex;flex-direction:column;align-items:center;justify-content:center;width:44px;height:44px;border-radius:8px;background:rgba(8,10,16,.82);border:1px solid rgba(127,141,184,.35);font-weight:900;font-size:16px;line-height:1}
.cbchip small{font-size:8px;letter-spacing:.08em;margin-top:3px;color:#9fb2c8}
.cbchip.player{color:var(--cyan);border-color:rgba(var(--cyan-rgb),.5)}
.cbchip.foe{color:#ff8a5c;border-color:rgba(255,138,92,.45)}
.cbchip.now{transform:translateY(3px) scale(1.12);box-shadow:0 0 0 2px currentColor,0 0 18px currentColor}
.cbbottom{position:absolute;left:50%;bottom:18px;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:8px;width:min(860px,94vw)}
.cbstats{display:flex;gap:16px;align-items:center;background:rgba(8,10,16,.8);padding:8px 12px;border-radius:10px;border:1px solid rgba(127,141,184,.25)}
.cbbar{display:flex;align-items:center;gap:7px;font-size:10px;letter-spacing:.1em;color:#9fb2c8}
.cbbar div{width:120px;height:9px;border-radius:5px;background:#1a1f2e;overflow:hidden}
.cbbar i{display:block;height:100%;background:linear-gradient(90deg,#ff4a5a,#ff9b5c);transition:width .25s}
.cbbar.charge i{background:linear-gradient(90deg,var(--cyan),#8ab4ff)}
.cbbar b{color:#e6fdff;font-size:11px;min-width:34px}
.cbap{display:flex;align-items:center;gap:7px;font-size:10px;letter-spacing:.1em;color:#9fb2c8}
.cbap #cbAp{display:flex;gap:5px}
.cbap i{width:13px;height:13px;border-radius:50%;border:2px solid var(--cyan);opacity:.35}
.cbap i.on{background:var(--cyan);opacity:1;box-shadow:0 0 8px var(--cyan)}
.cbtools{display:flex;gap:8px;pointer-events:auto}
.cbtool{font:inherit;color:#e6fdff;background:rgba(8,10,16,.85);border:1px solid rgba(127,141,184,.4);border-radius:8px;padding:6px 12px;display:flex;flex-direction:column;align-items:center;font-size:12px;font-weight:800;letter-spacing:.06em;cursor:pointer}
.cbtool b{font-size:10px;color:#ffd36b}
.cbtool small{font-size:9px;color:#7f8db8;font-weight:600}
.cbtool.sel{border-color:var(--cyan);box-shadow:0 0 0 1px var(--cyan),0 0 14px rgba(var(--cyan-rgb),.5)}
.cbhint{font-size:11px;color:#9fb2c8;background:rgba(8,10,16,.7);padding:5px 10px;border-radius:6px;text-align:center}
.cbhint b{color:#ffd36b}
.bigtext.cb{color:#ff8a5c;font-size:clamp(22px,3.6vw,40px);top:22%}
body.combat .bottomright,body.combat .mapbox,body.combat .cornerhint,body.combat #mSpeed,body.combat .objective{opacity:0;pointer-events:none}
body.combat #touch .stick{display:none}
body.mobile .cbbottom{bottom:calc(10px + var(--sb));width:min(70vw,560px);left:calc(12px + var(--sl,0px));transform:none;align-items:flex-start}
body.mobile .cbtools,body.mobile .cbhint{display:none}
body.mobile .cbtop{top:calc(30px + var(--st,0px))}
body.mobile .tbtn.cb{min-width:76px;font-size:11px}
`
};
