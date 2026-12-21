// scratch GPA-1171: bot run, dpr 2 screenshots to find plane_02 / plane_05b close-ups. usage: node w1168_planes.mjs <file.html> <outPrefix>
import sharp from 'sharp';
import { launchBrowser } from '../browser.mjs';
const [file, pre] = process.argv.slice(2);
const b = await launchBrowser();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
await page.goto('file://' + file + '?lcbot=1');
await page.waitForTimeout(8000);
for (let i = 0; i < 6; i++) { await page.waitForTimeout(3000); await page.screenshot({ path: `${pre}_${i}.png` }); }
await b.close(); process.exit(0);
