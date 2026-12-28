// 2.114.0: the main button (soft square, a thread of beads) and its waiting (ui.js pressWait, theme.css .sending).
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../../web/' + p, import.meta.url), 'utf8');
const cls = (...on) => { const s = new Set(on); return { add: (c) => s.add(c), remove: (c) => s.delete(c), contains: (c) => s.has(c) }; };
const loader = { classList: cls() };
let tap, buttons = [];
globalThis.document = { documentElement: { classList: cls(), style: { setProperty() {} }, dataset: {} }, getElementById: (id) => (id === 'loader' ? loader : null), querySelector: () => null,
  querySelectorAll: () => buttons.filter((b) => b.classList.contains('sending')), addEventListener: (n, f) => { if (n === 'click') tap = f; } };
globalThis.getComputedStyle = (b) => ({ getPropertyValue: () => b.bead });
const button = (main = true, bead = '#EBB963') => { const b = { isConnected: true, offsetParent: {}, bead, classList: cls(), matches: () => main }; b.closest = () => b; buttons.push(b); return b; };

const css = read('member/theme.css');
const { pressWait, ALONE_MS } = await import('../../web/member/ui.js');
const click = (b) => tap({ target: b });

test('a tap on the main button: it shows the waiting, the loader is there but unseen, and both end together', () => {
  const b = button(); click(b); pressWait(true);
  assert.ok(b.classList.contains('sending') && loader.classList.contains('onbtn'));
  pressWait(false);
  assert.ok(!b.classList.contains('sending') && !loader.classList.contains('onbtn'));
  pressWait(true); // the next wait did not begin with a tap
  assert.ok(!b.classList.contains('sending') && !loader.classList.contains('onbtn')); pressWait(false);
});

test('any other button, a page without beads, and a button that is gone: the usual loader', () => {
  for (const b of [button(false), button(true, 'transparent'), Object.assign(button(), { isConnected: false }), Object.assign(button(), { offsetParent: null })]) {
    click(b); pressWait(true); assert.ok(!b.classList.contains('sending') && !loader.classList.contains('onbtn')); pressWait(false);
  }
});

test('the button leaves the page while it waits, or it takes long: the usual loader comes back', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'] });
  const a = button(); click(a); pressWait(true); a.isConnected = false; t.mock.timers.tick(200);
  assert.ok(!loader.classList.contains('onbtn')); pressWait(false);
  const b = button(); click(b); pressWait(true); t.mock.timers.tick(ALONE_MS - 200); assert.ok(loader.classList.contains('onbtn'));
  t.mock.timers.tick(600); assert.ok(!loader.classList.contains('onbtn') && !b.classList.contains('sending')); pressWait(false);
});

test('both sites tell it, the same buttons have the beads in the CSS and the script, and a death keeps them off', () => {
  assert.match(read('member/app.js'), /toggle\('hide', !ldN\); pressWait\(ldN > 0\)/);
  assert.match(read('admin/shell.js'), /toggle\('hide', !ldN\); pressWait\(ldN > 0\)/);
  const main = read('member/ui.js').match(/MAIN_BTN = '([^']+)'/)[1];
  assert.ok(css.includes(main + '::before{'));
  assert.match(css, /body\.quiet,#v-report,#ok-icon\.calm~\*,\.nobead\{--btn-bead:transparent\}/);
  assert.match(read('admin/todo.js'), /S\.tab === 'requests' \? ' class="nobead"'/);
  assert.match(css, /--r-btn:14px/);
});
