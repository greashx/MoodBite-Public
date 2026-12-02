import { chromium } from "playwright";
import fs from "fs";

async function renderIcons() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });

  // Enlarged Artwork with scale(1.38) and vertical centering
  const artworkInner = `
    <g transform="translate(256, 260) scale(1.38) translate(-256, -246)">
      <g fill="none" stroke="#C2410C" stroke-width="11" stroke-linecap="round" stroke-linejoin="round">
        <path d="M148 326C148 244 195 178 256 178C317 178 364 244 364 326" />
        <path d="M170 286C175 254 188 226 205 211" stroke-width="8" opacity="0.8" />
        <path stroke-width="13" d="M190 325V224L256 321L322 224V325" />
        <path d="M124 326H388" />
        <path d="M132 326L153 345C160 351 168 354 180 354H332C344 354 352 351 359 345L380 326" stroke-width="9.5" />
      </g>
      <g fill="none" stroke="#F59E0B" stroke-width="10" stroke-linecap="round" stroke-linejoin="round">
        <path d="M256 164V177" />
        <circle cx="256" cy="150" r="14" />
      </g>
    </g>
  `;

  // 1. Pure Transparent Emblem (1024x1024)
  const transparentSvg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="1024" height="1024">
  ${artworkInner}
</svg>
`;

  // 2. Edge-to-Edge Squircle with Transparent Corners
  const squircleSvg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="1024" height="1024">
  <defs>
    <clipPath id="squircle">
      <rect x="0" y="0" width="512" height="512" rx="116" ry="116" />
    </clipPath>
  </defs>
  <g clip-path="url(#squircle)">
    <rect width="512" height="512" fill="#FAF8F5" />
    <rect x="3" y="3" width="506" height="506" rx="113" ry="113" fill="none" stroke="#E2D8C7" stroke-width="6" stroke-opacity="0.65" />
    ${artworkInner}
  </g>
</svg>
`;

  // 3. Full-Bleed Maskable / iOS Canvas
  const fullbleedSvg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="1024" height="1024">
  <rect width="512" height="512" fill="#FAF8F5" />
  ${artworkInner}
</svg>
`;

  // Write SVGs to disk
  fs.writeFileSync("public/icons/variant-a-monoline-precision.svg", squircleSvg.trim());
  fs.writeFileSync("public/icons/moodbite-emblem.svg", transparentSvg.trim());
  fs.writeFileSync("public/icons/moodbite-fullbleed.svg", fullbleedSvg.trim());

  // Render PNGs via Playwright
  await page.setContent(transparentSvg);
  await page.screenshot({
    path: "public/icons/moodbite-emblem-transparent.png",
    omitBackground: true,
  });

  await page.setContent(squircleSvg);
  await page.screenshot({
    path: "public/icons/moodbite-icon-master-squircle.png",
    omitBackground: true,
  });

  await page.setContent(fullbleedSvg);
  await page.screenshot({ path: "public/icons/moodbite-icon-master-fullbleed.png" });

  await browser.close();
  console.log("Successfully re-rendered enlarged vector master icons!");
}

renderIcons();
