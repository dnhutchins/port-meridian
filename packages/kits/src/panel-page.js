// A console's frame, its markup and styles (v21.0; out of index.html and style.css in v23.3): the head, the line under it, the
// canvas a panel draws on, and the line below. panel-host.js fills it in.
export const PAGE = {
  before: 'actMenu',
  html: `
  <div class="console hidden" id="consoleOverlay" role="dialog">
    <div class="consolebox panel">
      <div class="consolehead"><b></b><button class="smallbtn" id="consoleClose" title="Esc">✕</button></div>
      <div class="consolesub" id="consoleSub"></div>
      <canvas id="consoleCanvas" width="448" height="448"></canvas>
      <div class="consolefeed" id="consoleFeed">SIGNAL OPEN</div>
    </div>
  </div>
`,
  css: `
.console{position:absolute;inset:0;z-index:30;display:grid;place-items:center;background:rgba(2,6,10,.62)}
.console.hidden{display:none}
.consolebox{pointer-events:auto;padding:14px 16px 12px;text-align:center;border:1px solid rgba(100,228,232,.35);box-shadow:0 0 40px rgba(100,228,232,.12)}
.consolehead{display:flex;justify-content:space-between;align-items:center;gap:20px;font-size:10px;letter-spacing:.22em;color:var(--cyan)}
.consolesub{font-size:10.5px;color:var(--muted);margin:6px 0 10px;max-width:448px}
#consoleCanvas{display:block;margin:0 auto;border-radius:8px;background:#06090d;cursor:pointer;max-width:min(448px,86vw);height:auto;touch-action:manipulation}
.consolefeed{max-width:448px;margin:9px auto 0;font-size:10px;letter-spacing:.22em;font-weight:900;color:#ff8b7e}
.consolefeed.live{color:#6be38f}
.consolebox{position:relative}
.consolehead{text-transform:uppercase}
.consolehead{color:var(--cyan);text-shadow:0 0 8px rgba(var(--cyan-rgb),.6)}
.consolebox{border-color:rgba(var(--mag-rgb),.5);box-shadow:0 0 50px rgba(var(--mag-rgb),.18),0 0 24px rgba(var(--cyan-rgb),.12)}
.console{background:radial-gradient(ellipse at center,rgba(20,4,30,.55),rgba(1,2,6,.82))}
#consoleCanvas{border-radius:2px;border:1px solid rgba(var(--cyan-rgb),.35);box-shadow:0 0 24px rgba(var(--cyan-rgb),.16)}
.consolefeed{color:var(--mag);text-shadow:0 0 10px rgba(var(--mag-rgb),.7)}
.consolefeed.live{color:#39ff9c;text-shadow:0 0 10px rgba(57,255,156,.7)}
body.mobile .consolebox{max-height:calc(100vh - 16px);overflow-y:auto;padding:8px 10px}
body.mobile #consoleCanvas{width:min(448px,calc(100vw - 40px),calc(100vh - 130px));height:auto}
`
};
