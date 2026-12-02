import { chromium } from "playwright";

async function run() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 512, height: 512 } });

  const getSvg = (scale, yShift = 0) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <clipPath id="squircle">
      <rect x="0" y="0" width="512" height="512" rx="116" ry="116" />
    </clipPath>
  </defs>
  <g clip-path="url(#squircle)">
    <rect width="512" height="512" fill="#FAF8F5" />
    <rect x="3" y="3" width="506" height="506" rx="113" ry="113" fill="none" stroke="#E2D8C7" stroke-width="6" stroke-opacity="0.65" />
    <g transform="translate(256, ${256 + yShift}) scale(${scale}) translate(-256, -246)">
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
  </g>
</svg>
`;

  await page.setContent(getSvg(1.36, 4));
  await page.screenshot({ path: "public/icons/test-scale-136-centered.png", omitBackground: true });

  await page.setContent(getSvg(1.4, 4));
  await page.screenshot({ path: "public/icons/test-scale-140-centered.png", omitBackground: true });

  await browser.close();
  console.log("Saved centered scale PNGs");
}

run();
