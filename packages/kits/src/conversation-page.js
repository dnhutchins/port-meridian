// A conversation's box, its markup and styles (v21.2; out of index.html and style.css in v23.3). conversation.js fills it in.
// (v22.15) body.skyview: the camera is over the city, and the picture is the whole of it.
export const PAGE = {
  before: 'actMenu',
  html: `
  <div class="dialog hidden" id="dialog" role="dialog" aria-label="Conversation">
    <div class="dlgportrait" id="dlgPortrait"><span id="dlgGlyph"></span></div>
    <div class="dlgbody">
      <div class="dlgname"><b id="dlgName"></b><i id="dlgTag"></i></div>
      <div class="dlgtext" id="dlgText"></div>
      <div class="dlgchoices" id="dlgChoices"></div>
      <div class="dlgfoot" id="dlgFoot"><kbd>E</kbd> CONTINUE</div>
    </div>
  </div>
`,
  css: `
.dialog{position:absolute;left:50%;bottom:34px;transform:translateX(-50%);width:min(760px,calc(100vw - 36px));display:flex;gap:16px;padding:16px 18px;z-index:30;pointer-events:auto; background:linear-gradient(180deg,rgba(7,9,22,.92),rgba(4,5,14,.95));border:1px solid rgba(var(--cyan-rgb),.5);box-shadow:0 0 0 1px rgba(var(--mag-rgb),.25),0 0 26px rgba(var(--cyan-rgb),.22),0 18px 40px rgba(0,0,0,.55);clip-path:polygon(0 0,calc(100% - 16px) 0,100% 16px,100% 100%,16px 100%,0 calc(100% - 16px))}
.dialog.hidden{display:none}
.dlgportrait{flex:0 0 76px;height:76px;display:grid;place-items:center;border:1px solid var(--mag);background:repeating-linear-gradient(0deg,rgba(var(--mag-rgb),.12) 0 2px,transparent 2px 4px),rgba(var(--mag-rgb),.06);box-shadow:0 0 14px rgba(var(--mag-rgb),.4) inset,0 0 12px rgba(var(--mag-rgb),.3)}
.dlgportrait span{font:900 38px var(--mono);color:var(--mag);text-shadow:0 0 12px var(--mag),0 0 26px var(--mag)}
.dialog[data-who=radio] .dlgportrait,.dialog[data-who=sys] .dlgportrait{border-color:var(--cyan);background:repeating-linear-gradient(0deg,rgba(var(--cyan-rgb),.12) 0 2px,transparent 2px 4px),rgba(var(--cyan-rgb),.05);box-shadow:0 0 14px rgba(var(--cyan-rgb),.4) inset,0 0 12px rgba(var(--cyan-rgb),.3)}
.dialog[data-who=radio] .dlgportrait span,.dialog[data-who=sys] .dlgportrait span{color:var(--cyan);text-shadow:0 0 12px var(--cyan),0 0 26px var(--cyan)}
.dialog[data-who=you] .dlgportrait{border-color:var(--gold);background:rgba(255,178,62,.06)}
.dialog[data-who=you] .dlgportrait span{color:var(--gold);text-shadow:0 0 12px var(--gold)}
.dlgbody{flex:1;min-width:0}
.dlgname{display:flex;gap:12px;align-items:baseline;font:900 12px var(--mono);letter-spacing:.22em;color:var(--cyan)}
.dlgname i{font-style:normal;font-weight:400;font-size:9px;color:var(--muted);letter-spacing:.2em}
.dlgtext{margin-top:8px;font:400 15px/1.5 var(--mono);color:#eaf2ff;min-height:68px;text-shadow:0 0 6px rgba(var(--cyan-rgb),.25)}
.dlgtext.action{color:#9fb0d8;font-style:italic}
.dlgchoices{display:flex;flex-direction:column;gap:6px;margin-top:6px}
.dlgchoice{pointer-events:auto;cursor:pointer;text-align:left;font:400 13.5px var(--mono);color:#dff7ff;background:rgba(var(--cyan-rgb),.06);border:1px solid rgba(var(--cyan-rgb),.35);padding:7px 11px;display:flex;gap:10px}
.dlgchoice:hover{background:rgba(var(--mag-rgb),.14);border-color:var(--mag)}
.dlgchoice kbd{flex:none}
.dlgfoot{margin-top:8px;font:400 9px var(--mono);letter-spacing:.2em;color:var(--muted);text-align:right}
.dlgfoot.hide{visibility:hidden}
.dlgchoice.sel{background:rgba(var(--mag-rgb),.14);border-color:var(--mag)}
body.mobile .dialog{left:calc(8px + var(--sl));right:calc(8px + var(--sr));bottom:calc(8px + var(--sb));transform:none;width:auto;padding:10px 12px;gap:10px;max-height:62vh;overflow-y:auto}
body.mobile .dlgportrait{width:44px;height:44px;flex:none}
body.mobile .dlgchoice{min-height:44px;align-items:center}
body.skyview .bottomright,body.skyview .mapbox,body.skyview .cornerhint,body.skyview .objective,body.skyview #touch{opacity:0;pointer-events:none}
`
};
