import type { Locator, Page } from '@playwright/test'
import { arrived, box, capture, expect, scrollToEnd, test } from './fixtures'

const sky = (page: Page) => page.locator('#top [data-arrival]')
const reading = (page: Page) => page.locator('[data-reading]')

// Read from the computed style, so the values hold before, during and after the arrival.
const timing = (page: Page, name: string, arrival = sky(page)) =>
  arrival.evaluate((element, name) => {
    const host = [element, ...element.querySelectorAll('*')].find(
      (node) => node.checkVisibility() && getComputedStyle(node).animationName === name,
    )!
    const { animationDuration, animationDelay } = getComputedStyle(host)
    const ms = (value: string) => Math.round(parseFloat(value) * 1000)
    return { duration: ms(animationDuration), delay: ms(animationDelay) }
  }, name)

const states = (page: Page) =>
  sky(page).evaluate((element) =>
    element.getAnimations({ subtree: true }).map((animation) => animation.playState),
  )

const running = (page: Page) =>
  sky(page).evaluate((element) => element.getAnimations({ subtree: true }).length)

const frames = (page: Page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  )

// Waits for a rendering update without requestAnimationFrame, which a paused fake clock freezes.
const rendered = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((done) => {
        const once = new IntersectionObserver(() => {
          once.disconnect()
          done()
        })
        once.observe(document.body)
      }),
  )

const scrollTo = (page: Page, y: number) =>
  page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), y)

// Like Safari, WebKit only tabs to links with Option held.
const tab = (browserName: string) => (browserName === 'webkit' ? 'Alt+Tab' : 'Tab')

async function scrollSettled(page: Page) {
  let last = NaN
  await expect
    .poll(async () => last === (last = await page.evaluate(() => scrollY)), { intervals: [100] })
    .toBe(true)
}

async function settleArrival(page: Page) {
  await sky(page).scrollIntoViewIfNeeded()
  await expect.poll(() => running(page)).toBe(0)
}

const arrivalStates = (page: Page) =>
  page
    .locator('[data-arrival]')
    .evaluateAll((elements) =>
      elements.flatMap((element) =>
        element.getAnimations({ subtree: true }).map((animation) => animation.playState),
      ),
    )

// prefers-reduced-motion also holds in print, where nothing scrolls a block or a line into view.
async function expectPrintedWhole(page: Page) {
  await page.emulateMedia({ media: 'print' })
  await expect.poll(() => arrivalStates(page)).toEqual([])
  for (const block of await page.locator('[data-reveal]').all()) {
    await expect(block).toHaveCSS('opacity', '1')
    await expect(block).toHaveCSS('translate', 'none')
  }
  for (const svg of await page.locator('svg[data-sky]').all()) {
    await expect(svg).toHaveCSS('clip-path', 'none')
  }
  for (const layer of await page.locator('.sky-flow').all()) {
    await expect(layer).toHaveCSS('mask-image', 'none')
  }
}

// Scrolls until the given share of the hero line shows above the reading line, and returns that share.
async function showSkyAbove(page: Page, share: number) {
  const top = (await box(reading(page))).y
  const { y, height } = await box(sky(page))
  await page.mouse.wheel(0, y - (top - share * height))
  await scrollSettled(page)
  const after = await box(sky(page))
  return (top - after.y) / after.height
}

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' })

  test('the final state shows at once and nothing moves', async ({ page, makeAxeBuilder }) => {
    await page.goto('/')
    for (const svg of await page.locator('#top svg[data-sky]').all()) {
      await expect(svg).toHaveCSS('clip-path', 'none')
    }
    for (const layer of await page.locator('#top .sky-flow, #top .sky-flow-fill').all()) {
      await expect(layer).toHaveCSS('transform', 'none')
      await expect(layer).toHaveCSS('mask-image', 'none')
    }
    await expect(page.locator('#top [data-sky-tower]')).toHaveCSS('transform', 'none')
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0)
    await expect(page.locator('[data-reveal]')).not.toHaveCount(0)
    await expect(page.locator('[data-pending]')).toHaveCount(0)
    await expect(reading(page)).toBeHidden()
    await expect(page.locator('html')).toHaveAttribute('data-settled')
    await expect(page.locator('html')).toHaveCSS('scroll-behavior', 'auto')

    const button = page.getByRole('main').getByRole('link', { name: "M'écrire" })
    await button.hover()
    expect(await button.evaluate((link) => link.getAnimations().length)).toBe(0)
    expect((await makeAxeBuilder().analyze()).violations).toEqual([])
  })

  test('allowing motion after load places the reading line', async ({ page }) => {
    await page.goto('/')
    await expect(reading(page)).toBeHidden()
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await expect(reading(page)).toBeVisible()
    await expect(reading(page)).toHaveAttribute('data-ready')
    await expect(reading(page).locator('a[href="#top"]')).toHaveAttribute('data-passed')
  })
})

test.describe('with motion', () => {
  test.use({ reducedMotion: 'no-preference' })

  test.beforeEach(async ({ page }) => {
    await page.clock.install()
  })

  for (const [width, duration] of [
    [1440, 1400],
    [390, 980],
  ] as const) {
    test(`the arrival follows the motion tokens and ends at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/')
      expect(await timing(page, 'draw')).toEqual({ duration, delay: 150 })
      const rise = await timing(page, 'rise')
      expect(rise.delay).toBe(150 + duration / 2)
      // The fill flows once the line is drawn and the tower has risen, its front in view all along.
      const flow = await timing(page, 'flow')
      expect(flow.delay).toBe(150 + duration)
      expect(rise.delay + rise.duration).toBeLessThanOrEqual(flow.delay)
      expect(await timing(page, 'steady')).toEqual(flow)
      await settleArrival(page)
      await expect(page.locator('#top svg[data-sky]').first()).toHaveCSS('clip-path', 'none')
    })
  }

  for (const width of [1440, 390]) {
    test(`the colophon tower note shows once the tower has risen at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/colophon/')
      const arrival = page.getByRole('figure').locator('[data-arrival]')
      const rise = await timing(page, 'rise', arrival)
      expect((await timing(page, 'fade', arrival)).delay).toBeCloseTo(rise.delay + rise.duration)
    })
  }

  test('a link to a section lands on it, then scrolling turns smooth', async ({ page }) => {
    await page.goto('/#contact')
    const contact = page.locator('#contact')
    const landed = (await box(contact)).y
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0)
    await expect(page.locator('html')).toHaveAttribute('data-settled')
    await expect(page.locator('html')).toHaveCSS('scroll-behavior', 'smooth')
    await scrollSettled(page)
    expect((await box(contact)).y).toBe(landed)
  })

  test('the reading line is decorative and its stages stay out of the tab order', async ({
    page,
  }) => {
    await page.goto('/')
    const line = reading(page)
    await expect(line).toBeVisible()
    await expect(line).toHaveAttribute('aria-hidden', 'true')
    const marks = line.locator('a')
    await expect(marks).toHaveCount(5)
    for (const mark of await marks.all()) {
      await expect(mark).toHaveAttribute('tabindex', '-1')
    }
  })

  test('a smooth jump across stages names only the furthest one', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')
    const line = reading(page)
    await expect(line).toHaveAttribute('data-ready')
    await expect(page.locator('html')).toHaveCSS('scroll-behavior', 'smooth')
    // Frozen timers from here: only the scroll's own end can name a stage until runFor.
    await page.clock.pauseAt(Date.now() + 1000)
    await line.locator('a[href="#a-propos"]').click()
    await expect(page.locator('#a-propos')).toBeInViewport()
    await scrollSettled(page)
    await page.clock.runFor(150)
    await expect(line.locator('[data-say]')).toHaveCount(1)
    await expect(line.locator('[data-ping]')).toHaveCount(1)
    await expect(line.locator('a[href="#a-propos"]')).toHaveAttribute('data-say')
    for (const id of ['realisations', 'competences', 'a-propos']) {
      await expect(line.locator(`a[href="#${id}"]`)).toHaveAttribute('data-passed')
    }
  })

  test('reaching a further stage leaves a single beacon', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')
    const line = reading(page)
    await expect(line).toHaveAttribute('data-ready')
    for (const id of ['realisations', 'a-propos']) {
      await line.locator(`a[href="#${id}"]`).click()
      await expect(page.locator(`#${id}`)).toBeInViewport()
      await scrollSettled(page)
      await page.clock.runFor(150)
      await expect(line.locator(`a[href="#${id}"]`)).toHaveAttribute('data-ping')
    }
    await expect(line.locator('[data-ping]')).toHaveCount(1)
  })

  // A beacon that animates its box counts as a layout shift each time it plays.
  test('a beacon animates no layout property', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')
    const line = reading(page)
    await expect(line).toHaveAttribute('data-ready')
    const mark = line.locator('a[href="#realisations"]')
    await mark.click()
    await scrollSettled(page)
    await page.clock.runFor(150)
    await expect(mark).toHaveAttribute('data-ping')
    const animated = await mark.evaluate((element) =>
      element
        .getAnimations({ subtree: true })
        .filter((animation) => (animation as CSSAnimation).animationName === 'beacon')
        .flatMap((animation) => (animation.effect as KeyframeEffect).getKeyframes())
        .flatMap((keyframe) => Object.keys(keyframe))
        .filter((key) => !['offset', 'computedOffset', 'easing', 'composite'].includes(key)),
    )
    expect(animated.length).toBeGreaterThan(0)
    expect(new Set(animated)).toEqual(new Set(['opacity', 'outlineOffset']))
  })

  for (const width of [360, 390, 1440]) {
    test(`stages stay at least 20px apart at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/')
      await expect(reading(page)).toHaveAttribute('data-ready')
      const xs = []
      for (const mark of await reading(page).locator('a').all()) xs.push((await box(mark)).x)
      for (const [index, x] of xs.slice(1).entries()) {
        expect(x - xs[index]!).toBeGreaterThanOrEqual(20)
      }
    })
  }

  test('a stage name replaces the one showing at once, without a crossfade', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')
    const line = reading(page)
    await expect(line).toHaveAttribute('data-ready')
    const name = (id: string) => line.locator(`a[href="#${id}"] > span`).last()
    await line.locator('a[href="#competences"]').hover()
    await expect(name('competences')).toHaveCSS('opacity', '1')
    await line.locator('a[href="#a-propos"]').hover()
    expect(await name('competences').evaluate((span) => getComputedStyle(span).opacity)).toBe('0')
    await expect(line.locator('[data-say]')).toHaveCount(1)
    await expect(name('a-propos')).toHaveCSS('opacity', '1')
  })

  test('the banner page draws its lines at rest', async ({ page }) => {
    await page.goto('/banniere/')
    for (const svg of await page.locator('svg[data-sky]').all()) {
      await expect(svg).toHaveCSS('clip-path', 'none')
    }
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0)
  })

  test('a revealed card hovers at the fast duration without delay', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')
    const cards = ['Egenr', 'ComWave'].map((name) =>
      page.getByRole('article').filter({ has: page.getByRole('heading', { name }) }),
    )
    for (const card of cards) await expect(card).toHaveAttribute('data-pending')
    await cards[0]!.scrollIntoViewIfNeeded()
    for (const card of cards) {
      await expect(card).not.toHaveAttribute('data-pending')
      await expect(card).not.toHaveAttribute('data-in')
      await card.hover()
      await expect(card).toHaveCSS('transition-duration', '0.15s')
      await expect(card).toHaveCSS('transition-delay', '0s')
    }
  })

  test('the hero arrives in order, its title moving without fading', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')
    const hero = page.locator('#top')
    const title = hero.getByRole('heading', { level: 1 })
    const arrival = (locator: Locator) =>
      locator.evaluate((element) => {
        const { animationName, animationDelay } = getComputedStyle(element)
        return { name: animationName, delay: Math.round(parseFloat(animationDelay) * 1000) }
      })
    expect(await arrival(page.getByRole('banner'))).toEqual({ name: 'enter-down', delay: 0 })
    expect(await arrival(title)).toEqual({ name: 'lift', delay: 0 })
    expect(await arrival(hero.locator('h1 + p'))).toEqual({ name: 'lift', delay: 0 })
    const delays: number[] = []
    for (const part of [
      hero.locator('p').first(),
      hero.getByRole('complementary', { name: 'En bref' }),
      hero.locator('div:has(> a[href="#contact"])'),
    ]) {
      const { name, delay } = await arrival(part)
      expect(name).toBe('enter')
      delays.push(delay)
    }
    expect(delays).toEqual(delays.toSorted((a, b) => a - b))
    const accent = await arrival(title.locator('span'))
    expect(accent.name).toBe('kindle')
    expect(accent.delay).toBeGreaterThan(Math.max(...delays))
  })

  test('while the page scrolls, a block plays once it rises above 85% of the screen', async ({
    page,
  }) => {
    // A scroll that never ends: its end event swallowed, the fallback timer frozen below.
    await page.addInitScript(() =>
      addEventListener('scrollend', (event) => event.stopImmediatePropagation(), { capture: true }),
    )
    await page.setViewportSize({ width: 1440, height: 1200 })
    await page.goto('/')
    const block = page.locator('#competences [data-reveal]').first()
    await expect(block).toHaveAttribute('data-pending')
    await page.clock.pauseAt(Date.now() + 1000)
    const top = await block.evaluate((element) => element.getBoundingClientRect().top + scrollY)
    await scrollTo(page, top - 1200 * 0.88)
    await rendered(page)
    await rendered(page)
    await expect(block).not.toHaveAttribute('data-in')
    await expect(block).toHaveAttribute('data-pending')
    await scrollTo(page, top - 1200 * 0.8)
    await expect(block).toHaveAttribute('data-in')
  })

  test('once the scroll stops, a block that shows above the reading line plays', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 1200 })
    await page.goto('/')
    const block = page.locator('#competences [data-reveal]').first()
    await expect(block).toHaveAttribute('data-pending')
    const band = (await box(reading(page))).height
    const top = await block.evaluate((element) => element.getBoundingClientRect().top + scrollY)
    await scrollTo(page, top - 1200 + band - 1)
    await scrollSettled(page)
    await page.clock.runFor(300)
    await rendered(page)
    await expect(block).toHaveAttribute('data-pending')
    await scrollTo(page, top - 1200 + band + 40)
    await expect(block).toHaveAttribute('data-in')
  })

  for (const [width, height] of [
    [390, 844],
    [1440, 900],
  ] as const) {
    test(`no block stays hidden above the reading line at rest at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await page.goto('/')
      await expect(reading(page)).toHaveAttribute('data-ready')
      const limit = height - (await box(reading(page))).height
      const hidden = () =>
        page.locator('[data-pending]:not([data-in])').evaluateAll(
          (blocks, limit) =>
            blocks.filter((block) => {
              const { top, bottom } = block.getBoundingClientRect()
              return top < limit && bottom > 0
            }).length,
          limit,
        )
      await scrollToEnd(page, async () => {
        await scrollSettled(page)
        await page.clock.runFor(300)
        await expect.poll(hidden).toBe(0)
      })
    })
  }

  test('jumping to the end of the page plays every block left', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1290 })
    await page.goto('/')
    await expect(page.locator('[data-pending]')).not.toHaveCount(0)
    await page.evaluate(() =>
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }),
    )
    await expect(page.locator('[data-pending]')).toHaveCount(0)
  })

  test('the reading band is frosted glass that fades out above the line', async ({ page }) => {
    await page.goto('/')
    const glass = reading(page).locator('> div').first()
    await expect(glass).toHaveCSS('backdrop-filter', 'blur(12px)')
    expect(await glass.evaluate((element) => getComputedStyle(element).backgroundColor)).toMatch(
      /[,/] 0\.7\)$/,
    )
    await expect(glass).toHaveCSS('mask-image', /^linear-gradient\(to top, /)
    expect((await box(reading(page))).y - (await box(glass)).y).toBe(24)
    await expect(reading(page).locator('[data-marks]')).toHaveCSS('mask-image', 'none')
  })

  test('the reading band turns dark over the dark contact and footer', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')
    await expect(reading(page)).toHaveAttribute('data-ready')
    const glass = reading(page).locator('> div').first()
    const ring = reading(page).locator('a[href="#top"] > span').first()
    const light = 'rgb(250, 246, 243)'
    const dark = 'rgb(18, 14, 12)'
    const { height } = await box(reading(page))
    const top = await page
      .locator('#contact')
      .evaluate((element) => element.getBoundingClientRect().top + scrollY)
    await expect(ring).toHaveCSS('background-color', light)
    // The band changes scheme once the island covers it to its middle.
    await scrollTo(page, top - 900 + height / 2 - 4)
    await expect(ring).toHaveCSS('background-color', light)
    await scrollTo(page, top - 900 + height / 2 + 4)
    await expect(ring).toHaveCSS('background-color', dark)
    expect(await glass.evaluate((element) => getComputedStyle(element).backgroundColor)).toMatch(
      /^(rgba\(18, 14, 12, 0\.7\)|oklab\(0\.1\d* )/,
    )
    await scrollTo(page, top + 10000)
    await expect(ring).toHaveCSS('background-color', dark)
    await scrollTo(page, 0)
    await expect(ring).toHaveCSS('background-color', light)
  })

  test('the last footer link ends above the reading band', async ({ page }) => {
    await page.goto('/')
    // WebKit drops a wheel over the header while it arrives.
    await page.mouse.move(400, 400)
    await page.mouse.wheel(0, 20000)
    const link = page.getByRole('contentinfo').getByRole('link').last()
    await expect(reading(page)).toHaveAttribute('data-done')
    const top = (await box(reading(page).locator('> div').first())).y
    await expect
      .poll(async () => (await box(link)).y + (await box(link)).height)
      .toBeLessThanOrEqual(top)
  })

  test('the reading band never covers the keyboard focus', async ({ page, browserName }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')
    const top = (await box(reading(page).locator('> div').first())).y
    const focused = page.locator(':focus')
    for (const link of await page.getByRole('link').all()) {
      await page.keyboard.press(tab(browserName))
      await expect(link).toBeFocused()
      // WebKit drops a smooth focus scroll that starts while the previous one runs.
      await scrollSettled(page)
      await expect(focused).toBeInViewport()
      await expect
        .poll(async () => (await box(focused)).y + (await box(focused)).height)
        .toBeLessThanOrEqual(top)
    }
  })

  test.describe('captured', () => {
    test.use({ screenshots: true })

    for (const scheme of ['light', 'dark'] as const) {
      test(`final ${scheme} state passes axe`, async ({ page, browserName, makeAxeBuilder }) => {
        await page.emulateMedia({ colorScheme: scheme })
        await page.setViewportSize({ width: 1440, height: 900 })
        await page.goto('/')
        await settleArrival(page)
        expect((await makeAxeBuilder().analyze()).violations).toEqual([])
        await capture(page, `motion-final-${scheme}-${browserName}`)
      })
    }

    test('a stage leads to its section and names it once there', async ({ page, browserName }) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      // Frozen timers: the name cannot clear before it is checked.
      await page.clock.pauseAt(Date.now() + 1000)
      await page.goto('/')
      const line = reading(page)
      await expect(line).toHaveAttribute('data-ready')
      const mark = line.locator('a[href="#competences"]')
      const name = mark.locator('span').last()
      await mark.click()
      await expect(page).toHaveURL('/#competences')
      await expect(page.locator('#competences')).toBeInViewport()
      await expect(mark).toHaveAttribute('data-passed')
      await page.clock.runFor(150)
      await expect(mark).toHaveAttribute('data-say')
      await page.mouse.move(0, 0)
      await expect(line.locator('[data-say]')).toHaveCount(1)
      await expect(name).toHaveCSS('opacity', '1')
      for (const other of await line.locator('a:not([data-say]) > span:last-child').all()) {
        await expect(other).toHaveCSS('opacity', '0')
      }
      await capture(page, `motion-stage-${browserName}`)
      await page.clock.runFor(1600)
      await expect(mark).not.toHaveAttribute('data-say')
      await expect(name).toHaveCSS('opacity', '0')
    })
  })
})

test.describe('with the arrival script on real frames', () => {
  // The script's first-frame pause needs real frames, which Playwright's fake clock turns into timers.
  test.use({ reducedMotion: 'no-preference', viewport: { width: 390, height: 480 } })

  // A small Android phone, Mobile Safari's visible viewport on common iPhones, a landscape tablet, then laptop windows.
  for (const [width, height] of [
    [360, 640],
    [390, 664],
    [393, 659],
    [430, 739],
    [1024, 768],
    [1140, 800],
    [1280, 720],
    [1280, 800],
    [1366, 650],
    [1536, 730],
  ] as const) {
    test(`the arrival plays on landing at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await page.goto('/')
      // A waiting arrival stays paused and never ends: ending proves it played.
      await expect.poll(() => running(page), { timeout: 10000 }).toBe(0)
    })
  }

  for (const width of [390, 1024]) {
    test(`below xl the card comes after the line, the title first in the DOM, at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 })
      await page.goto('/')
      await arrived(page)
      const card = page.getByRole('complementary', { name: 'En bref' })
      const line = await box(sky(page))
      expect((await box(card)).y).toBeGreaterThan(line.y + line.height)
      expect(
        await card.evaluate(
          (aside) =>
            aside.compareDocumentPosition(document.querySelector('#top h1')!) &
            Node.DOCUMENT_POSITION_PRECEDING,
        ),
      ).toBeTruthy()
    })
  }

  // A busy page may hand several intersections to one callback, the oldest first.
  test('the arrival follows the latest of the intersections handed over together', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const held: (() => void)[] = []
      Object.assign(window, { release: () => held.splice(0).forEach((deliver) => deliver()) })
      window.IntersectionObserver = class extends IntersectionObserver {
        constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
          const batch: IntersectionObserverEntry[] = []
          super((entries, observer) => {
            if (!batch.length) held.push(() => callback(batch.splice(0), observer))
            batch.push(...entries)
          }, options)
        }
      }
    })
    await page.goto('/')
    await expect.poll(() => states(page)).toEqual(['paused', 'paused', 'paused', 'paused'])
    await frames(page)
    await sky(page).scrollIntoViewIfNeeded()
    await scrollSettled(page)
    await page.evaluate(() => (window as unknown as { release: () => void }).release())
    await expect.poll(() => running(page)).toBe(0)
  })

  test('the arrival waits until 40 % of the line shows above the reading line', async ({
    page,
  }) => {
    await page.goto('/')
    await expect.poll(() => states(page)).toEqual(['paused', 'paused', 'paused', 'paused'])
    const { height } = await box(sky(page))
    expect(await showSkyAbove(page, 0.3)).toBeLessThan(0.4)
    expect(480 - (await box(sky(page))).y).toBeGreaterThan(height / 2)
    await frames(page)
    expect(await states(page)).toEqual(['paused', 'paused', 'paused', 'paused'])
    expect(await showSkyAbove(page, 0.7)).toBeGreaterThanOrEqual(0.4)
    await expect.poll(() => running(page)).toBe(0)
  })

  test('the colophon tower note waits with the line, then plays and ends with it', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 400 })
    await page.goto('/colophon/')
    const arrival = page.getByRole('figure').locator('[data-arrival]')
    const live = () =>
      arrival.evaluate((element) =>
        element
          .getAnimations({ subtree: true })
          .map((animation) => `${(animation as CSSAnimation).animationName} ${animation.playState}`)
          .sort(),
      )
    const waiting = ['draw paused', 'fade paused', 'flow paused', 'rise paused', 'steady paused']
    await expect.poll(live).toEqual(waiting)
    await frames(page)
    expect(await live()).toEqual(waiting)
    await arrival.scrollIntoViewIfNeeded()
    await expect.poll(live).toEqual([])
  })

  test('turning motion off while the arrival waits never plays it and shows every block', async ({
    page,
  }) => {
    await page.goto('/')
    await expect.poll(() => states(page)).toEqual(['paused', 'paused', 'paused', 'paused'])
    await expect(page.locator('[data-pending]')).not.toHaveCount(0)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect(page.locator('[data-pending]')).toHaveCount(0)
    await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0)
    await sky(page).scrollIntoViewIfNeeded()
    await scrollSettled(page)
    expect(await running(page)).toBe(0)
    await expect(page.locator('#top svg[data-sky]').first()).toHaveCSS('clip-path', 'none')
  })

  test('printing the home shows the blocks and the line still waiting to arrive', async ({
    page,
  }) => {
    await page.goto('/')
    await expect.poll(() => states(page)).toEqual(['paused', 'paused', 'paused', 'paused'])
    await expect(page.locator('[data-pending]')).not.toHaveCount(0)
    await expectPrintedWhole(page)
  })

  test('printing the colophon shows its waiting line and tower note', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 400 })
    await page.goto('/colophon/')
    await expect.poll(() => arrivalStates(page)).toContain('paused')
    await expectPrintedWhole(page)
  })

  test('turning motion off and on while the arrival waits never replays the old one', async ({
    page,
  }) => {
    await page.goto('/')
    await expect.poll(() => states(page)).toEqual(['paused', 'paused', 'paused', 'paused'])
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await expect.poll(() => running(page)).toBe(0)
    await sky(page).scrollIntoViewIfNeeded()
    await scrollSettled(page)
    expect(await running(page)).toBe(0)
  })
})

test.describe('flow mask', () => {
  test.use({ reducedMotion: 'no-preference', screenshots: true })

  // WebKit repaints a moving SVG mask on the main thread: the flow may only move layers.
  test('the flow moves an image mask and its fill by transforms alone', async ({ page }) => {
    await page.goto('/')
    const animated = await sky(page).evaluate((element) =>
      element
        .getAnimations({ subtree: true })
        .filter((animation) =>
          ['flow', 'steady'].includes((animation as CSSAnimation).animationName),
        )
        .flatMap((animation) => (animation.effect as KeyframeEffect).getKeyframes())
        .flatMap((keyframe) => Object.keys(keyframe))
        .filter((key) => !['offset', 'computedOffset', 'easing', 'composite'].includes(key)),
    )
    expect(new Set(animated)).toEqual(new Set(['transform']))
    await expect(sky(page).locator('mask')).toHaveCount(0)
    await expect(sky(page).locator('.sky-flow')).toHaveCSS(
      'mask-image',
      /^url\("data:image\/svg\+xml/,
    )
    await settleArrival(page)
    for (const layer of await sky(page).locator('.sky-flow, .sky-flow-fill').all()) {
      await expect(layer).toHaveCSS('transform', 'none')
    }
  })

  for (const [width, height] of [
    [1440, 900],
    [2560, 1440],
  ] as const) {
    for (const share of [0.1, 0.5]) {
      test(`the gradient flows down from the crest at ${width}px, ${share * 100}% into the flow`, async ({
        page,
        browserName,
      }) => {
        await page.setViewportSize({ width, height })
        await page.goto('/')
        await settleArrival(page)
        const { delay, duration } = await timing(page, 'flow')
        const time = delay + duration * share
        const times = await sky(page).evaluate(async (element, time) => {
          // A fresh arrival, free of the script's pause and release, paused in the task that starts it.
          for (const node of element.querySelectorAll('[class*="animate-"]')) {
            const classes = node.getAttribute('class')!
            node.setAttribute('class', '')
            void getComputedStyle(node).animationName
            node.setAttribute('class', classes)
          }
          const animations = element.getAnimations({ subtree: true })
          for (const animation of animations) {
            animation.pause()
            animation.currentTime = time
          }
          // WebKit paints a seeked frame late: wait for two frames before the capture.
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
          return animations.map((animation) => animation.currentTime)
        }, time)
        expect(times).toHaveLength(4)
        // Firefox hands back a coarsened currentTime (2099.98 for 2100).
        for (const current of times) expect(current).toBeCloseTo(time, 1)
        await capture(sky(page), `motion-flow-${width}-${share * 100}-${browserName}`)
      })
    }
  }
})

// WebKit runs module scripts before the stylesheet applies: a late stylesheet makes that race certain.
test.describe('while the stylesheet loads', () => {
  test.use({ reducedMotion: 'no-preference' })

  test.beforeEach(async ({ page }) => {
    await page.route('**/_astro/*.css', async (route) => {
      await new Promise((done) => setTimeout(done, 200))
      await route.continue()
    })
  })

  test('no transition starts from the browser default styles', async ({ page }) => {
    await page.addInitScript(() => {
      const runs: string[] = ((window as unknown as { runs: string[] }).runs = [])
      addEventListener('transitionrun', (event) => {
        const target = event.target as Element
        const mark = target.closest('[data-reading] a')?.getAttribute('href') ?? ''
        runs.push(`${mark} ${target.tagName.toLowerCase()} ${event.propertyName}`.trim())
      })
    })
    await page.goto('/')
    await arrived(page)
    await expect(reading(page)).toHaveAttribute('data-ready')
    await frames(page)
    const runs = await page.evaluate(() => (window as unknown as { runs: string[] }).runs)
    // Only the first stage, passed at the top of the page, turns to the accent colour.
    expect(runs.filter((run) => !/^#top span border-\w+-color$/.test(run))).toEqual([])
  })

  for (const [width, height] of [
    [390, 844],
    [1440, 900],
  ] as const) {
    test(`every block below the fold waits to play at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await page.goto('/')
      await expect(page.locator('html')).toHaveAttribute('data-settled')
      const below = await page
        .locator('[data-reveal]')
        .evaluateAll((blocks) =>
          blocks.map((block) => block.getBoundingClientRect().top > innerHeight),
        )
      const pending = await page
        .locator('[data-reveal]')
        .evaluateAll((blocks) => blocks.map((block) => block.hasAttribute('data-pending')))
      expect(below).toContain(true)
      expect(pending).toEqual(below)
    })
  }
})

// Out of the fake clock, which replaces the performance timeline.
test.describe('first paint', () => {
  test.use({ reducedMotion: 'no-preference' })

  // On a phone the lead paragraph is the largest paint, on a desktop the title: neither may start hidden.
  for (const width of [390, 1440]) {
    test(`the hero's largest paint lands with the first paint at ${width}px`, async ({
      page,
      browserName,
    }) => {
      // WebKit dates this paint 120 to 250 ms late even with nothing hidden; Lighthouse runs Chromium.
      test.skip(
        browserName === 'webkit',
        'WebKit reports the largest paint late without a cause here',
      )
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/')
      await arrived(page)
      const paints = await page.evaluate(() =>
        PerformanceObserver.supportedEntryTypes.includes('largest-contentful-paint')
          ? new Promise<{ first: number; largest: number; element: string }>((resolve) => {
              const first = performance.getEntriesByName('first-contentful-paint')[0]!.startTime
              new PerformanceObserver((list) => {
                const entry = list.getEntries().at(-1) as LargestContentfulPaint
                const element = entry.element?.outerHTML.slice(0, 80) ?? ''
                resolve({ first, largest: entry.startTime, element })
              }).observe({ type: 'largest-contentful-paint', buffered: true })
            })
          : null,
      )
      test.skip(!paints, 'This engine reports no largest-contentful-paint')
      expect(paints!.largest - paints!.first, paints!.element).toBeLessThan(100)
    })
  }
})

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false, reducedMotion: 'no-preference' })

  test('blocks show and the line draws whole', async ({ page }) => {
    await page.goto('/')
    const blocks = page.locator('[data-reveal]')
    await expect(blocks).not.toHaveCount(0)
    await expect(page.locator('[data-pending]')).toHaveCount(0)
    for (const block of await blocks.all()) await expect(block).toHaveCSS('opacity', '1')
    for (const svg of await page.locator('#top svg[data-sky]').all()) {
      await expect(svg).toHaveCSS('clip-path', 'none')
    }
  })
})
