// The legend under the canvas (approved mock-up 01, variant A: compact, two rows) and its closed form.
// Row 1: what the dots mean (Agents, Note age, File length); row 2: what the LIVE events look like. The dots are
// coloured by age only, so there is no Nodes column (mock-up 09a, 23/12/2026): in Claude Code's memory every note
// sits at the folder's root, i.e. is core.
// On a narrow canvas (I, defect D3) variant A would wrap into blocks half the canvas high: there the open legend
// is mock-up 01's variant B, tabs (Age | Events), one at a time and two rows high (legendTabs).
// The colours come from the palette (pal), so the light theme (mock-up 03) gets its own: there pal.glow is
// false and the events are drawn as sharp rings, without soft halos. main.js owns the state and the
// handlers; this file only draws.

import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";

const AGE_DAYS = ["< 12 h", "< 7 d", "< 30 d", "< 90 d", "< 180 d"];

// A small bordered button, as main.js draws them (Legend, ×, +, −, Fit).
const button = (t, ui, id, label, onClick) => h_flex().id(id).h(26).min_w(26).px(6).justify_center().items_center().rounded(6).border_1().border_color(t.border)
  .text_color(t.foreground).text_size(ui.S().label).cursor_pointer().hover((s) => s.bg(t.hover)).on_mouse_down("left", ui.stop).on_click(onClick).child(label);

const heading = (t, label) => div().font_semibold().text_color(t.foreground).child(label);

// A coloured dot and its label. On the light palette the dots get the thin dark outline they have in the brain.
const dot = (pal, ui, c, size = 9) => div().w(size).h(size).flex_none().rounded_full().bg(c)
  .when(pal?.mode === "light", (el) => el.border_1().border_color(ui.alpha(pal.outline, pal.outlineA)));
const legendDot = (pal, ui, c, label, size = 9) => h_flex().gap(6).items_center().child(dot(pal, ui, c, size)).child(div().child(label));

// A ring of `size` px around the centre of a 24 px box (border_2 is the 2 px line of the rings in the brain).
const ring = (c, size, thin = false) => div().absolute().top(12 - size / 2).left(12 - size / 2).w(size).h(size).rounded_full().border_color(c)
  .when(thin, (el) => el.border_1()).when(!thin, (el) => el.border_2());
const disc = (c, size) => div().absolute().top(12 - size / 2).left(12 - size / 2).w(size).h(size).rounded_full().bg(c);
const eventIcon = (parts) => div().relative().w(24).h(24).flex_none().children(parts.filter(Boolean));
const event = (icon, label) => h_flex().gap(8).items_center().child(icon).child(div().child(label));

// Which open legend fits a canvas `width` px wide (I, D3): variant A while its first row (its columns and the
// buttons) fits on one line, measured at the default font (label 12 px), else the tabs. tab: the tab asked for;
// → { compact, tabs, tab }, tab always one of tabs (anything else falls back to Age).
export const LEGEND_MIN = 480;
export const LEGEND_TABS = Object.freeze(["age", "events"]);
export function legendLayout(width, { label = 12, tab = null } = {}) {
  const min = LEGEND_MIN * Math.max(1, (Number(label) || 12) / 12);
  return { compact: Number.isFinite(width) && width < min, tabs: [...LEGEND_TABS], tab: LEGEND_TABS.includes(tab) ? tab : LEGEND_TABS[0] };
}

// The open legend.
// onClose / onZoomIn / onZoomOut / onFit are click handlers (e, cx).
export function legend(t, pal, ui, { onClose, onZoomIn, onZoomOut, onFit }) {
  const S = ui.S(), small = Math.max(8, S.label - 1), a = ui.alpha, glow = pal.glow !== false, light = pal.mode === "light";
  const agents = v_flex().gap(3).child(heading(t, "Agents"))
    .child(h_flex().gap(6).items_center().h(17).children(pal.agents.slice(0, 4).map((c) => div().w(10).h(10).flex_none().rounded_full().bg(c))))
    .child(div().text_size(small).child("one colour each")).child(div().text_size(small).child("in order of arrival"));
  const age = v_flex().gap(2).child(heading(t, "Note age"))
    .children(AGE_DAYS.map((d, i) => h_flex().gap(6).items_center().child(dot(pal, ui, pal.age[i])).child(div().w(46).flex_none().child(d))
      .children(light ? [] : [div().text_size(small).child(pal.ageNames?.[i] ?? "")])));   // the names describe the dark colours
  const length = v_flex().gap(3).child(heading(t, "File length"))
    .child(legendDot(null, ui, t.muted, "10k", 13)).child(legendDot(null, ui, t.muted, "5k", 9)).child(legendDot(null, ui, t.muted, "0k", 5));
  // Row 2, the LIVE events as the brain draws them: a ring while a note is read, a green ring (with a halo on dark)
  // while it is written, rings with a dot for a new note, a small blue light on MEMORY at each prompt.
  const read = eventIcon([disc(pal.skill, 10), ring(a(pal.read, 0.95), 20)]);
  const written = eventIcon([glow && disc(a(pal.write, 0.16), 24), ring(pal.write, 14)]);
  const newNote = eventIcon([ring(a(pal.newNoteRing ?? pal.newNote, light ? 0.6 : 0.45), 22, true), ring(a(pal.newNote, light ? 0.8 : 0.65), 14, true), disc(pal.newNote, 5)]);
  const context = eventIcon([glow ? disc(a(pal.ctx, 0.14), 24) : ring(a(pal.ctx, 0.7), 18, true), disc(a(pal.ctx, 0.9), 6)]);
  const live = v_flex().gap(4).child(heading(t, "Live events"))
    .child(h_flex().gap(22).items_center().flex_wrap()
      .child(event(read, "read")).child(event(written, "written")).child(event(newNote, "new note")).child(event(context, "context · each prompt")));
  return h_flex().flex_none().items_start().gap(12).px(12).py(8).mx(12).mb(10).rounded(8).border_1().border_color(t.border).text_size(S.label).text_color(t.muted)
    .child(v_flex().flex_1().min_w(0).gap(8)
      .child(h_flex().items_start().gap(28).flex_wrap().child(agents).child(age).child(length))
      .child(div().h(1).w_full().bg(t.border))
      .child(live))
    .child(v_flex().flex_none().self_stretch().justify_between().gap(4)
      .child(button(t, ui, "lm-legend-close", "×", onClose))
      .child(button(t, ui, "lm-zoom-in", "+", onZoomIn)).child(button(t, ui, "lm-zoom-out", "−", onZoomOut))
      .child(button(t, ui, "lm-zoom-fit", "Fit", onFit)));
}

// The open legend on a narrow canvas (I, D3; mock-up 01 B): the tabs and the × + − Fit buttons, together, on one
// row; under them the chosen tab, at most two rows high, so the canvas loses only this much height.
// tab: "age" | "events" (from legendLayout); onTab(key, e, cx).
export function legendTabs(t, pal, ui, { tab, onTab, onClose, onZoomIn, onZoomOut, onFit }) {
  const S = ui.S(), a = ui.alpha, glow = pal.glow !== false, light = pal.mode === "light";
  const { tabs, tab: on } = legendLayout(0, { tab });
  const names = { age: "Age", events: "Events" };
  const tabButton = (k) => h_flex().id(`lm-legend-tab-${k}`).h(24).px(8).items_center().rounded(6).border_1().border_color(t.border).cursor_pointer()
    .text_color(k === on ? t.foreground : t.muted).when(k === on, (el) => el.bg(t.selected ?? t.hover).font_semibold()).hover((s) => s.bg(t.hover))
    .on_mouse_down("left", ui.stop).on_click((e, cx) => onTab(k, e, cx)).child(names[k]);
  const row = () => h_flex().gap(14).items_center().flex_wrap();
  let body;
  if (on === "age") {
    const item = (i) => h_flex().gap(6).items_center().child(dot(pal, ui, pal.age[i])).child(div().child(AGE_DAYS[i]));
    // The agents' colours too: they have no tab of their own.
    const agents = h_flex().gap(6).items_center().child(h_flex().gap(4).items_center().children(pal.agents.slice(0, 4).map((c) => div().w(9).h(9).flex_none().rounded_full().bg(c)))).child(div().child("agents"));
    body = [row().child(item(0)).child(item(1)).child(item(2)), row().child(item(3)).child(item(4)).child(agents)];
  } else {
    const read = eventIcon([disc(pal.skill, 10), ring(a(pal.read, 0.95), 20)]);
    const written = eventIcon([glow && disc(a(pal.write, 0.16), 24), ring(pal.write, 14)]);
    const newNote = eventIcon([ring(a(pal.newNoteRing ?? pal.newNote, light ? 0.6 : 0.45), 22, true), ring(a(pal.newNote, light ? 0.8 : 0.65), 14, true), disc(pal.newNote, 5)]);
    const context = eventIcon([glow ? disc(a(pal.ctx, 0.14), 24) : ring(a(pal.ctx, 0.7), 18, true), disc(a(pal.ctx, 0.9), 6)]);
    const col = (x, y) => v_flex().gap(2).child(x).child(y);
    body = [h_flex().gap(18).items_start().child(col(event(read, "read"), event(newNote, "new note"))).child(col(event(written, "written"), event(context, "context · each prompt")))];
  }
  return v_flex().flex_none().gap(6).px(12).py(8).mx(12).mb(10).rounded(8).border_1().border_color(t.border).text_size(S.label).text_color(t.muted)
    .child(h_flex().gap(4).items_center()
      .children(tabs.map(tabButton))
      .child(div().flex_1().min_w(4))
      .child(button(t, ui, "lm-legend-close", "×", onClose))
      .child(button(t, ui, "lm-zoom-in", "+", onZoomIn)).child(button(t, ui, "lm-zoom-out", "−", onZoomOut))
      .child(button(t, ui, "lm-zoom-fit", "Fit", onFit)))
    .child(v_flex().h(50).overflow_hidden().justify_center().gap(4).children(body));
}

// The closed legend, unchanged: «Legend + − Fit» at the bottom right.
export function legendMini(t, ui, { onOpen, onZoomIn, onZoomOut, onFit }) {
  return h_flex().flex_none().gap(4).px(12).pb(8).justify_end().items_center().text_size(ui.S().label)
    .child(button(t, ui, "lm-legend-open", "Legend", onOpen))
    .child(button(t, ui, "lm-zoom-in2", "+", onZoomIn)).child(button(t, ui, "lm-zoom-out2", "−", onZoomOut))
    .child(button(t, ui, "lm-zoom-fit2", "Fit", onFit));
}
