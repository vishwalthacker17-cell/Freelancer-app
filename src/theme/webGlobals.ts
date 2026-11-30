// Web-only global styles, installed once from the root layout. Native platforms ignore this file's effect.
//  - visible keyboard focus ring on every interactive element (React Native Web removes the browser's own outline)
//  - comfortable default line height for text that does not set one (zero specificity, so explicit styles win)
//  - reduced motion: no transitions or animations when the user asks for less motion
//  - text size follows the user's browser setting (no fixed html font size is set)
import { Platform } from 'react-native';

import { colors, focusRing, motion } from './tokens';

let installed = false;

export function installWebGlobals(): void {
  if (installed || Platform.OS !== 'web' || typeof document === 'undefined') return;
  installed = true;
  const css = `
:where(div[dir="auto"], span[dir="auto"]) { line-height: 1.45; }
:where(body) { -webkit-font-smoothing: antialiased; text-rendering: optimizeLegibility; }
[role="button"]:focus-visible, [role="link"]:focus-visible, [role="checkbox"]:focus-visible, [role="radio"]:focus-visible,
[role="tab"]:focus-visible, [role="switch"]:focus-visible, a:focus-visible, input:focus-visible, textarea:focus-visible,
select:focus-visible, [tabindex="0"]:focus-visible {
  outline: ${focusRing.width}px solid ${focusRing.color};
  outline-offset: ${focusRing.offset}px;
}
::selection { background: ${colors.accentTint}; color: ${colors.text}; }
/* Workola motion (web). Elements opt in through data-fh-* attributes (React Native Web dataSet). Every animation
   here is short (150-250ms, shimmer excepted) and the prefers-reduced-motion block below turns them all off. */
@keyframes fh-fade-up { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
@keyframes fh-pop { from { opacity: 0; transform: translateY(-4px) scale(0.98); } to { opacity: 1; transform: none; } }
@keyframes fh-slide-up { from { opacity: 0; transform: translateY(24px); } to { opacity: 1; transform: none; } }
@keyframes fh-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes fh-shimmer { from { background-position: 200% 0; } to { background-position: -200% 0; } }
@keyframes fh-bump { 0% { transform: scale(1); } 40% { transform: scale(1.18); } 100% { transform: scale(1); } }
[data-fh-anim="enter"] { animation: fh-fade-up ${motion.slow}ms cubic-bezier(0.2, 0.8, 0.2, 1) both; }
[data-fh-anim="pop"] { animation: fh-pop ${motion.base}ms cubic-bezier(0.2, 0.8, 0.2, 1) both; transform-origin: top right; }
[data-fh-anim="sheet"] { animation: fh-slide-up ${motion.slow}ms cubic-bezier(0.2, 0.8, 0.2, 1) both; }
[data-fh-anim="fade"] { animation: fh-fade ${motion.base}ms ease-out both; }
[data-fh-anim="bump"] { animation: fh-bump ${motion.slow}ms ease-out; }
[data-fh-hover="lift"] { transition: transform ${motion.base}ms ease, box-shadow ${motion.base}ms ease, border-color ${motion.base}ms ease; }
[data-fh-hover="lift"]:hover { transform: translateY(-2px); }
[data-fh-press] { transition: transform ${motion.fast}ms ease, background-color ${motion.fast}ms ease, border-color ${motion.fast}ms ease; }
[data-fh-press]:active { transform: scale(0.97); }
[data-fh-nav] { transition: background-color ${motion.base}ms ease, color ${motion.base}ms ease, box-shadow ${motion.base}ms ease; }
[data-fh-indicator] { transition: opacity ${motion.base}ms ease, transform ${motion.base}ms cubic-bezier(0.2, 0.8, 0.2, 1); }
[data-fh-progress] { transition: width ${motion.slow}ms cubic-bezier(0.2, 0.8, 0.2, 1); }
[data-fh-tab] { transition: background-color ${motion.base}ms ease, border-color ${motion.base}ms ease, color ${motion.base}ms ease; }
[data-fh-shimmer] { background-image: linear-gradient(90deg, ${colors.surfaceMuted} 0%, ${colors.canvas} 50%, ${colors.surfaceMuted} 100%); background-size: 200% 100%; animation: fh-shimmer 1.6s linear infinite; }
/* Prompt 4: theme and mode changes cross-fade colours for a moment (the class is removed after ~300ms). */
html.fh-theming, html.fh-theming * { transition: background-color ${motion.slow}ms ease, border-color ${motion.slow}ms ease, color ${motion.slow}ms ease, fill ${motion.slow}ms ease !important; }
/* Layout preset changes ease the shell's widths instead of jumping. */
[data-fh-shell] { transition: width ${motion.slow}ms cubic-bezier(0.2, 0.8, 0.2, 1), max-width ${motion.slow}ms cubic-bezier(0.2, 0.8, 0.2, 1); }
@keyframes fh-route { 0% { width: 0; opacity: 1; } 70% { width: 85%; opacity: 1; } 100% { width: 100%; opacity: 0; } }
[data-fh-anim="route"] { animation: fh-route 450ms ease-out both; }
@keyframes fh-drawer { from { opacity: 0; transform: translateX(24px); } to { opacity: 1; transform: none; } }
[data-fh-anim="drawer"] { animation: fh-drawer ${motion.slow}ms cubic-bezier(0.2, 0.8, 0.2, 1) both; }
@keyframes fh-check { 0% { transform: scale(0.4); opacity: 0; } 60% { transform: scale(1.15); opacity: 1; } 100% { transform: scale(1); } }
[data-fh-anim="check"] { animation: fh-check ${motion.slow}ms cubic-bezier(0.2, 0.8, 0.2, 1) both; }
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: 0.01ms !important; animation-iteration-count: 1 !important; transition-duration: 0.01ms !important; scroll-behavior: auto !important; }
}
`;
  const el = document.createElement('style');
  el.setAttribute('data-app-globals', 'true');
  el.textContent = css;
  document.head.appendChild(el);
}
