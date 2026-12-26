// The gear button in the header and its menu (Reduce motion, Quality, Colours, Hide session titles),
// drawn like the agent picker's dropdown. Draws only: main.js keeps the state and writes the
// settings (settings-store.js) from onChange / onReset.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { nonDefault } from "./settings-store.js";

// 26x26 like the header's other icon buttons; selected while the menu is open, an orange dot when
// a setting is not the default.
export function settingsButton(t, ui, { open, dot, onClick }) {
  return h_flex().id("lm-settings").relative().size(26).flex_none().justify_center().items_center().rounded(6).cursor_pointer()
    .when(open, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover)).tooltip("Settings").on_mouse_down("left", ui.stop).on_click(onClick)
    .child(ui.icon("settings", 14, open ? t.foreground : t.muted))
    .children(dot ? [div().absolute().top(3).right(3).size(6).rounded_full().bg(ui.accent)] : []);
}

// A switch: a rounded track with a knob, orange when on.
function toggleSwitch(t, ui, on) {
  return h_flex().flex_none().w(28).h(16).p(2).items_center().rounded_full().bg(on ? ui.accent : t.border)
    .when(on, (el) => el.justify_end())
    .child(div().size(12).rounded_full().bg(on ? "#ffffff" : t.muted));
}

// Pills like main.js's pills, a little smaller so they sit beside a two-line label.
function choice(t, ui, id, options, value, onPick) {
  const S = ui.S();
  return h_flex().id(id).flex_none().p(2).gap(2).rounded(7).bg(t.chrome).border_1().border_color(t.border).children(options.map(([k, label]) => {
    const on = k === value;
    return h_flex().id(`${id}-${k}`).h(20).px(7).items_center().rounded(5).bg(on ? t.raised : t.chrome).text_size(S.label - 1)
      .text_color(on ? t.foreground : t.muted).when(on, (el) => el.font_semibold()).cursor_pointer().hover((s) => s.text_color(t.foreground))
      .on_mouse_down("left", ui.stop).on_click((_e, cx) => onPick(k, cx)).child(label);
  }));
}

// The menu under the gear, right-aligned with the header's close button. A press anywhere else closes it.
// slowed: the brain is slowed down for now (mock-up 11 A); Quality's second line says so, the only sign of it.
export function settingsMenu(t, ui, s, { slowed = false, onChange, onReset, onClose }) {
  const S = ui.S();
  // Section titles as in the agent picker.
  const head = (text) => div().px(18).pt(8).pb(4).text_size(S.label).font_semibold().text_color(t.muted).child(text);
  const text = (name, sub, col = t.muted) => v_flex().flex_1().min_w(0).gap(1)
    .child(div().text_size(S.label).text_color(t.foreground).child(name))
    .child(div().text_size(S.tiny + 1).text_color(col).child(sub));
  const row = (id) => h_flex().id(id).min_h(42).mx(8).px(10).py(4).gap(10).items_center().rounded(6)
    .bg(ui.alpha(t.foreground, 0)).hover((st) => st.bg(t.hover));
  // A switch row: the whole row is the control.
  const switchRow = (name, label, sub) => row(`lm-set-${name}`).cursor_pointer().on_mouse_down("left", ui.stop)
    .on_click((_e, cx) => onChange(name, !s[name], cx))
    .child(text(label, sub)).child(toggleSwitch(t, ui, s[name]));
  // A pills row: only the pills react (a click on the row around them would fire too).
  const choiceRow = (name, label, sub, options, col) => row(`lm-set-row-${name}`)
    .child(text(label, sub, col)).child(choice(t, ui, `lm-set-${name}`, options, s[name], (k, cx) => onChange(name, k, cx)));
  const changed = nonDefault(s).length > 0;
  return v_flex().id("lm-settings-menu").absolute().top(42).right(10).w(292).py(6).rounded(10).border_1().border_color(t.input ?? t.border)
    .bg(t.popover ?? t.chrome).shadow_lg().overflow_hidden()
    .on_mouse_down_out((_e, cx) => onClose(cx))
    .child(head("DISPLAY"))
    .child(switchRow("reduceMotion", "Reduce motion", "Stop rotation and pulses"))
    .child(choiceRow("quality", "Quality", slowed ? "Slowed down: the computer is busy" : "Light: fewer lines, lower frame rate", [["light", "Light"], ["full", "Full"]], slowed ? t.foreground : t.muted))
    .child(choiceRow("colours", "Colours", "Auto follows the Herdr theme", [["auto", "Auto"], ["dark", "Dark"], ["light", "Light"]]))
    .child(head("PRIVACY"))
    .child(switchRow("hideTitles", "Hide session titles", "For screen sharing: LIVE shows Session 1, 2…"))
    .children(changed ? [h_flex().mx(10).mt(4).pt(4).border_t(1).border_color(t.border).justify_end()
      .child(div().id("lm-set-reset").h(26).px(8).flex().items_center().rounded(6).text_size(S.label - 1).text_color(t.muted).cursor_pointer()
        .hover((st) => st.text_color(t.foreground)).on_mouse_down("left", ui.stop).on_click((_e, cx) => onReset(cx)).child("Reset to defaults"))] : []);
}
