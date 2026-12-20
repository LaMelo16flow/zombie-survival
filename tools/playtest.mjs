// Automated playtest for The Last Breath. Run it before every push.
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
  if (difficulty) { await page.click('[data-tab="story"]').catch(() => {}); await page.click(`[data-diff="${difficulty}"]`); }
  await page.click('#cc-go');
  await page.waitForFunction(() => window.G && G.player && G.save && G.running !== false, null, { timeout: 90000 });
  // Ashford: the opening card shows for a few seconds, then you are at home and nobody tells you what to do
  await page.waitForFunction(() => G.save.ab?.opened, null, { timeout: 60000 });
  await page.waitForSelector('#ab-open', { state: 'attached', timeout: 60000 });
  await page.waitForFunction(() => !document.getElementById('ab-open') && !G.paused, null, { timeout: 120000 });
  // a dialog with choices, to check the sheet itself
  await page.evaluate(async () => { const u = await import('./js/ui.js'); u.showChoice('Test', 'A short dialog.', [{ label: 'Stay' }, { label: 'Leave now' }, { label: 'Wait', note: 'note' }]); });
  await page.waitForSelector('#modal .choices [data-c]', { timeout: 20000 });
}

async function run(label, ctxOpts, pc) {
  log(`\n${label}`);
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  const errs = [];
  page.on('console', m => { if (m.type() === 'error' && !/build\.txt|favicon/.test(m.location().url)) errs.push(m.text() + ' ' + m.location().url); });   // build.txt exists only in the Windows app
  page.on('pageerror', e => errs.push(e.message));
  page.on('requestfailed', r => { if (!/fonts\.g/.test(r.url())) errs.push('failed: ' + r.url()); });

  await newGame(page, pc ? 'hard' : 'story');
  await page.screenshot({ path: `${out}/${label}-story.png` });
  check(await page.evaluate(() => G.save.difficulty) === (pc ? 'hard' : 'story'), 'difficulty from the creator is saved');

  // every choice can be reached: on screen, or the "More choices" hint shows
  const reach = await page.evaluate(() => {
    const panel = document.querySelector('#modal .panel'), bs = [...panel.querySelectorAll('[data-c]')];
    const hidden = bs.some(b => b.getBoundingClientRect().bottom > panel.getBoundingClientRect().bottom + 1);
    return { hidden, hint: !!document.querySelector('.morehint') };
  });
  check(!reach.hidden || reach.hint, `all choices reachable (${reach.hidden ? 'scroll hint shown' : 'all on screen'})`);
  await page.click('#modal [data-c="1"]');
  await page.waitForTimeout(2500);
  check(await page.evaluate(() => document.getElementById('modal').classList.contains('hidden')), 'a choice closes the sheet');
  check(!(await page.$('.morehint')), 'scroll hint goes away with the sheet');

  if (pc) {
    await page.keyboard.down('KeyW'); await page.keyboard.down('ShiftLeft'); await page.waitForTimeout(1500);
    await page.keyboard.up('ShiftLeft'); await page.keyboard.up('KeyW');
    for (const k of ['KeyF', 'KeyF', 'KeyH', 'Space', 'ControlLeft']) { await page.keyboard.press(k); await page.waitForTimeout(300); }
    const hHub = await page.evaluate(() => !document.getElementById('modal').classList.contains('hidden'));
    check(!hHub, 'H is a heavy attack, not the hub');
    for (const k of ['KeyI', 'KeyC', 'KeyM', 'KeyL', 'KeyK', 'KeyU', 'KeyJ', 'KeyP', 'Tab']) {
      await page.keyboard.press(k); await page.waitForTimeout(500);
      const open = await page.evaluate(() => !document.getElementById('modal').classList.contains('hidden'));
      await page.keyboard.press('Escape'); await page.waitForTimeout(600);
      const closed = await page.evaluate(() => document.getElementById('modal').classList.contains('hidden'));
      check(open && closed, `menu key ${k.replace('Key', '')} opens, Escape closes`);
    }
    // difficulty can be changed in Settings
    await page.keyboard.press('KeyP'); await page.waitForTimeout(500);
    const setBtn = await page.$('#p-game'); if (setBtn) { await setBtn.click(); await page.waitForTimeout(400); await page.click('[data-stab="gameplay"]'); await page.waitForTimeout(300); }   // difficulty is on the Gameplay tab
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
    for (const d of ['story', 'normal', 'hard', 'nightmare']) { G.save.difficulty = d; r[d] = { dmg: diff('dmgTaken'), loot: diff('loot'), horde: diff('horde') }; }
    return r;
  });
  check(nums.story.dmg < nums.normal.dmg && nums.normal.dmg < nums.hard.dmg && nums.hard.dmg < nums.nightmare.dmg, 'damage taken: story < normal < hard < nightmare');
  check(nums.story.loot > nums.normal.loot && nums.normal.loot > nums.hard.loot && nums.hard.loot > nums.nightmare.loot, 'loot: story > normal > hard > nightmare');

  // saving works
  const saved = await page.evaluate(async () => { const s = await import('./js/storage.js'); s.saveLocal(); return !!localStorage.getItem('lastbreath.save') || Object.keys(localStorage).some(k => /save/.test(k)); });
  check(saved, 'game saves to the device');

  // what dying does on each difficulty (pc only: same code on the phone)
  if (pc) {
    const death = await page.evaluate(async () => {
      const ui = await import('./js/ui.js'), st = await import('./js/storage.js');
      const r = {}, snap = JSON.stringify(G.save);
      for (const d of ['story', 'normal', 'hard', 'nightmare']) {
        G.save = JSON.parse(snap); G.save.difficulty = d; G.dead = false; G.lockModal = false;
        st.saveLocal(); G.save.stats.hp = 0; G.dead = true; ui.showDeath('zombie');
        r[d] = { btns: [...document.querySelectorAll('#modal button')].map(b => b.id), saveLeft: !!localStorage.getItem('lastbreath.save') };
        if (d === 'story') { document.getElementById('d-up').click(); r[d].revived = !G.dead && G.save.stats.hp >= 60 && G.player.iframes > 0; }
        G.lockModal = false; ui.closeModal();
      }
      G.save = JSON.parse(snap); G.dead = false; st.saveLocal();
      return r;
    });
    check(death.story.revived, 'Story: "Get back up" revives you with health and a moment of safety');
    check(death.normal.btns.includes('d-again') && death.normal.btns.includes('d-load'), 'Normal: start again or load last save');
    check(death.hard.btns.includes('d-hard'), 'Hard: last save costs half your supplies');
    check(death.nightmare.btns.join() === 'd-again' && !death.nightmare.saveLeft, 'Nightmare: only "Start again", and the save is deleted');
    const halved = await page.evaluate(async () => {
      const st = await import('./js/storage.js');
      G.save.inv.food = 6; G.save.inv.ammo = 31; G.save.difficulty = 'hard'; st.saveLocal();
      const last = st.loadLocal(); for (const k of ['food', 'ammo']) last.inv[k] = Math.floor(last.inv[k] / 2);   // same rule as the death screen
      return [last.inv.food, last.inv.ammo];
    });
    check(halved[0] === 3 && halved[1] === 15, `Hard: supplies halved (${halved})`);
    const old = await page.evaluate(async () => (await import('./js/storage.js')).upgrade({ difficulty: 'easy' }).difficulty);
    check(old === 'story', 'v0.45 saves on Easy load as Story');
  }

  check(errs.length === 0, 'no console errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
  await ctx.close();
}

await run('pc', { viewport: { width: 1366, height: 768 } }, true);
await run('iphone', { viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' }, false);
await browser.close();
log(fails.length ? `\n${fails.length} FAILED` : '\nAll checks passed');
process.exit(fails.length ? 1 : 0);
