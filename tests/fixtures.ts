import AxeBuilder from '@axe-core/playwright'
import {
  expect,
  test as base,
  type ConsoleMessage,
  type Locator,
  type Page,
} from '@playwright/test'

export { expect }

export const widths = [360, 390, 768, 1280, 1440, 1920, 2560, 3440]
export const nbsp = '\u00a0'
export const box = async (locator: Locator) => (await locator.boundingBox())!

export const footer = `
  - contentinfo:
    - list:
      - listitem:
        - link "Logiciel métier sur mesure":
          - /url: /logiciel-metier/
      - listitem:
        - link "Développeur pour startup":
          - /url: /developpeur-startup/
      - listitem:
        - link "Comment ce site est fait":
          - /url: /colophon/
      - listitem:
        - link "Mentions légales":
          - /url: /mentions-legales/
`

// The hero's parts move and fade in as the page opens: a measure taken then reads a passing frame.
export async function arrived(page: Page) {
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (animation) =>
          !['enter', 'enter-down', 'lift'].includes((animation as CSSAnimation).animationName),
      ),
  )
}

export async function loadImages(page: Page) {
  for (const image of await page.locator('img').all()) {
    await image.scrollIntoViewIfNeeded()
    await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.complete)).toBe(true)
  }
  await page.evaluate(() => window.scrollTo(0, 0))
}

// CI uploads no screenshots/: the captures only serve a look on this machine.
const capturing = !process.env['CI']

export async function capture(target: Page | Locator, name: string) {
  if (capturing) await target.screenshot({ path: `screenshots/${name}.png` })
}

export async function captureFullPage(page: Page, name: string) {
  if (!capturing) return
  await loadImages(page)
  await page.screenshot({ path: `screenshots/${name}.png`, fullPage: true })
}

// By wheel steps, not one jump, so that every block on the way reveals.
export async function scrollToEnd(page: Page, settle = async () => {}) {
  // WebKit drops a wheel over the header while it arrives.
  const { width, height } = page.viewportSize()!
  await page.mouse.move(width / 2, height / 2)
  const top = () => page.evaluate(() => window.scrollY)
  const atEnd = () =>
    page.evaluate(() => window.scrollY + innerHeight >= document.documentElement.scrollHeight - 1)
  while (!(await atEnd())) {
    const before = await top()
    await page.mouse.wheel(0, Math.round((page.viewportSize()!.height * 2) / 3))
    await expect.poll(top, { intervals: [50] }).not.toBe(before)
    await settle()
  }
}

export const test = base.extend<{
  cleanSession: void
  notFound: boolean
  screenshots: boolean
  makeAxeBuilder: () => AxeBuilder
}>({
  notFound: [false, { option: true }],
  screenshots: [false, { option: true }],
  makeAxeBuilder: async ({ page }, use) => {
    await use(() => new AxeBuilder({ page }))
  },
  cleanSession: [
    async ({ page, context, baseURL, browserName, notFound, screenshots }, use) => {
      const origin = new URL(baseURL!).origin
      const blocked: string[] = []
      // The zone injects /cdn-cgi/ scripts, which the 'self' CSP lets through.
      await context.route(
        (url) => url.origin !== origin || url.pathname.startsWith('/cdn-cgi/'),
        (route) => {
          blocked.push(route.request().url())
          return route.abort()
        },
      )

      await use()

      // Chromium logs the 404 status of the main document itself as a console error.
      const isNotFoundDocument = (m: ConsoleMessage) =>
        notFound && m.location().url === page.url() && m.text().includes('status of 404')
      // Playwright's WebKit screenshots append a <style> to sync animations, which the CSP refuses.
      const isScreenshotStyle = (m: ConsoleMessage) =>
        screenshots &&
        browserName === 'webkit' &&
        m.text().startsWith('Refused to apply a stylesheet because its hash')
      const consoleMessages = await page.consoleMessages({ filter: 'all' })
      expect.soft(blocked).toEqual([])
      expect
        .soft(
          consoleMessages.filter(
            (m) =>
              ['error', 'warning'].includes(m.type()) &&
              !isNotFoundDocument(m) &&
              !isScreenshotStyle(m),
          ),
        )
        .toEqual([])
      expect.soft(await page.pageErrors({ filter: 'all' })).toEqual([])
      expect.soft(await context.cookies()).toEqual([])
    },
    { auto: true, box: true },
  ],
})
