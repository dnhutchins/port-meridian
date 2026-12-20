// Touch (v21.35, docs/MOBILE-DESIGN.md): which on-screen buttons a phone shows, by what you are doing, and what the
// drawer's action buttons send. Pure, so tests can hold every touch action reachable. game.js builds the buttons.

// A button: its label, the key it presses (held while touched, as the keyboard's would be), and `use` for the one
// that takes its caption from what is near (ENTER SPORTS COUPE, GO INSIDE…).
const USE = { id: 'use', label: 'USE', code: 'KeyE', use: true };
export const TOUCH_SETS = {
  foot: [USE],
  inside: [USE],
  ride: [USE],
  car: [USE, { id: 'hb', label: 'HANDBRAKE', code: 'Space' }, { id: 'horn', label: 'HORN', code: 'KeyH' }],
  plane: [USE, { id: 'climb', label: 'CLIMB', code: 'Space' }, { id: 'dive', label: 'DIVE', code: 'KeyX' }, { id: 'abrake', label: 'AIR BRAKE', code: 'ShiftLeft' }],
  heli: [USE, { id: 'climb', label: 'CLIMB', code: 'Space' }, { id: 'dive', label: 'DESCEND', code: 'KeyX' }]
};

// what you are doing, from the client's state
export function touchContext({ vehicleType, air, heli, riding, inside }) {
  if (riding) return 'ride';
  if (vehicleType) return air ? (heli ? 'heli' : 'plane') : 'car';
  return inside ? 'inside' : 'foot';
}

// The drawer's actions: a key code goes through pressKey; 'map', 'chat' and 'e0'..'e5' (emotes) are the client's own.
export const DRAWER_ACTIONS = [
  { label: 'JOURNAL', code: 'KeyJ' }, { label: 'MAP', code: 'map' }, { label: 'CAMERA', code: 'KeyV' }, { label: 'PING', code: 'KeyQ' },
  { label: 'TOW', code: 'KeyC' }, { label: 'SKIP HOUR', code: 'KeyT' }, { label: 'CHAT', code: 'chat' }, { label: 'PAUSE', code: 'Escape' }
];

// the USE button's caption: the action the vehicle card offers ("E · ENTER SPORTS COUPE" gives "ENTER SPORTS COUPE")
export function useCaption(sub) {
  const m = /^E(?: OR [A-Z ]+)? · (.+)$/.exec(sub || '') || /\bE TO ([A-Z ]+)/.exec(sub || '');
  return m ? m[1].trim() : '';
}

// the stick: past its rim (the touch's distance over the stick's radius) you run
export const RUN_AT = .95;

// (v22.1) the browser's bars. A page may go fullscreen only from a tap, and only where the browser lets an element
// fill the screen (Android, iPad; an iPhone allows it for a video alone). Started from the home screen (the manifest's
// "fullscreen", or Apple's web-app tags) there are no bars to hide. So: on the PLAY tap and from the drawer where it
// works; on an iPhone in the browser, a tip to add the game to the home screen instead.
export function fullscreenPlan({ canFs, standalone, ios }) {
  const go = !!canFs && !standalone;
  return { onStart: go, button: go, tip: !!ios && !canFs && !standalone };
}
// what the device says about itself, for fullscreenPlan (from the page's window)
export function deviceFacts(win) {
  const d = win.document, el = d.documentElement, nav = win.navigator || {};
  const canFs = !!(el.requestFullscreen || el.webkitRequestFullscreen) && d.fullscreenEnabled !== false && d.webkitFullscreenEnabled !== false;
  const mm = q => !!(win.matchMedia && win.matchMedia(q).matches);
  const standalone = mm('(display-mode: fullscreen)') || mm('(display-mode: standalone)') || nav.standalone === true;
  // an iPhone or iPod (an iPad asking for desktop pages calls itself a Mac, but it has fullscreen anyway)
  const ios = /iPhone|iPod/.test(nav.userAgent || '');
  return { canFs, standalone, ios };
}
export const FULLSCREEN_ACTION = { label: 'FULLSCREEN', code: 'fullscreen' };
