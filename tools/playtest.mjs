// Automated playtest for Dead Ground. Run it before every push.
//
//   npm i --no-save playwright-core            (once)
//   python3 -m http.server 8765 &               (from the repo folder)
//   node tools/playtest.mjs http://localhost:8765/ /tmp/shots
//
// Uses Chrome (CHROME env var, default /usr/bin/google-chrome). Plays a new game on a PC screen and on a
// sideways iPhone screen, and fails (exit code 1) if anything below breaks. Screenshots go to the second folder.
// Frame rate on a machine without a GPU says nothing about a phone: check real devices with Settings → Show FPS.
import { chromium } from 'playwright-core';
import fs from 'fs';

const base = process.argv[2] || 'http://localhost:8765/', out = process.argv[3] || '/tmp/deadground-shots';
fs.mkdirSync(out, { recursive: true });
const fails = [], log = (...a) => console.log(...a);
const check = (ok, what) => { log((ok ? '  ok   ' : '  FAIL ') + what); if (!ok) fails.push(what); };

const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'],
});

async function newGame(page, difficulty) {
  await page.goto(base, { waitUntil: 'load' });
  await page.waitForSelector('#btn-new', { timeout: 30000 });
  await page.click('#btn-new');
  await page.waitForSelector('#cc-go', { timeout: 15000 });
  if (difficulty) await page.click(`[data-diff="${difficulty}"]`);
  await page.click('#cc-go');
  await page.waitForFunction(() => window.G && G.player && G.save && G.running !== false, null, { timeout: 90000 });
  await page.waitForSelector('#modal .choices [data-c]', { timeout: 20000 });   // Day 1 — The Radio
}

async function run(label, ctxOpts, pc) {
  log(`\n${label}`);
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', e => errs.push(e.message));
  page.on('requestfailed', r => { if (!/fonts\.g/.test(r.url())) errs.push('failed: ' + r.url()); });

  await newGame(page, pc ? 'hard' : 'easy');
  await page.screenshot({ path: `${out}/${label}-story.png` });
  check(await page.evaluate(() => G.save.difficulty) === (pc ? 'hard' : 'easy'), 'difficulty from the creator is saved');

  // every story choice can be reached: on screen, or the "More choices" hint shows
  const reach = await page.evaluate(() => {
    const panel = document.querySelector('#modal .panel'), bs = [...panel.querySelectorAll('[data-c]')];
    const hidden = bs.some(b => b.getBoundingClientRect().bottom > panel.getBoundingClientRect().bottom + 1);
    return { hidden, hint: !!document.querySelector('.morehint') };
  });
  check(!reach.hidden || reach.hint, `all story choices reachable (${reach.hidden ? 'scroll hint shown' : 'all on screen'})`);
  await page.click('#modal [data-c="0"]');
  await page.waitForTimeout(2500);
  check(await page.evaluate(() => document.getElementById('modal').classList.contains('hidden')), 'story choice closes the sheet');
  check(!(await page.$('.morehint')), 'scroll hint goes away with the sheet');

  if (pc) {
    await page.keyboard.down('KeyW'); await page.keyboard.down('ShiftLeft'); await page.waitForTimeout(1500);
    await page.keyboard.up('ShiftLeft'); await page.keyboard.up('KeyW');
    for (const k of ['KeyF', 'KeyF', 'KeyH', 'Space', 'ControlLeft']) { await page.keyboard.press(k); await page.waitForTimeout(300); }
    const hHub = await page.evaluate(() => !document.getElementById('modal').classList.contains('hidden'));
    check(!hHub, 'H is a heavy attack, not the hub');
    for (const k of ['KeyI', 'KeyC', 'KeyM', 'KeyO', 'KeyL', 'KeyQ', 'KeyK', 'KeyJ', 'KeyP', 'Tab']) {
      await page.keyboard.press(k); await page.waitForTimeout(500);
      const open = await page.evaluate(() => !document.getElementById('modal').classList.contains('hidden'));
      await page.keyboard.press('Escape'); await page.waitForTimeout(600);
      const closed = await page.evaluate(() => document.getElementById('modal').classList.contains('hidden'));
      check(open && closed, `menu key ${k.replace('Key', '')} opens, Escape closes`);
    }
    // difficulty can be changed in Settings
    await page.keyboard.press('KeyP'); await page.waitForTimeout(500);
    const setBtn = await page.$('#p-game'); if (setBtn) { await setBtn.click(); await page.waitForTimeout(400); }
    const d = await page.$('[data-diff="normal"]');
    if (d) { await d.click(); await page.waitForTimeout(300); await page.screenshot({ path: `${out}/${label}-settings.png` }); }
    check(await page.evaluate(() => G.save.difficulty) === 'normal', 'difficulty can be changed in Settings');
    await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  } else {
    // a long dialog (6 choices) on a sideways phone must show the hint, and scrolling down must hide it
    await page.evaluate(async () => { const u = await import('./js/ui.js'); u.showChoice('Test', 'A long dialog.', Array.from({ length: 6 }, (_, i) => ({ label: 'Choice ' + (i + 1), note: 'note' }))); });
    await page.waitForTimeout(600);
    check(!!(await page.$('.morehint')), 'long dialog on phone shows "More choices"');
    await page.screenshot({ path: `${out}/${label}-longdialog.png` });
    await page.evaluate(() => { const p = document.querySelector('#modal .panel'); p.scrollTop = p.scrollHeight; });
    await page.waitForTimeout(300);
    check(!(await page.$('.morehint')), 'hint hides once scrolled to the last choice');
    await page.click('#modal [data-c="0"]'); await page.waitForTimeout(400);
    const btns = await page.evaluate(() => [...document.querySelectorAll('#buttons > *')].length);
    check(btns >= 6, `touch buttons shown (${btns})`);
    await page.screenshot({ path: `${out}/${label}-touch.png` });
  }

  // difficulty really changes the numbers
  const nums = await page.evaluate(async () => {
    const { diff } = await import('./js/difficulty.js');
    const r = {};
    for (const d of ['easy', 'normal', 'hard']) { G.save.difficulty = d; r[d] = { dmg: diff('dmgTaken'), loot: diff('loot'), horde: diff('horde') }; }
    return r;
  });
  check(nums.easy.dmg < nums.normal.dmg && nums.normal.dmg < nums.hard.dmg, 'damage taken: easy < normal < hard');
  check(nums.easy.loot > nums.normal.loot && nums.normal.loot > nums.hard.loot, 'loot: easy > normal > hard');

  // saving works
  const saved = await page.evaluate(async () => { const s = await import('./js/storage.js'); s.saveLocal(); return !!localStorage.getItem('deadground.save') || Object.keys(localStorage).some(k => /save/.test(k)); });
  check(saved, 'game saves to the device');

  check(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await ctx.close();
}

await run('pc', { viewport: { width: 1366, height: 768 } }, true);
await run('iphone', { viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' }, false);
await browser.close();
log(fails.length ? `\n${fails.length} FAILED` : '\nAll checks passed');
process.exit(fails.length ? 1 : 0);
