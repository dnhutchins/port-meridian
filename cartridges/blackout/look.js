// The Blackout's look: neon noir (v21.1; out of the engine in v24.0). A violet night, coloured light in the windows, lamps and
// signs, and the HUD as a terminal. What isn't here is the engine's own (apps/client/src/look.js).
const CSS = `
:root{--panel:rgba(5,7,16,.8);--line:rgba(25,243,255,.26);--muted:#7f8db8;--white:#e9f3ff;--cyan:#19f3ff;--cyan-rgb:25,243,255;--gold:#ffb23e;--mag:#ff2bd6;--mag-rgb:255,43,214;--vio:#8a5cff;--mono:"Share Tech Mono","Cascadia Mono","SF Mono",ui-monospace,Menlo,Consolas,monospace}
html,body{background:#05060d;font-family:var(--mono)}
.panel{border-radius:2px;border:1px solid var(--line);background:linear-gradient(180deg,rgba(10,14,30,.84),rgba(4,6,14,.84));box-shadow:0 0 0 1px rgba(0,0,0,.5),0 0 18px rgba(25,243,255,.10),inset 0 0 22px rgba(25,243,255,.05);backdrop-filter:blur(8px) saturate(1.3)}
.panel:before,.panel:after{content:"";position:absolute;width:11px;height:11px;pointer-events:none;border:0 solid var(--mag);filter:drop-shadow(0 0 4px var(--mag))}
.panel:before{left:-2px;top:-2px;border-left-width:2px;border-top-width:2px}
.panel:after{right:-2px;bottom:-2px;border-right-width:2px;border-bottom-width:2px}

.brandline,.maphead,.eyebrow,.actmenu-head,.intro-kicker,.vehsub,.subtitle,.mapfoot,.cashrow,.district,.cornerhint,.footnote{text-transform:uppercase}
.brandline{font-weight:700;letter-spacing:.22em;color:#f3fbff;text-shadow:0 0 8px rgba(25,243,255,.8),0 0 22px rgba(25,243,255,.35)}
.brandmark{border-radius:2px;background:linear-gradient(135deg,var(--cyan),var(--mag));color:#05060d;box-shadow:0 0 14px rgba(255,43,214,.55),0 0 24px rgba(25,243,255,.35);clip-path:polygon(50% 0,100% 50%,50% 100%,0 50%)}
.subtitle{color:var(--mag);opacity:.85}
.district strong,.speed{color:var(--cyan);text-shadow:0 0 10px rgba(25,243,255,.55)}
.cashrow strong{color:var(--gold);text-shadow:0 0 10px rgba(255,178,62,.5)}
.speed{font-weight:700;letter-spacing:-.02em}
.maphead,.eyebrow{color:#7fd8e6}
.maphead>span:first-child:before,.eyebrow:before{content:"// ";color:var(--mag)}
.meter{border-radius:0;background:rgba(25,243,255,.1);height:5px;clip-path:polygon(0 0,100% 0,calc(100% - 4px) 100%,0 100%)}
.meterfill{border-radius:0;background:linear-gradient(90deg,var(--cyan),var(--vio) 55%,var(--mag));box-shadow:0 0 12px rgba(255,43,214,.6)}
#minimap{border-radius:1px;border:1px solid rgba(25,243,255,.35);background:#050912;filter:grayscale(.7) sepia(.4) hue-rotate(150deg) saturate(2.6) contrast(1.2) brightness(.62);box-shadow:inset 0 0 14px rgba(0,0,0,.6)}
.radioicon{border-radius:2px;background:rgba(255,43,214,.14);color:var(--mag);text-shadow:0 0 8px var(--mag)}
.radiobutton,.smallbtn{border-radius:2px;border:1px solid rgba(25,243,255,.35);background:rgba(25,243,255,.06);color:#dffbff;font-family:var(--mono);letter-spacing:.14em;text-transform:uppercase;transition:background .12s,box-shadow .12s}
.radiobutton:hover,.smallbtn:hover{background:rgba(25,243,255,.18);box-shadow:0 0 14px rgba(25,243,255,.35)}
.radio-volume input{accent-color:var(--mag)}
kbd{font-family:var(--mono);border-radius:2px;border-color:rgba(25,243,255,.45);background:rgba(25,243,255,.07);color:#c9faff}
.objective{border-left:2px solid var(--mag);letter-spacing:.14em;color:#cfe8f5;text-transform:uppercase}
.objective b{color:var(--cyan);text-shadow:0 0 8px rgba(25,243,255,.6)}
.objective .warn{color:var(--mag)}
.toast{border-radius:2px;border:1px solid rgba(255,43,214,.5);background:rgba(8,6,18,.92);color:#fbe9ff;box-shadow:0 0 22px rgba(255,43,214,.25);letter-spacing:.06em}
.cornerhint{color:rgba(160,225,240,.55)}

/* overlays: the title and the pause card */
.overlay{background:radial-gradient(ellipse at 30% 20%,rgba(138,92,255,.20),transparent 55%),radial-gradient(ellipse at 80% 90%,rgba(255,43,214,.16),transparent 50%),linear-gradient(135deg,rgba(3,4,10,.9),rgba(6,8,20,.78))}
.intro,.pausecard{border-radius:3px;border:1px solid rgba(25,243,255,.4);background:linear-gradient(160deg,rgba(10,14,34,.96),rgba(4,5,13,.97));box-shadow:0 0 0 1px #000,0 0 40px rgba(25,243,255,.14),0 0 90px rgba(255,43,214,.10),inset 0 0 40px rgba(25,243,255,.04)}
.intro:after{background:radial-gradient(circle,rgba(255,43,214,.28),transparent 68%)}
.intro-kicker{color:var(--mag);letter-spacing:.3em;text-shadow:0 0 10px rgba(255,43,214,.6)}
.version{color:var(--cyan)}
h1,.pausecard h2{font-family:var(--mono);font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#f3fcff;text-shadow:0 0 6px rgba(25,243,255,.9),0 0 24px rgba(25,243,255,.55),0 0 60px rgba(138,92,255,.5)}
h1.glitch{position:relative;text-shadow:-2px 0 rgba(255,43,214,.85),2px 0 rgba(25,243,255,.85),0 0 22px rgba(138,92,255,.6);animation:neonflick 7s steps(1) infinite}
@keyframes neonflick{0%,18%,22%,52%,54%,100%{opacity:1;transform:none}19%{opacity:.55;transform:translateX(2px) skewX(-4deg)}20%{opacity:1;transform:translateX(-3px)}21%{opacity:.7}53%{opacity:.4}}
.intro p{color:#a9b7d6}
.feature{border-radius:2px;border:1px solid rgba(25,243,255,.16);background:rgba(25,243,255,.035);color:#b6c6e2}
.feature b{color:var(--cyan);letter-spacing:.08em}
.seedrow label,.seedshare{color:#7fd8e6}
.seedrow input,.sharelink{border-radius:2px;font-family:var(--mono);border-color:rgba(25,243,255,.3);background:rgba(25,243,255,.05)}
.seedrow input:focus,.sharelink:focus{outline:1px solid var(--mag);box-shadow:0 0 14px rgba(255,43,214,.35)}
.netpanel{border-radius:2px;border:1px solid rgba(255,43,214,.3);background:rgba(255,43,214,.04)}
.start{border-radius:2px;font-family:var(--mono);letter-spacing:.2em;background:linear-gradient(90deg,var(--cyan),#5ad2ff);color:#021014;box-shadow:0 0 22px rgba(25,243,255,.45);clip-path:polygon(0 0,calc(100% - 10px) 0,100% 10px,100% 100%,10px 100%,0 calc(100% - 10px))}
.start:hover{filter:brightness(1.15)}
.footnote{color:#5f6f98}
/* menus, console, maps */
.menuitem{border-radius:2px;border-color:rgba(25,243,255,.16);background:rgba(25,243,255,.035);font-family:var(--mono)}
.menuitem:hover,.menuitem.sel{background:rgba(255,43,214,.10);border-color:rgba(255,43,214,.55)}
.menuitem small{color:#7f93c0}
.actmenu-head,.bmtitle{color:var(--cyan);text-shadow:0 0 8px rgba(25,243,255,.6)}

.bmcats button,.bmsel button,.bmzoom button{border-radius:2px;font-family:var(--mono)}
.gpstag,#gpsDist{color:var(--mag)}
.bigtext{font-family:var(--mono);text-transform:uppercase;letter-spacing:.06em;text-shadow:0 0 12px currentColor,0 0 40px currentColor}
.tbtn,.stick{border-radius:3px;border-color:rgba(25,243,255,.4);font-family:var(--mono)}
/* the screen itself: faint scanlines and a vignette over everything */
.ui:after{content:"";position:absolute;inset:0;pointer-events:none;z-index:99;background:repeating-linear-gradient(0deg,rgba(0,0,0,.13) 0,rgba(0,0,0,.13) 1px,transparent 1px,transparent 3px),radial-gradient(ellipse at center,transparent 58%,rgba(8,0,20,.5) 100%);mix-blend-mode:multiply}
@media (prefers-reduced-motion:reduce){h1.glitch{animation:none!important}}
`;
export const LOOK = {
  sky: {
    night: [10, 6, 34], hazeNight: [66, 20, 84], dusk: [255, 84, 150], duskK: .6,
    duskLight: [.1, 0, -.02], nightLight: [-.06, -.03, .1], groundNight: [22, 22, 36]
  },
  // the cool half: cyan, violet, mint, magenta
  windows: { tones: [[1, .84, .59], [1, .72, .42], [1, .81, .56], [1, .89, .70], [1, .95, .84], [.45, .96, 1], [.62, .58, 1], [.50, 1, .80], [1, .38, .82]], mixed: .6 },
  // sodium, cyan, pink
  lamps: [{ head: '#ff9a3c', light: [1, .6, .24] }, { head: '#8cf0ff', light: [.55, .94, 1] }, { head: '#ff73c8', light: [1, .45, .78] }],
  signs: { paint: ['#e0355f', '#19c9e8', '#ffb23e', '#39d98a', '#9b6bff', '#ff6a3a', '#19e0b4', '#ff2bd6'], cast: [8, 5, 1, 7, 6, 1, 7, 8], lit: [250, 110] },
  glow: [176, 64, 210],
  page: { title: 'PORT MERIDIAN — Neon Noir', themeColor: '#05070f', css: CSS }
};
