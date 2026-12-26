import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'

// Keep the transparent master intact and render the platform sizes from it.
const mark = (await readFile('build-assets/fxxkkit.png')).toString('base64')
const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' },
)
try {
  const page = await browser.newPage()
  for (const [path, size, inset] of [
    ['build-assets/fxxkkit-mac.png', 1024, 36],
    ['build-assets/fxxkkit-windows.png', 1024, 0],
    ['src/brand.png', 128, 0],
  ]) {
    await page.setViewportSize({ width: size, height: size })
    await page.setContent(
      '<style>body{margin:0;display:grid;place-items:center;height:100vh}</style>' +
        '<img style="width:' + (size - 2 * inset) + 'px" src="data:image/png;base64,' + mark + '">',
    )
    await page.screenshot({ path, omitBackground: true })
  }
} finally {
  await browser.close()
}
