// Run after "npm run build". Only serve files from the static export.
import { chromium } from 'playwright-core';
import { copyFile, writeFile } from 'node:fs/promises';
import { resolve, sep, basename } from 'node:path';

const output = resolve('out');
const base = 'http://127.0.0.1/Restaurante-Rex/';
const browser = await chromium.launch(process.env.CHROME_PATH
  ? { executablePath: process.env.CHROME_PATH }
  : { channel: 'chrome' });

try {
  const page = await browser.newPage({ reducedMotion: 'reduce', serviceWorkers: 'block' });
  await page.route('**/*', route => {
    const url = route.request().url();
    if (!url.startsWith(base)) return route.abort();
    const relative = new URL(url).pathname.slice(new URL(base).pathname.length);
    const path = resolve(output, decodeURIComponent(relative) || 'index.html');
    if (!path.startsWith(output + sep)) return route.abort();
    return route.fulfill({ path });
  });
  await page.goto(base);
  const menu = page.locator('#ementa');
  for (const language of ['pt-PT','en']) {
    if (language === 'en') {
      await page.emulateMedia({media:'screen'});
      await page.getByRole('button', {name:'English'}).click();
      await page.locator('#ementa[lang="en"]').waitFor();
    }
    const filename = basename(await menu.locator('a[download]').getAttribute('href'));
    await page.emulateMedia({media:'print'});
    await page.evaluate(async lang => {
      document.documentElement.lang = lang;
      document.title = 'Furna · ' + document.getElementById('menu-title').textContent;
      await document.querySelector('.paper-heading img').decode();
      await document.fonts.ready;
    }, language);
    const pdf = await page.pdf({preferCSSPageSize:true, printBackground:true, tagged:true});
    await writeFile(resolve(output, filename), pdf);
    await copyFile(resolve(output, filename), resolve('public', filename));
    console.log(filename);
  }
} finally {
  await browser.close();
}
