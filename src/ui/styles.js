// Every rule of the interface. Injected from here because the shipped game is one file.
// All lengths hang off --u (8px on a 1280x720 view, growing gently with the window), so the composition holds from a
// phone to an ultrawide; container queries, not media queries, because the game may live in a pane.
import { SANS, MONO } from '../core/fonts.js';
import { COLOR } from './theme.js';
import { paperURL } from './paper.js';

const css = () => /* css */`
.ti, .ti *, .ti *::before, .ti *::after { box-sizing: border-box; margin: 0; padding: 0 }
.ti {
  --yellow: ${COLOR.yellow}; --black: ${COLOR.black}; --white: ${COLOR.white}; --paper: ${COLOR.paper}; --ink: ${COLOR.ink}; --stock: ${paperURL()};
  --dim: rgba(241, 239, 233, .68); --hair: rgba(241, 239, 233, .24); --mono: ${MONO};
  --lift: 0 0 .16em rgba(9, 10, 11, .75), 0 0 .5em rgba(9, 10, 11, .7), 0 1px 1px rgba(9, 10, 11, .6);      /* white words over white floors */
  position: absolute; inset: 0; overflow: hidden; container: ti / size; color: var(--white); font: 500 16px/1.4 ${SANS};
  -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; -webkit-text-size-adjust: 100%; -webkit-tap-highlight-color: transparent;
  pointer-events: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; touch-action: none; overscroll-behavior: none;
}
:where(.ti) button, :where(.ti) input { font: inherit; color: inherit; letter-spacing: inherit; background: none; border: 0; border-radius: 0; appearance: none; -webkit-appearance: none; cursor: pointer }
.ti svg { display: block; overflow: visible } .ti [hidden] { display: none !important }
.ti-in {
  --u: clamp(7.5px, 3px + min(.391cqw, .694cqh), 14px);
  --f1: max(13px, 1.65 * var(--u)); --f2: max(15px, 1.95 * var(--u)); --f3: max(17px, 2.4 * var(--u)); --f4: max(24px, 3.5 * var(--u));
  --sl: env(safe-area-inset-left, 0px); --sr: env(safe-area-inset-right, 0px); --st: env(safe-area-inset-top, 0px); --sb: env(safe-area-inset-bottom, 0px);
  --ml: max(8 * var(--u), var(--sl) + 20px); --mr: max(8 * var(--u), var(--sr) + 20px);
  position: absolute; inset: 0; overflow: hidden;
}
.ti-time { font-family: var(--mono); font-variant-numeric: tabular-nums; white-space: nowrap } .ti-colon { margin: 0 -.393em 0 -.049em }
.ti-icon { width: 1.5em; height: 1.5em; flex: none }
.ti-quiet { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap }
/* the ring appears with the first key press, not because a script put the focus somewhere sensible */
.ti :focus { outline: none } .ti.kbd :focus-visible { outline: 2px solid var(--white); outline-offset: 3px }

/* --- screens ------------------------------------------------------------------------------------------------ */
.ti-screen { position: absolute; inset: 0; visibility: hidden; opacity: 0; transition: opacity .35s ease, visibility 0s .35s }
.ti-screen.on { visibility: visible; opacity: 1; pointer-events: auto; transition: opacity .35s ease }
.ti-fade { position: absolute; inset: 0; opacity: 0; background: #000 }

/* --- the words in the field ------------------------------------------------------------------------------------
   The sign of the title, in the same place, as wide, its capitals half as high as the plate, lowered out of an empty sky on the same two rods: here there is no ceiling they
   could hang from. Yellow for the part, black for what there is to know about it, one line, one size. It carries its own ground, so it can be read over cloud,
   leaves and grass; the tree and the sun stay free below it. --sign (height), --wide and --ty are the whole layout: the other ending reads them and keeps clear. */
.ti-in { --sign: clamp(62px, min(10.7cqw, 18.6cqh), 284px); --wide: min(100cqw - var(--ml) - var(--mr), 9.99 * var(--sign)); --left: calc((100cqw - var(--ml) - var(--mr) - var(--wide)) / 2 + var(--ml)); --ty: calc(var(--st) + 7 * var(--u)); --rod: 7% }
.ti-two { position: absolute; inset: 0; overflow: hidden; visibility: hidden; transition: opacity .35s, visibility 0s .9s } .ti-two.on { visibility: visible; transition: opacity .35s }
.ti-two > i { position: absolute; inset: 0; opacity: 0; transition: opacity 1.6s ease; background: radial-gradient(ellipse 78% 62% at 12% 100%, rgba(12, 15, 12, .66), rgba(12, 15, 12, .50) 40%, rgba(12, 15, 12, .20) 72%, rgba(12, 15, 12, 0)) } .ti[data-state=ending] .ti-two > i { opacity: 1 }
.ti-hang { position: absolute; left: var(--left); top: var(--ty); width: var(--wide); height: var(--sign); display: flex; --f: calc((var(--wide) - 1.2 * var(--sign)) / 10.62); font-size: var(--f); font-weight: 700; line-height: .727; letter-spacing: -.018em; white-space: nowrap; will-change: transform; transform: translateY(calc(-1 * var(--ty) - 1.06 * var(--sign))); transition: transform .9s cubic-bezier(.5, 0, .8, .4) }
.ti-two.on .ti-hang { transform: none; transition: transform 7.5s cubic-bezier(.33, .02, .10, 1) }
.ti-hang::before, .ti-hang::after { content: ''; position: absolute; bottom: 100%; height: 60cqh; width: max(3px, .028 * var(--sign)); background: linear-gradient(90deg, #34383b, #6f7578 34%, #565b5e 62%, #2e3234) } .ti-hang::before { left: var(--rod) } .ti-hang::after { right: var(--rod) }
.ti-hang p { position: relative; display: grid; align-items: center; padding: 0 calc(.30 * var(--sign)) } .ti-two-a { flex: 1; background: linear-gradient(rgba(255, 244, 200, .20), rgba(255, 230, 150, 0) 34%, rgba(150, 74, 0, 0) 62%, rgba(150, 74, 0, .13)) var(--yellow); color: #121212 } .ti-two-b { background: linear-gradient(#1b1c1d, #121313 40%, #0f0f10); color: var(--white) }
.ti-hang u { position: absolute; left: 0; right: 0; bottom: 0; height: max(1.5px, .015 * var(--sign)); background: linear-gradient(90deg, rgba(255, 220, 170, .06), rgba(255, 220, 170, .26) 40%, rgba(255, 232, 196, .92) 74%, rgba(255, 220, 170, .30)) }      /* the sun stands low behind it and catches the lower edge */ .ti-two-b span { opacity: 0; transition: opacity .6s } .ti-two.on .ti-two-b span { opacity: 1; transition: opacity 2.4s ease-in-out 5.2s }
@container ti (max-aspect-ratio: 1/1) or (max-height: 480px) { .ti-hang { --f: calc(.60 * var(--sign)) } .ti-hang p { padding: 0 calc(.185 * var(--sign)) } .ti-two-b { flex: none; width: 42%; white-space: normal; font-size: calc(.335 * var(--sign)); line-height: 1.02; letter-spacing: -.012em } }
.ti-two.instant *, .ti-two.instant { transition: none !important } .ti.calm .ti-hang { transform: none; opacity: 0; transition: opacity 1s } .ti.calm .ti-two.on .ti-hang { opacity: 1 } .ti.calm .ti-two.on .ti-two-b span { transition: opacity 1s 1s }
.ti[data-state=pause] .ti-two, .ti:is(.reading, .mapping, .using) .ti-two { opacity: 0 } .two .ti-ret { transition: opacity 2s } .two .ti-ret:not(.open), .two .ti-guide { opacity: 0 }

/* --- eyelids ----------------------------------------------------------------------------------------------------- */
.ti-lids { position: absolute; inset: 0; overflow: hidden } .ti-lids i { position: absolute; display: block }
.ti-lids .haze { inset: 0; background: radial-gradient(ellipse 90% 80% at 58% 42%, #fff3df, rgba(255, 232, 205, .82) 45%, rgba(238, 205, 178, .55)) } .ti-lids .dark { inset: 0; background: #040202; display: none }
.ti-lids .lid { left: -4%; right: -4%; height: 135cqh; will-change: transform } .ti-lids .upper { bottom: 100%; background: linear-gradient(0deg, #130705, #080403 22cqh, #040202 50cqh) } .ti-lids .lower { top: 0; background: linear-gradient(#130705, #080403 22cqh, #040202 50cqh) }
.ti-lids .lid > i { left: 0; right: 0; height: 46cqh; will-change: transform; --lid: #0000 84%, rgba(92, 28, 12, .07) 86.5%, rgba(78, 23, 10, .26) 89.5%, rgba(56, 16, 8, .56) 93%, rgba(36, 11, 6, .84) 96.5%, rgba(23, 8, 5, .97) 99%, #130705 100% }
.ti-lids .upper > i { top: calc(100% - 1px); transform-origin: 50% 0; background: radial-gradient(ellipse 68% 100% at 50% 100%, var(--lid)) } .ti-lids .lower > i { bottom: calc(100% - 1px); transform-origin: 50% 100%; background: radial-gradient(ellipse 72% 100% at 50% 0%, var(--lid)) }
.ti-lids.plain .dark { display: block } .ti-lids.plain :is(.lid, .haze) { display: none }

/* --- title: an overhead sign, and a ticket under it ---------------------------------------------------------- */
.ti-title { background: rgba(9, 10, 11, .30); display: grid; grid-template: auto 1fr auto / minmax(0, 1fr); padding: 0 var(--mr) max(3 * var(--u), var(--sb) + 12px) var(--ml); overflow: hidden auto; scrollbar-width: none }
.ti-sign { --h: clamp(72px, min(12.4cqw, 21.6cqh), 330px); position: relative; margin-top: calc(var(--st) + 7 * var(--u)); height: var(--h); display: flex; justify-self: center; width: 100%; max-width: calc(8.6 * var(--h)); color: #121212 }
.ti-sign::before, .ti-sign::after { content: ''; position: absolute; bottom: 100%; height: 60cqh; width: max(3px, .028 * var(--h)); background: #55595b }
.ti-sign::before { left: 7% } .ti-sign::after { right: 7% }
.ti-plate { flex: 1; min-width: 0; display: flex; align-items: center; padding-left: calc(.30 * var(--h)); background: var(--yellow) }
.ti-logo { height: calc(.50 * var(--h)); fill: currentColor; aspect-ratio: 13574.5 / 1490 }
.ti-clock { flex: none; width: var(--h); background: #121212; color: var(--white); display: grid; place-items: center } .ti-clock svg { width: 72%; height: 72% }
.ti-second { transform-origin: 50px 50px; transform: rotate(342deg); animation: ti-second 2s infinite }
@keyframes ti-second { 0%, 44% { transform: rotate(342deg) } 46% { transform: rotate(349.5deg) } 48%, 94% { transform: rotate(348deg) } 96% { transform: rotate(341deg) } 98%, 100% { transform: rotate(342deg) } }

.untyped .ti-foot { opacity: 0 } .ti-foot { transition: opacity .3s; grid-row: 3; display: grid; grid-template-columns: minmax(0, 60fr) minmax(0, 34fr); column-gap: calc(18 * var(--u)); align-items: end; justify-self: center; width: 100%; max-width: calc(8.6 * clamp(72px, min(12.4cqw, 21.6cqh), 330px)); padding-top: calc(3 * var(--u)) }
.ti-premise { font-size: var(--f3); line-height: 1.38; max-width: 31em; text-wrap: balance; text-shadow: 0 0 .5em rgba(9, 10, 11, .55); margin-bottom: calc(2.5 * var(--u)) }
.ti-notes { grid-column: 1 / -1; display: flex; align-items: center; gap: calc(1 * var(--u)) calc(3 * var(--u)); margin-top: calc(2.5 * var(--u)); padding-top: calc(1.5 * var(--u)); border-top: 1px solid var(--hair); font-size: var(--f1); color: var(--white) }
.ti-notes p { display: flex; align-items: center; gap: .6em; white-space: nowrap } .ti-notes .ti-gap { flex: 1 }
.ti-btn { min-height: max(44px, 5.5 * var(--u)); display: inline-flex; align-items: center; gap: .65em; font-size: var(--f1); padding: 0 1.1em; border: 1px solid var(--hair); background: rgba(14, 15, 16, .55); white-space: nowrap; pointer-events: auto; transition: background-color .12s, color .12s }
.ti-btn:hover, .kbd .ti-btn:focus-visible { background: var(--white); color: var(--black) }
.ti-box { width: 1.05em; height: 1.05em; border: 1.5px solid currentColor; display: grid; place-items: center } .ti-box::after { content: ''; width: .5em; height: .5em; background: currentColor; transform: scale(0) } [aria-pressed=true] > .ti-box::after { transform: none }

/* the ticket is the button. while the terminal loads, its bar code prints; when the last bar is down it can be used */
.ti-ticket { position: relative; display: flex; width: min(100%, 60 * var(--u)); height: calc(14 * var(--u)); color: var(--ink); text-align: left; pointer-events: auto; filter: drop-shadow(0 calc(.4 * var(--u)) calc(1.2 * var(--u)) rgba(0, 0, 0, .38)); transition: transform .16s cubic-bezier(.2, .7, .2, 1) }
.ti-ticket[aria-disabled=true] { cursor: default }
.ti-ticket:not([aria-disabled=true]):hover { transform: translateY(calc(-.4 * var(--u))) } .ti-ticket:not([aria-disabled=true]):active { transform: translateY(0) }
.ti.kbd .ti-ticket:focus-visible { outline-offset: 5px }
.ti-tmain, .ti-tstub { --hole: calc(.36 * var(--u)); background: var(--paper) var(--stock); display: flex; min-width: 0 }
.ti-tmain { flex: 1; flex-direction: column; justify-content: space-between; padding: calc(1.75 * var(--u)) calc(2.75 * var(--u)) calc(1.75 * var(--u)); border-radius: calc(.75 * var(--u)) 0 0 calc(.75 * var(--u)); -webkit-mask: radial-gradient(circle at 100% 50%, #0000 calc(var(--hole) - .4px), #000 calc(var(--hole) + .4px)) 0 0 / 100% calc(1.4 * var(--u)); mask: radial-gradient(circle at 100% 50%, #0000 calc(var(--hole) - .4px), #000 calc(var(--hole) + .4px)) 0 0 / 100% calc(1.4 * var(--u)) }
.ti-tstub { width: 24%; flex: none; align-items: center; justify-content: center; border-radius: 0 calc(.75 * var(--u)) calc(.75 * var(--u)) 0; font-family: var(--mono); font-weight: 700; font-size: calc(3.1 * var(--u)); -webkit-mask: radial-gradient(circle at 0 50%, #0000 calc(var(--hole) - .4px), #000 calc(var(--hole) + .4px)) 0 0 / 100% calc(1.4 * var(--u)); mask: radial-gradient(circle at 0 50%, #0000 calc(var(--hole) - .4px), #000 calc(var(--hole) + .4px)) 0 0 / 100% calc(1.4 * var(--u)) }
.ti-tstub .ti-icon { width: calc(5.5 * var(--u)); height: calc(5.5 * var(--u)); transition: transform .2s cubic-bezier(.2, .7, .2, 1) } .ti-ticket:not([aria-disabled=true]):is(:hover, .kbd :focus-visible) .ti-icon { transform: translateX(calc(.6 * var(--u))) }
.ti-thead { font-weight: 700; font-size: calc(3.4 * var(--u)); line-height: 1.1; letter-spacing: -.012em; white-space: nowrap } .ti-tline { font-size: var(--f1); line-height: 1.3; color: rgba(28, 27, 25, .74); white-space: nowrap; overflow: hidden; text-overflow: ellipsis }
.ti-ticket.failed { height: auto; min-height: calc(14 * var(--u)) } .ti-ticket.failed .ti-tmain { justify-content: flex-start; gap: calc(.9 * var(--u)) } .ti-ticket.failed :is(.ti-thead, .ti-tline) { white-space: normal; text-wrap: balance } .ti-ticket.failed .ti-tstub { width: 18% }
.ti-bars { width: 100%; height: calc(2.6 * var(--u)); fill: var(--ink) } .ti-bars .ghost { opacity: .13 }
.ti-ticket.torn { pointer-events: none } .ti-ticket.torn .ti-tstub { transform-origin: 0 100%; transition: transform .62s cubic-bezier(.35, .05, .6, 1), opacity .25s .36s; transform: translate(calc(5 * var(--u)), calc(9 * var(--u))) rotate(14deg); opacity: 0 }
.ti-ticket.torn .ti-tmain { transition: transform .3s cubic-bezier(.2, .8, .3, 1); transform: translateX(calc(-1 * var(--u))) rotate(-.5deg) }

.ti-keys { list-style: none; font-size: var(--f1); text-shadow: 0 0 .5em rgba(9, 10, 11, .6) } .ti-keys li { display: flex; align-items: center; justify-content: space-between; min-height: calc(3.7 * var(--u)); border-top: 1px solid var(--hair) } .ti-keys li:first-child { border-top: 0 }
.ti-caps { display: flex; gap: .3em }
.ti-cap { min-width: 1.75em; height: 1.75em; padding: 0 .45em; display: inline-grid; place-items: center; font: 700 .86em/1 var(--mono); color: var(--black); background: var(--white); border-radius: .22em; text-shadow: none }
.ti-cap.round { border-radius: 1em; padding: 0 } .ti-keys .ti-cap { background: none; color: var(--white); box-shadow: inset 0 0 0 1px rgba(241, 239, 233, .62) } .ti-cap svg { width: 1.15em; height: 1.15em }

/* --- pause: a directory board. one row is yellow, and it is the one you are on --------------------------------- */
.ti-pause { background: rgba(9, 10, 11, .74); display: flex; align-items: center; padding: calc(var(--st) + 3 * var(--u)) var(--mr) calc(var(--sb) + 3 * var(--u)) var(--ml) }
.ti-menu { width: min(100%, 54 * var(--u)) } .ti-pause .ti-keys { align-self: end; margin: 0 0 calc(2 * var(--u)) auto; width: min(34cqw, 37 * var(--u)) }
.ti-h { font-size: calc(6.5 * var(--u)); line-height: 1.05; letter-spacing: -.022em; font-weight: 700 }
.ti-sub { font-size: var(--f3); color: var(--dim); margin: calc(1 * var(--u)) 0 calc(4 * var(--u)) }
.ti-row { position: relative; width: 100%; min-height: max(48px, 7 * var(--u)); display: flex; align-items: center; justify-content: space-between; gap: 1em; padding: 0 calc(2 * var(--u)); text-align: left; font-size: var(--f3); font-weight: 700; border-top: 1px solid var(--hair); pointer-events: auto }
.ti-rows > :last-child { border-bottom: 1px solid var(--hair) }
.ti-row .ti-icon { opacity: 0; width: 1.3em; height: 1.3em } .ti-row:focus { background: var(--yellow); color: var(--black); outline: none } .ti.kbd .ti-row:focus-visible, .ti.kbd .ti-ask button:focus-visible { outline: none } .ti-row:focus .ti-icon { opacity: 1 }
.ti-ask { cursor: default } .ti-ask span { font-weight: 500; font-size: var(--f2) } .ti-ask div { display: flex; gap: calc(1 * var(--u)) }
.ti-ask button { min-width: max(56px, 7 * var(--u)); min-height: 44px; padding: 0 1em; border: 1px solid var(--hair); font-size: var(--f2); font-weight: 700; pointer-events: auto } .ti-ask button:focus { background: var(--yellow); border-color: var(--yellow); color: var(--black); outline: none }

/* --- settings ------------------------------------------------------------------------------------------------ */
.ti-sheet { position: absolute; top: 0; right: 0; bottom: 0; width: min(100%, 80 * var(--u) + var(--sr)); background: var(--black); display: flex; flex-direction: column; visibility: hidden; transform: translateX(calc(4 * var(--u))); opacity: 0; transition: transform .28s cubic-bezier(.2, .8, .3, 1), opacity .2s, visibility 0s .28s; pointer-events: auto }
.ti-sheet.on { visibility: visible; transform: none; opacity: 1; transition: transform .28s cubic-bezier(.2, .8, .3, 1), opacity .16s }
.ti-shead { display: flex; align-items: center; justify-content: space-between; padding: calc(var(--st) + 2.5 * var(--u)) calc(var(--sr) + 4 * var(--u)) calc(1 * var(--u)) max(20px, 5 * var(--u)) } .ti-shead h2 { font-size: var(--f4); letter-spacing: -.015em; line-height: 1.2 }
.ti-x { width: max(44px, 5.5 * var(--u)); height: max(44px, 5.5 * var(--u)); display: grid; place-items: center; pointer-events: auto } .ti-x:hover { background: var(--white); color: var(--black) }
.ti-sbody { flex: 1; overflow: hidden auto; padding: 0 calc(var(--sr) + 5 * var(--u)) calc(var(--sb) + 2.5 * var(--u)) max(20px, 5 * var(--u)); touch-action: pan-y; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: var(--hair) transparent }
.ti-sbody h3 { font-size: var(--f1); font-weight: 500; color: var(--dim); padding: calc(1.6 * var(--u)) 0 calc(.5 * var(--u)); display: flex; justify-content: space-between } .ti-sbody h3 output { font-variant-numeric: tabular-nums }
.ti-set { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, calc(29 * var(--u))) 4.6em; align-items: center; column-gap: calc(2.5 * var(--u)); min-height: max(44px, 5.4 * var(--u)); border-top: 1px solid var(--hair); font-size: var(--f2) }
.ti-set output { font: 400 .92em var(--mono); text-align: right } .ti-set.wide { grid-template-columns: minmax(0, 1fr) auto }
.ti-set::before { content: ''; position: absolute; left: calc(-1.6 * var(--u)); top: 50%; width: .5em; height: .5em; margin-top: -.25em; background: var(--yellow); transform: rotate(45deg) scale(0); transition: transform .12s } .ti-set:focus-within::before { transform: rotate(45deg) scale(1) } [data-state=title] .ti-set::before { background: var(--white) }
.ti-set input[type=range] { width: 100%; height: 44px; --p: 50%; background: linear-gradient(var(--white), var(--white)) 0 50% / var(--p) 2px no-repeat, linear-gradient(var(--hair), var(--hair)) 0 50% / 100% 2px no-repeat; pointer-events: auto; touch-action: pan-y }
.ti-set input[type=range]::-webkit-slider-thumb { -webkit-appearance: none; width: 9px; height: 24px; background: var(--white); border: 0; border-radius: 1px; box-shadow: 0 0 0 4px var(--black) }
.ti-set input[type=range]::-moz-range-thumb { width: 9px; height: 24px; background: var(--white); border: 0; border-radius: 1px; box-shadow: 0 0 0 4px var(--black) } .ti.kbd .ti-set input[type=range]:focus-visible { outline: none }
.ti-switch { display: flex; align-items: center; gap: .8em; min-height: 44px; justify-content: flex-end; pointer-events: auto; font: 400 .92em var(--mono) } .ti-switch i { width: 46px; height: 24px; border: 1.5px solid var(--dim); border-radius: 2px; padding: 3px; transition: background-color .12s, border-color .12s } .ti.kbd .ti-switch:focus-visible { outline: none } .ti.kbd .ti-switch:focus-visible i { outline: 2px solid var(--white); outline-offset: 2px } .ti-switch i::after { content: ''; display: block; width: 15px; height: 15px; background: var(--dim); transition: transform .14s cubic-bezier(.2, .8, .3, 1), background-color .12s }
.ti-switch[aria-checked=true] i { background: var(--white); border-color: var(--white) } .ti-switch[aria-checked=true] i::after { transform: translateX(22px); background: var(--black) }
.ti-choice { display: flex } .ti-choice label { position: relative; min-height: 44px; display: grid; place-items: center; padding: 0 .95em; cursor: pointer; pointer-events: auto; color: var(--dim) } .ti-choice input { position: absolute; inset: 0; opacity: 0 }
.ti-choice span { padding: .28em .55em; border-radius: 2px } .ti-choice label { padding: 0 .12em } .ti-choice input:checked + span { background: var(--white); color: var(--black) } .kbd .ti-choice input:focus-visible + span { outline: 2px solid var(--white); outline-offset: 2px } .ti-choice label:hover span { color: var(--white) } .ti-choice label:hover input:checked + span { color: var(--black) }

/* --- the head-up display: almost nothing ------------------------------------------------------------------------ */
.ti-hud { position: absolute; inset: 0; opacity: 0; transition: opacity .5s } [data-state=hud] .ti-hud { opacity: 1 }
.ti-ret { position: absolute; left: 50%; top: 50%; width: 0; height: 0 } .ti-ret i { position: absolute; border-radius: 50% }
.ti-ret .dot { width: 3px; height: 3px; left: -1.5px; top: -1.5px; background: var(--white); box-shadow: 0 0 0 1px rgba(9, 10, 11, .35); transition: transform .16s, opacity .16s }
.ti-ret .ring { width: 15px; height: 15px; left: -7.5px; top: -7.5px; border: 1.5px solid var(--white); box-shadow: 0 0 0 1px rgba(9, 10, 11, .30), inset 0 0 0 1px rgba(9, 10, 11, .30); transform: scale(.2); opacity: 0; transition: transform .18s cubic-bezier(.2, .9, .3, 1), opacity .1s }
.ti-ret.open .dot { transform: scale(.66) } .ti-ret.open .ring { transform: none; opacity: 1 }
.ti-prompt { position: absolute; left: 50%; top: calc(50% + 4.2 * var(--u)); transform: translateX(-50%); display: flex; align-items: center; gap: .6em; font-size: var(--f2); white-space: nowrap; max-width: 92cqw; text-shadow: var(--lift); opacity: 0; transition: opacity .14s } .ti-prompt.on { opacity: 1 } .ti-prompt.strip { background: rgba(12, 13, 14, .84); padding: .42em .8em; text-shadow: none } .ti-prompt .ti-caps:empty { display: none } .ti-prompt .ti-cap { box-shadow: 0 0 0 1px rgba(9, 10, 11, .35) }
.ti-gems { position: absolute; left: max(var(--ml) - 3 * var(--u), var(--sl) + 18px); bottom: calc(var(--sb) + 4.5 * var(--u)); display: flex; align-items: center; gap: calc(.55 * var(--u)); opacity: 0; transition: opacity .9s } .ti-gems.on { opacity: 1; transition-duration: .25s }
.ti-gem { width: calc(1.9 * var(--u)); height: calc(2.7 * var(--u)); color: var(--white); filter: drop-shadow(0 0 1px rgba(9, 10, 11, .8)) } .ti-gem path { fill: none; stroke: currentColor; transition: fill .2s, opacity .2s }
.ti-gem .slot { stroke-width: 1.5; opacity: .55 } .ti-gem .core { stroke: none; fill: currentColor; transform-origin: 9.5px 13.5px; transform: scale(0); transition: transform .32s cubic-bezier(.3, 1.6, .5, 1) } .ti-gem.carried .core { transform: none } .ti-gem.carried .slot { opacity: 0 } .ti-gem.paid .core { transform: scale(.5) } .ti-gem.paid .slot { opacity: 1; stroke-width: 1.7 } .ti-gem .strike { opacity: 0; stroke-width: 1.7 } .ti-gem.sold .slot { opacity: .5 } .ti-gem.sold .strike { opacity: 1 }
.ti-tally { font-size: var(--f1); margin-left: calc(1 * var(--u)); text-shadow: var(--lift) }
.ti-breath { position: absolute; left: 50%; bottom: calc(var(--sb) + 2.4 * var(--u)); width: min(34 * var(--u), 60cqw); height: 1.5px; margin-left: calc(min(34 * var(--u), 60cqw) / -2); background: var(--white); box-shadow: 0 0 0 .5px rgba(9, 10, 11, .4); transform: scaleX(1); opacity: 0; transition: opacity .6s } .ti-breath.on { opacity: .85; transition-duration: .2s } .ti-breath.spent { opacity: .4 }
.ti-guide { position: absolute; left: 50%; top: calc(var(--st) + 3 * var(--u)); width: 0; opacity: 0; transition: opacity .5s; font: 400 var(--f1)/1 var(--mono); will-change: transform } .ti-guide.on { opacity: 1 }
.ti-guide i { position: absolute; left: -1px; top: 0; width: 2px; height: calc(1.5 * var(--u)); background: var(--yellow); box-shadow: 0 0 0 1px rgba(9, 10, 11, .35) } .ti-guide svg { position: absolute; top: 0; left: calc(-.75 * var(--u)); width: calc(1.5 * var(--u)); height: calc(1.5 * var(--u)); fill: none; stroke: var(--yellow); stroke-width: 3; opacity: 0 }
.ti-guide > span { position: absolute; top: calc(2.4 * var(--u)); left: 0; transform: translateX(-50%); white-space: nowrap; word-spacing: -.2em; text-shadow: var(--lift); transition: opacity .3s } .ti-guide.side i { opacity: 0 } .ti-guide.side svg { opacity: 1 } .ti-guide.side.left svg { transform: scaleX(-1) }
.ti:not([data-state=hud]) .ti-captions { visibility: hidden } .ti-captions { position: absolute; left: 50%; bottom: calc(var(--sb) + 9.5 * var(--u)); width: min(92cqw, 92 * var(--u)); transform: translateX(-50%); display: flex; flex-direction: column; align-items: center; gap: calc(.75 * var(--u)); text-align: center; font-size: var(--f3); line-height: 1.55 } .ti-captions.off .ti-cue:not(.hint) { display: none }
.ti-cue { max-width: 36em; text-wrap: balance; opacity: 0; transition: opacity .3s } .ti-cue.on { opacity: 1; transition-duration: .12s } .ti-cue > span { background: rgba(12, 13, 14, .84); padding: .18em .55em .22em; -webkit-box-decoration-break: clone; box-decoration-break: clone }
.ti-lost { display: inline-block; height: .74em; vertical-align: -.03em; margin: 0 .06em; background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='6' height='6' fill='%23f1efe9'%3E%3Cpath d='M0 0h2v2H0zM3 0h2v2H3zM1.5 3h2v2h-2zM4.5 3H6v2H4.5zM0 3h.5v2H0z'/%3E%3C/svg%3E") 0 0 / .37em .37em; opacity: .62; animation: ti-static .5s steps(1) infinite } @keyframes ti-static { 0% { background-position: 0 0 } 25% { background-position: .15em .07em } 50% { background-position: .05em .2em } 75% { background-position: .22em .13em } }
.ti-pass, .ti-held { position: absolute; left: 0; top: 0; transform-origin: 62% 120%; will-change: transform; transition: opacity .16s } .ti:not([data-state=hud]) :is(.ti-pass, .ti-held) { opacity: 0 }
.ti-hint { position: absolute; left: 50%; top: 62%; transform: translateX(-50%); display: flex; align-items: center; gap: .8em; background: rgba(12, 13, 14, .84); padding: .7em 1.15em .7em .95em; font-size: var(--f2); line-height: 1.3; opacity: 0; transition: opacity .3s; width: max-content; max-width: 88cqw } .ti-hint.on { opacity: 1 } .ti-hint small { display: block; font-size: var(--f1); color: var(--dim) } .ti-hint .ti-icon { width: 1.7em; height: 1.7em }
.ti-grab { position: absolute; inset: 0; pointer-events: none; cursor: pointer } .ti-grab.on { pointer-events: auto } .ti-grab.drag { cursor: grab } .ti-grab.drag:active { cursor: grabbing }

/* something in the corner that has just changed, and its key */
.ti-tip { position: absolute; right: max(var(--mr) - 3 * var(--u), var(--sr) + 18px); bottom: calc(var(--sb) + 4.3 * var(--u)); display: flex; align-items: center; gap: .6em; max-width: 44cqw; font-size: var(--f1); text-shadow: var(--lift); opacity: 0; transition: opacity .5s } .ti-tip.on { opacity: 1; transition-duration: .2s } .ti-tip .ti-caps:empty { display: none } .ti-tip .ti-cap { box-shadow: 0 0 0 1px rgba(9, 10, 11, .35); text-shadow: none } .ti-tip .ti-icon { width: 1.5em; height: 1.5em; filter: drop-shadow(0 0 2px rgba(9, 10, 11, .8)) }

/* --- thumbs ------------------------------------------------------------------------------------------------------- */
.ti-touch { position: absolute; inset: 0; visibility: hidden } [data-state=hud][data-device=touch] .ti-touch { visibility: visible }
.ti-zone { position: absolute; top: 0; bottom: 0; touch-action: none } [data-state=hud][data-device=touch] .ti-zone { pointer-events: auto } .ti-zone.l { left: 0; width: 44% } .ti-zone.r { right: 0; width: 56% }
.ti-stick { position: absolute; left: 0; top: 0; width: 112px; height: 112px; margin: -56px 0 0 -56px; border-radius: 50%; border: 1.5px solid var(--white); opacity: .32; box-shadow: 0 0 0 1px rgba(9, 10, 11, .25), inset 0 0 0 1px rgba(9, 10, 11, .25); transition: opacity .2s } .ti-stick.on { opacity: .8 } .ti-stick i { position: absolute; left: 50%; top: 50%; width: 46px; height: 46px; margin: -23px 0 0 -23px; border-radius: 50%; background: var(--white); opacity: .9; box-shadow: 0 0 0 1px rgba(9, 10, 11, .3) }
.ti-tb { position: absolute; display: grid; place-items: center; width: 54px; height: 54px; border-radius: 50%; color: var(--white); background: rgba(12, 13, 14, .46); box-shadow: inset 0 0 0 1.5px rgba(241, 239, 233, .55); touch-action: none; transition: background-color .1s, color .1s, box-shadow .15s } [data-state=hud][data-device=touch] .ti-tb { pointer-events: auto } .ti-tb .ti-icon { width: 27px; height: 27px }
.ti-tb.held, .ti-tb[aria-pressed=true] { background: var(--white); color: var(--black) } .ti-tb.use { width: 76px; height: 76px } .ti-tb.use .ti-icon { width: 36px; height: 36px } .ti-tb.use:not(.live) { opacity: .5 } .ti-tb.use.live { background: var(--white); color: var(--black) }
.ti-tb.use { right: calc(var(--sr) + 22px); bottom: calc(var(--sb) + 34px) } .ti-tb.crouch { right: calc(var(--sr) + 116px); bottom: calc(var(--sb) + 26px) } .ti-tb.sprint { right: calc(var(--sr) + 34px); bottom: calc(var(--sb) + 128px) }
.ti-tb.pass { right: calc(var(--sr) + 80px); top: calc(var(--st) + 14px); width: 48px; height: 48px } .ti-tb.map { right: calc(var(--sr) + 142px); top: calc(var(--st) + 14px); width: 48px; height: 48px } .ti:not(.hasmap) .ti-tb.map { display: none } .ti-tb.pause { right: calc(var(--sr) + 18px); top: calc(var(--st) + 14px); width: 48px; height: 48px }
[data-device=touch] .ti-gems { bottom: auto; left: calc(var(--sl) + 20px); top: calc(var(--st) + 26px) } [data-device=touch] .ti-guide { top: calc(var(--st) + 80px) } [data-device=touch] .ti-captions { bottom: calc(var(--sb) + 200px) } [data-device=touch] .ti-breath { bottom: calc(var(--sb) + 14px) } [data-device=touch] .ti-tip { bottom: auto; top: calc(var(--st) + 118px); right: calc(var(--sr) + 14px); max-width: 66cqw; padding: .3em .6em; background: rgba(12, 13, 14, .66) }

/* --- at the wheel --------------------------------------------------------------------------------------------------
   The dot goes, for there is nothing to point at; so does the breath, for somebody else is doing the running. The keys are told once, in the corner of the tips,
   on the strip of the captions: what lies behind them is a dashboard, or a floor with the headlights on it. */
.driving :is(.ti-ret, .ti-breath, .ti-breath.on) { opacity: 0 } .driving .ti-prompt { top: calc(50% + 2.6 * var(--u)); background: rgba(12, 13, 14, .84); padding: .42em .8em; text-shadow: none } .ti-do { display: inline-flex; align-items: center; gap: .5em; white-space: nowrap }
.ti-tip.lesson { width: max-content; max-width: min(92cqw, 92 * var(--u)); bottom: calc(var(--sb) + 3.5 * var(--u)); padding: .5em .9em; background: rgba(12, 13, 14, .84); text-shadow: none } .ti-tip.lesson > span:last-child { display: flex; flex-wrap: wrap; justify-content: center; gap: .5em 1.35em; white-space: nowrap } .ti-tip.lesson .ti-caps:empty { display: none }
.ti-stick span { position: absolute; inset: -1.5px; display: none } .driving .ti-stick span { display: block } .ti-stick span path { fill: none; stroke: var(--white); stroke-width: 1.5 } .ti-stick .ways path { stroke-width: 3; opacity: .6; transition: opacity .12s, stroke .12s } .ti-stick.gas .ways .on, .ti-stick.back .ways .back { opacity: 1 }
.driving .ti-stick { opacity: .5 } .driving .ti-stick.on { opacity: .9 } .ti-stick.floor .ways .on { stroke: var(--yellow) } .ti-stick.floor { border-color: var(--yellow) }
.ti-tb.brake { right: calc(var(--sr) + 116px); bottom: calc(var(--sb) + 26px) } .ti-tb.horn { right: calc(var(--sr) + 34px); bottom: calc(var(--sb) + 128px) } .ti:not(.driving) :is(.ti-tb.brake, .ti-tb.horn), .driving :is(.ti-tb.crouch, .ti-tb.sprint) { display: none }

/* --- home ---------------------------------------------------------------------------------------------------------- */
.ti-end { display: grid; grid-template: 'head stub' 1fr 'acts stub' 1fr / minmax(0, 1fr) min(47 * var(--u), 46cqw); column-gap: min(8 * var(--u), 5cqw); row-gap: calc(4 * var(--u)); padding: calc(var(--st) + 4 * var(--u)) var(--mr) calc(var(--sb) + 4 * var(--u)) var(--ml); overflow: hidden auto; background: rgba(12, 11, 10, .36); transition-duration: 1.6s } .ti-end.on { transition-duration: 1.6s }
.ti-end .ti-h { font-size: calc(8.5 * var(--u)); text-wrap: balance } .ti-end .ti-h, .ti-end .ti-sub { text-shadow: 0 0 .6em rgba(12, 11, 10, .5) } .ti-end .ti-sub { color: var(--white); margin: calc(1.5 * var(--u)) 0 0 } .ti-ehead { grid-area: head; align-self: end } .ti-acts { grid-area: acts; align-self: start; display: flex; gap: calc(1.5 * var(--u)); flex-wrap: wrap }
.ti-act { min-height: max(48px, 6.5 * var(--u)); padding: 0 1.4em; white-space: nowrap; font-size: var(--f3); font-weight: 700; display: flex; align-items: center; gap: .9em; pointer-events: auto; background: rgba(14, 15, 16, .62); transition: background-color .12s, color .12s } .ti-act.go { background: var(--yellow); color: var(--black) } .ti-act:not(.go):hover { background: var(--white); color: var(--black) } .ti-act .ti-icon { width: 1.2em; height: 1.2em }
.ti-used { grid-area: stub; align-self: center; position: relative; width: 100%; max-width: calc(47 * var(--u)); color: var(--ink); transform: rotate(1.6deg); filter: drop-shadow(0 calc(.8 * var(--u)) calc(1.6 * var(--u)) rgba(0, 0, 0, .42)) } .ti-used > div { background: var(--paper) var(--stock) }
.ti-uhead { height: calc(5.5 * var(--u)); background: #161514 !important; color: var(--paper); display: flex; align-items: center; justify-content: space-between; padding: 0 calc(3 * var(--u)); font-size: var(--f1); border-radius: calc(1 * var(--u)) calc(1 * var(--u)) 0 0 } .ti-uhead .ti-logo { height: calc(1.8 * var(--u)) }
.ti-ubody { padding: calc(2.2 * var(--u)) calc(3 * var(--u)) calc(3.4 * var(--u)); --hole: calc(.36 * var(--u)); -webkit-mask: radial-gradient(circle at 50% 100%, #0000 calc(var(--hole) - .4px), #000 calc(var(--hole) + .4px)) 0 100% / calc(1.4 * var(--u)) 100%; mask: radial-gradient(circle at 50% 100%, #0000 calc(var(--hole) - .4px), #000 calc(var(--hole) + .4px)) 0 100% / calc(1.4 * var(--u)) 100% }
.ti-stats { display: grid; grid-template-columns: 1fr 1fr; gap: calc(1.6 * var(--u)) calc(2 * var(--u)) } .ti-stats dt { font-size: var(--f1); line-height: 1.3; color: rgba(28, 27, 25, .70) } .ti-stats dd { font: 700 calc(2.9 * var(--u))/1.25 var(--mono); white-space: nowrap } .ti-stats dd { word-spacing: -.22em } .ti-stats .all { grid-column: 1 / -1 } .ti-stats .big dd { font-size: calc(4.2 * var(--u)); line-height: 1.2 }
.ti-order { list-style: none; display: grid; grid-template-columns: repeat(5, 1fr); gap: calc(.5 * var(--u)); margin: calc(.8 * var(--u)) calc(-.6 * var(--u)) 0 } .ti-order li { display: grid; justify-items: center; gap: calc(.2 * var(--u)); font: 700 var(--f1) var(--mono) } .ti-order canvas { width: 100%; aspect-ratio: 1; mix-blend-mode: multiply }

/* the other ending. the sign hangs above it in its own layer, shade and all, so that nothing moves when this comes; what belongs to it starts below */
.ti-end.sold { background: none; grid-template: 'head stub' 1fr 'acts stub' auto / minmax(0, 1fr) min(47 * var(--u), 46cqw); row-gap: calc(2.4 * var(--u)); padding: calc(var(--ty) + var(--sign) + 3 * var(--u)) var(--left) calc(var(--sb) + 5 * var(--u)) }
.ti-end.sold:not(.on) { transition-duration: .3s, 0s } .sold .ti-ehead .ti-h { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%) } .sold .ti-sub { margin: 0 !important; text-wrap: balance; text-shadow: 0 0 .5em rgba(12, 14, 10, .7) !important } .sold .ti-sub span { display: inline-block }
.sold .ti-used { align-self: end; grid-area: stub } .sold .ti-acts { grid-area: acts } .sold .ti-stats { gap: calc(1.4 * var(--u)) calc(2 * var(--u)) } .sold .ti-stats .time { grid-column: 1 / -1 }
.sold .ti-act.go { background: var(--white) } .sold .ti-act.go:hover { background: #fff }      /* as on the title: the sign has the yellow */
.sold .ti-order { margin-top: 0 } .ti-order li.given { font-family: inherit; font-weight: 500; white-space: nowrap; word-spacing: 0; line-height: 1.38 } .ti-order li > i { width: 88%; margin: 6%; aspect-ratio: 1; border: 1.5px dotted rgba(28, 27, 25, .34); border-radius: calc(.6 * var(--u)) } .ti-order li.none { color: rgba(28, 27, 25, .5) }

/* upright: there is no room for one line, so the black part is set in two and everything can be larger. on a telephone the sign hangs under the buttons, its right rod between two of them */
@container ti (max-aspect-ratio: 1/1) {
  .ti-in { --sign: calc((100cqw - var(--ml) - var(--mr)) / 4.17); --ty: calc(var(--st) + 5 * var(--u)) } [data-device=touch] .ti-in { --ty: calc(var(--st) + 76px); --rod: 25% }
  .ti-end.sold { grid-template: '.' 1fr 'head' auto 'stub' auto 'acts' auto / minmax(0, 1fr); row-gap: calc(1.9 * var(--u)); padding-top: calc(var(--ty) + var(--sign)); padding-bottom: calc(var(--sb) + 2.4 * var(--u)) } .sold .ti-used { justify-self: start; transform: rotate(.7deg) }
  .ti-two > i { background: linear-gradient(rgba(12, 15, 12, 0) 30%, rgba(12, 15, 12, .16) 42%, rgba(12, 15, 12, .44) 60%, rgba(12, 15, 12, .5)) } .sold .ti-sub span { display: inline }
}
@container ti (max-aspect-ratio: 1/1) and (max-width: 560px) { [data-device=touch] .ti-in { --rod: calc(73px + var(--sr) - var(--mr)) } .ti-two > i { background: linear-gradient(rgba(12, 15, 12, 0) 12%, rgba(12, 15, 12, .38) 28%, rgba(12, 15, 12, .46) 60%, rgba(12, 15, 12, .5)) } }
/* a phone on its side: the sign keeps to the side of the picture where the stub is not */
@container ti (max-height: 480px) and (min-aspect-ratio: 1/1) { .ti-in { --stub: min(47 * var(--u), 42cqw); --sign: min(26cqh, (100cqw - var(--ml) - var(--mr) - var(--stub) - 4cqw) / 4.17); --wide: calc(4.17 * var(--sign)); --left: var(--ml); --ty: calc(var(--st) + 16px) } .ti-end.sold { grid-template: 'head stub' 1fr 'acts stub' auto / minmax(0, 1fr) var(--stub); column-gap: 4cqw; padding: calc(var(--st) + 14px) var(--mr) calc(var(--sb) + 16px) var(--ml) } .sold .ti-used { align-self: center } .sold .ti-sub span { display: inline } .sold .ti-act { padding: 0 1em } .sold .ti-acts { gap: 10px } }

/* --- narrow and small ------------------------------------------------------------------------------------------------- */
@container ti (max-width: 1000px) { .ti-sheet { width: 100% } .ti-shead, .ti-sbody { padding-left: max(var(--ml), 50cqw - 330px); padding-right: max(var(--mr), 50cqw - 330px) } }
@container ti (max-width: 760px) {
  .ti-in { --ml: calc(var(--sl) + 20px); --mr: calc(var(--sr) + 20px) }
  .ti-foot { grid-template-columns: minmax(0, 1fr); row-gap: calc(2.5 * var(--u)) } .ti-ticket { width: 100% } .ti-notes { margin-top: 0 }
  .ti-keys { display: grid; grid-template-columns: 1fr 1fr; column-gap: calc(5 * var(--u)) } .ti-keys li:nth-child(2) { border-top: 0 }
  .ti-pause { flex-direction: column; align-items: stretch; justify-content: center; gap: calc(4 * var(--u)) } .ti-pause .ti-keys { width: 100%; margin: 0; align-self: auto } .ti-menu { width: 100% }
  .ti-end { grid-template: 1fr auto auto auto / minmax(0, 1fr); row-gap: calc(2.6 * var(--u)) } .ti-ehead { grid-area: 2 / 1 } .ti-used { grid-area: 3 / 1; justify-self: start; transform: rotate(.7deg) } .ti-acts { grid-area: 4 / 1 }
}
@container ti (max-width: 560px) {
  .ti-set { grid-template-columns: minmax(0, 1fr) 5em; padding-top: 9px } .ti-set input[type=range] { grid-column: 1 / -1; grid-row: 2; margin: -3px 0 } .ti-set.wide { grid-template-columns: 1fr auto; padding-top: 0 } .ti-set.stack { grid-template-columns: 1fr; padding-top: 9px } .ti-set:not(.wide)::before, .ti-set.stack::before { top: calc(9px + .7em) } .ti-choice { margin-left: -.55em; justify-content: space-between }
  .ti-sign { --h: min(23.5cqw, 104px); display: block; height: auto; margin-top: calc(var(--st) + 5 * var(--u)) } .ti-plate { height: var(--h); padding: 0; justify-content: center } .ti-plate .ti-logo { height: auto; width: 88% }
  .ti-clock { position: absolute; top: calc(100% + 11px); right: 0; height: var(--h) } .ti-clock::before, .ti-clock::after { content: ''; position: absolute; bottom: 100%; width: 3px; height: 11px; background: #55595b } .ti-clock::before { left: 18% } .ti-clock::after { right: 18% }
  [data-device=touch] .ti-tally { position: absolute; top: 100%; left: 0; margin: 7px 0 0; white-space: nowrap }
  .ti-keys { display: block } .ti-keys li:nth-child(2) { border-top: 1px solid var(--hair) }
  .ti-notes { flex-wrap: wrap; justify-content: space-between; gap: 6px 10px } .ti-notes .ti-gap { flex: 0 0 100%; order: 1 } .ti-notes .ti-btn { order: 2 } .ti-notes p:last-of-type { order: -1 }      /* two notes, then two buttons */
  .ti-acts { display: grid; grid-template-columns: 1fr 1fr } .ti-act { padding: 0 .85em; justify-content: space-between }
}
@container ti (max-width: 380px) { .ti-notes .ti-icon { display: none } }
/* small phones: the prompt moves above the reticle, because the captions have to stay clear of the thumbs */
@container ti (max-width: 560px) and (max-height: 720px) {
  [data-device=touch] .ti-prompt { top: auto; bottom: calc(50% + 28px) } .ti-title.closed .ti-premise { display: none } .ti-end { row-gap: calc(2 * var(--u)) } .ti-end .ti-h { font-size: min(11.6cqw, 8.5 * var(--u)); white-space: nowrap }
  .ti-title .ti-clock { display: none } .ti-title .ti-keys { display: grid; grid-template-columns: 1fr 1fr; column-gap: 18px } .ti-title .ti-keys li:nth-child(2) { border-top: 0 }      /* no room for the clock to hang */
}
/* the keys of the car: where the lozenges need the lower edge for themselves they go to the top, under the tick on the horizon */
@container ti (max-width: 800px) { .ti:not([data-device=touch]) .ti-tip.lesson { bottom: auto; top: calc(var(--st) + 8.2 * var(--u)); right: 50%; transform: translateX(50%) } }
[data-device=touch] .ti-tip.lesson { bottom: auto }
@container ti (max-width: 560px) { .ti-tip.lesson > span:last-child { gap: .45em 1.1em } [data-device=touch] .ti-tip.lesson { right: 50%; transform: translateX(50%) } [data-device=touch] .ti-tip.lesson > span:last-child { display: grid; grid-template-columns: auto auto; justify-content: start; gap: .5em 1.6em } .ti:not([data-device=touch]) .ti-pause .ti-keys.car { display: grid; grid-template-columns: 1fr 1fr; column-gap: 18px } .ti-pause .ti-keys.car li:nth-child(2) { border-top: 0 } }
/* a phone on its side */
@container ti (max-height: 480px) {
  .ti-in { --u: 6.4px; --ml: calc(var(--sl) + 24px); --mr: calc(var(--sr) + 24px) } .ti-sign { --h: 66px; margin-top: calc(var(--st) + 16px); max-width: none } .ti-foot { max-width: none; grid-template-columns: minmax(0, 56fr) minmax(0, 36fr); column-gap: 5cqw; padding-top: 10px } .ti-premise { margin-bottom: 10px } .ti-notes { margin-top: 10px; padding-top: 8px }
  [data-device=touch] .ti-captions { bottom: calc(var(--sb) + 26px); width: 50cqw; font-size: var(--f2) } [data-device=touch] .ti-guide { top: calc(var(--st) + 68px) } [data-device=touch] .ti-tip { top: calc(var(--st) + 106px) } .ti-prompt { top: calc(50% + 24px) }
}
/* the list of controls is the first thing to go when there is no room under the menu */
@container ti (max-height: 372px) { .ti-pause .ti-keys { display: none } }
/* the same height with less width: a small frame inside a page */
@container ti (max-width: 800px) and (max-height: 480px) {
  .ti-foot { grid-template-columns: minmax(0, 47fr) minmax(0, 50fr); column-gap: 3cqw } .ti-premise { font-size: calc(var(--f3) * .86); line-height: 1.3 } .ti-notes p:last-of-type { display: none } .ti-keys { column-gap: 16px } .ti-keys .ti-cap { padding: 0 .35em; min-width: 1.5em }
  .ti-end { grid-template: 'head stub' 1fr 'acts stub' 1fr / minmax(0, 1fr) 46cqw } .ti-ehead { grid-area: head } .ti-used { grid-area: stub } .ti-acts { grid-area: acts }
}

/* --- the pass is up ------------------------------------------------------------------------------------------------------
   The paper takes the lower part of the picture, so the words move: the verb above the reticle and clear of the card, announcements to the
   top, where the guide has just made room for them. The pass has its own arrow, and its stamps say what the lozenges say. */
.reading :is(.ti-guide, .ti-gems) { opacity: 0 } .reading .ti-prompt { top: auto; bottom: max(50cqh + 3.4 * var(--u), 100cqh - var(--card, 50cqh) + 2.4 * var(--u)); animation: ti-come .3s .14s backwards }
.reading .ti-captions { bottom: auto; top: calc(var(--st) + 3.4 * var(--u)); animation: ti-come .3s .14s backwards } @keyframes ti-come { from { opacity: 0 } }
.reading[data-device=touch] .ti-captions { top: calc(var(--st) + 84px) } .reading[data-device=touch] .ti-prompt { display: none } .reading .ti-touch :is(.use, .crouch, .sprint, .brake, .horn) { opacity: 0; pointer-events: none !important; transition: opacity .2s } .reading .ti-stick:not(.on) { opacity: 0 }
@container ti (max-width: 560px) and (max-height: 720px) { .reading[data-device=touch] .ti-captions { top: calc(var(--st) + 78px); font-size: var(--f2) } }
@container ti (max-height: 480px) { .reading[data-device=touch] .ti-captions { top: calc(var(--st) + 14px) } }

/* A map or somebody else's telephone takes most of the picture. The verb goes to its foot, on a dark strip, for it lies on the paper; announcements go to the top.
   The key of the map itself stands in the corner, where there is nothing to read; on a telephone its button is enough. */
:is(.mapping, .using) :is(.ti-guide, .ti-gems, .ti-ret, .ti-tip) { opacity: 0 }
:is(.mapping, .using) .ti-prompt { top: auto; bottom: calc(var(--sb) + 2.2 * var(--u)); background: rgba(12, 13, 14, .84); padding: .42em .8em; text-shadow: none; animation: ti-come .3s .2s backwards }
:is(.mapping, .using) .ti-captions { bottom: auto; top: calc(var(--st) + 2.2 * var(--u)); animation: ti-come .3s .14s backwards }
:is(.mapping, .using) .ti-touch :is(.crouch, .sprint, .brake, .horn) { opacity: 0; pointer-events: none !important } .mapping .ti-touch .use:not(.live) { opacity: 0; pointer-events: none !important } .mapping .ti-prompt[data-key=map] { left: auto; right: max(var(--mr) - 6 * var(--u), var(--sr) + 14px); transform: none } .mapping[data-device=touch] .ti-prompt[data-key=map] { display: none } :is(.mapping, .using) .ti-stick:not(.on) { opacity: 0 }
:is(.mapping, .using)[data-device=touch] .ti-captions { top: calc(var(--st) + 72px) } :is(.mapping, .using)[data-device=touch] .ti-prompt { bottom: calc(var(--sb) + 14px); right: calc(var(--sr) + 112px); left: auto; transform: none }
@container ti (max-height: 480px) { :is(.mapping, .using)[data-device=touch] .ti-captions { top: calc(var(--st) + 12px) } }

/* --- people who asked for less ------------------------------------------------------------------------------------------ */
.ti.calm *, .ti.calm *::before, .ti.calm *::after { animation: none !important } .ti.steady .ti-lost { animation: none }
.ti.calm .ti-screen, .ti.calm .ti-sheet { transition-duration: .12s, 0s !important; transform: none } .ti.calm .ti-ticket.torn * { transform: none !important; transition: none !important }
@media (forced-colors: active) { .ti-row:focus, .ti-act, .ti-btn, .ti-ticket { outline: 2px solid } }
`;

let node, users = 0;
/** Add the stylesheet (once, however many interfaces exist). Returns a function that removes it again. */
export function installStyles() {
  if (!users++) { node = document.createElement('style'); node.dataset.terminalInfinity = 'ui'; node.textContent = css(); document.head.append(node); }
  return () => { if (!--users) node.remove(); };
}
