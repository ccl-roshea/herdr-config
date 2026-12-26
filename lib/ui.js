// Changed by herdr-config from CAO v2.6.0 examples/herdr-app-cao-window: focusTerminal peeks (terminal.peek) a terminal with no pane instead of pane.focus, and hasPane (ticket #31); (r2 U3) badgeInk, withAlpha, sessionBadge with two letters in the theme's fg or bg, and the bang background through withAlpha.
// Helpers the mods share: the status mark, focusing a terminal and opening the dialog. Unlike the other
// shared modules this one imports the host modules; lib/ui.test.mjs loads it under node with stand-ins for them,
// and the mods are checked with `herdr-app check`.
//
// The imports carry ui-prefixed names. Bundle mode puts every shared module and the mod's own code
// in one scope, where a second binding of the mod's own `div` or `run` would be a syntax error.
import { div as uiDiv, image as uiImage, svg as uiSvg } from "gpui-kit";
import { h_flex as uiRow } from "gpui-base";
import { agents as uiAgents, panes as uiPanes, run as uiRun, openOverlay as uiOpenOverlay, props as uiProps, shared as uiShared, setShared as uiSetShared } from "herdr";
import { randomUUID as uiUuid } from "crypto";
import { DIALOG_BUSY_NOTICE_MS, busyNoticeText, dialogLive, dialogSpec, leaseFor } from "./shell.js";
import { sessionClickAction } from "./tree.js";

// #31: whether Herdr lists the terminal as an agent or a pane (sessionClickAction's rule; a bad address reads as true,
// as it never peeks).
export const hasPane = (address) => sessionClickAction(address, uiAgents(), uiPanes()).kind === "focus";

// A terminal with no pane is peeked (#31: pane.focus there only shows a toast); otherwise agent.focus for a terminal
// Herdr lists as an agent, pane.focus for one it does not.
export function focusTerminal(address) {
  const a = sessionClickAction(address, uiAgents(), uiPanes());
  if (a.kind === "peek") uiRun(a.command, a.args);
  else if (uiAgents().some((x) => x.address === address)) uiRun("agent.focus", { terminal: address });
  else uiRun("pane.focus", { terminal: address });
}

// The pin marker of a worker row: one of the window's own two pin drawings (see pinMark in lib/agents.js), 14 px in the theme token
// the mark names. `mark` is pinMark's {icon, tone}; `c` is the theme. One size whatever the state, so the row does not shift.
export function pinIcon(mark, c) {
  return uiSvg(mark.icon).size(14).flex_none().text_color(c[mark.tone]);
}

// The logo of an agent's program, as Herdr's lists draw it (mods/agents/main.js:80): a one-colour glyph through svg() in `color` when
// the program says it is tinted, else a picture through image(), at `size` px. `icon` is programIcon's {path, tint}; the path is a
// file in the home folder, so no icon is installed.
export function programMark(icon, c, size, color) {
  return icon.tint ? uiSvg(icon.path).size(size).flex_none().text_color(color) : uiImage(icon.path).w(size).h(size).flex_none();
}

// The WCAG 2.x relative luminance of "#rgb", "#rrggbb" or "#rrggbbaa" (alpha ignored), or null for anything else.
const UI_HEX = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const uiRgb = (color) => {
  const m = typeof color === "string" ? UI_HEX.exec(color) : null;
  if (m === null) return null;
  const h = m[1].length === 3 ? [...m[1]].map((d) => d + d).join("") : m[1].slice(0, 6);
  return h.toLowerCase();
};
const uiLuminance = (color) => {
  const h = uiRgb(color);
  if (h === null) return null;
  const [r, g, b] = [0, 2, 4].map((i) => {
    const s = parseInt(h.slice(i, i + 2), 16) / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

// The letter colour of a badge (r2 U3, FR1.4, D11): out of Herdr's runtime theme().foreground and theme().background, the one with the
// higher WCAG contrast against `fill`; a tie goes to the foreground. An unreadable fg or bg drops out; an unreadable fill takes the
// foreground. Returns the theme's own string, never a fixed colour.
export function badgeInk(fill, t) {
  const fg = t?.foreground;
  const bg = t?.background;
  const lf = uiLuminance(fill);
  if (lf === null) return fg;
  const ratio = (c) => {
    const l = uiLuminance(c);
    return l === null ? -1 : (Math.max(l, lf) + 0.05) / (Math.min(l, lf) + 0.05);
  };
  const [rf, rb] = [ratio(fg), ratio(bg)];
  if (rf < 0 && rb < 0) return fg;
  return rb > rf ? bg : fg;
}

// The alpha of the bang mark's background, as Herdr's own `blocked + "26"` (mods/agents/main.js:215).
export const UI_BANG_ALPHA = 0x26;

// A colour with its alpha set (r2 U3, FR1.5): "#rgb" expanded, "#rrggbb" kept, "#rrggbbaa"'s own alpha dropped, then 2 hex digits of
// `alpha` (an integer 0-255), lower case. A bad colour or alpha: null, and the mark draws with no background.
export function withAlpha(color, alpha) {
  const h = uiRgb(color);
  if (h === null || !Number.isInteger(alpha) || alpha < 0 || alpha > 255) return null;
  return `#${h}${alpha.toString(16).padStart(2, "0")}`;
}

// A CAO session's badge, as Herdr's spaces list draws a space's avatar (mods/spaces/main.js:502): 18 px, rounded 5 (r2 U3: two letters in
// 9.5 px bold, in badgeInk's theme colour). `badge` is sessionLine's {letters, color}; `fill` is badgeFill's colour for its colour
// name; `t` is Herdr's theme().
export function sessionBadge(badge, fill, t) {
  // fixed: 18 px, Herdr's spaces badge
  return uiRow().size(18).flex_none().rounded(5).bg(fill).items_center().justify_center().text_size(9.5).font_bold().text_color(badgeInk(fill, t)).child(badge.letters);
}

// The crown of a session's main agent: the window's own filled drawing (see CROWN_MARK in lib/agents.js), 14 px in the theme token the
// mark names, the size of the pin and of the state mark's widest slot. `mark` is CROWN_MARK's {icon, tone}; `c` is the theme.
export function crownIcon(mark, c) {
  return uiSvg(mark.icon).size(14).flex_none().text_color(c[mark.tone]);
}

// One status mark per mark name of statusShape (lib/logic.js), drawn as Herdr's own Agents list draws it (the shipped
// mods/agents/main.js `status()`, lines 212-219): the same spinner file, sizes, spacing and theme tokens, so a mark here is the
// mark there. `c` is the theme. The mark sits in a 14 px slot (the widest of them) so that the names after it line up. `spinner-dim` is
// the working spinner in the muted token, for an agent that waits on its workers.
export function shapeMark(name, c) {
  const marks = {
    spinner: () => uiSvg("mods/workspace-chrome/spinner.svg").size(12).mx(1).flex_none().text_color(c.working).spin(900),
    "spinner-dim": () => uiSvg("mods/workspace-chrome/spinner.svg").size(12).mx(1).flex_none().text_color(c.dim).spin(900),
    bang: () => {
      const bg = withAlpha(c.blocked, UI_BANG_ALPHA);
      const box = uiDiv().size(14).flex_none().rounded(4);
      return (bg === null ? box : box.bg(bg)).text_size(10.5).font_bold().text_color(c.blocked).flex().items_center().justify_center().child("!");
    },
    ring: () => uiDiv().size(7).mx(3).flex_none().rounded(4).border(1.5).border_color(c.idle ?? c.dim),
    dot: () => uiDiv().size(7).mx(3).flex_none().rounded(4).bg(c.done ?? c.dim),
    "dot-hi": () => uiDiv().size(7).mx(3).flex_none().rounded(4).bg(c.ansi2 ?? c.done ?? c.dim),
  };
  return uiRow().w(14).flex_none().items_center().justify_center().child(marks[name]?.() ?? uiDiv().size(7).mx(3).flex_none());
}

// The dialog's lease key and the mod whose overlay hosts every form.
const UI_DIALOG_KEY = "caowin.dialog";
const UI_PANEL_MOD = "cao-window-panel";

// When the notice of a refused open ends, in this mod's own memory: the mod that was clicked is the one that draws it.
let uiBusyUntil = 0;
// The one-line notice a mod draws while its last open was refused, or null.
export const dialogBusyNotice = () => busyNoticeText(uiBusyUntil, Date.now());

// Opens the dialog for `request` ({kind, ...}), unless one is open: the lease `caowin.dialog` is read against this
// clock and refuses only while it is live (and then the click leaves the notice dialogBusyNotice gives). Otherwise it writes the lease for a new name (`dlg-<8 hex>`, passed to
// the dialog in its request) and opens the overlay in the same tick, with the opener's own layout props merged in,
// because an overlay copy gets only what it is passed. Returns whether a dialog was opened.
export function openDialog(request) {
  const now = Date.now();
  if (dialogLive(uiShared(UI_DIALOG_KEY), now)) {
    uiBusyUntil = now + DIALOG_BUSY_NOTICE_MS;
    return false;
  }
  const name = `dlg-${uiUuid().replace(/-/g, "").slice(0, 8)}`;
  uiSetShared(UI_DIALOG_KEY, leaseFor(name, now));
  uiOpenOverlay({ mod: UI_PANEL_MOD, ...dialogSpec({ ...request, name }, uiProps()) });
  return true;
}
