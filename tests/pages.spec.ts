import { readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import { email, github, linkedin, malt } from '@/site'
import { arrived, box, captureFullPage, expect, footer, nbsp, test, widths } from './fixtures'

const header = {
  390: `
    - banner:
      - link "William Fontaine":
        - /url: /
      - link "M'écrire":
        - /url: /#contact
  `,
  1440: `
    - banner:
      - link "William Fontaine":
        - /url: /
      - navigation "Navigation principale":
        - link "Réalisations":
          - /url: /#realisations
        - link "Compétences":
          - /url: /#competences
        - link "À propos":
          - /url: /#a-propos
        - link "M'écrire":
          - /url: /#contact
  `,
}

const mains = {
  '/logiciel-metier/': `
    - main:
      - link "Retour à l'accueil":
        - /url: /
      - heading "Un logiciel métier sur mesure, à Clermont-Ferrand et partout en France" [level=1]
      - heading "Pour qui" [level=2]
      - heading "Comment je travaille" [level=2]
      - heading "Après la mise en production" [level=2]
      - heading "TerrAgree, un exemple" [level=2]
      - paragraph:
        - link "Voir cette réalisation":
          - /url: /#terragree
      - heading "Mon expérience" [level=2]
      - link "M'écrire":
        - /url: /#contact
  `,
  '/developpeur-startup/': `
    - main:
      - link "Retour à l'accueil":
        - /url: /
      - heading "Un développeur freelance pour construire votre produit" [level=1]
      - heading "Partir de zéro" [level=2]
      - heading "Rejoindre une petite équipe" [level=2]
      - paragraph:
        - link "Voir cette réalisation":
          - /url: /#neogo
      - heading "Les technos" [level=2]
      - link "M'écrire":
        - /url: /#contact
  `,
  '/colophon/': `
    - main:
      - link "Retour à l'accueil":
        - /url: /
      - heading "Comment ce site est fait" [level=1]
      - figure
      - heading "La ligne des Puys" [level=2]
      - heading "La technique" [level=2]
      - heading "La qualité" [level=2]
      - paragraph:
        - link "GitHub":
          - /url: https://github.com/WilliamFontaine/portfolio
      - heading "Crédits" [level=2]
  `,
  '/mentions-legales/': `
    - main:
      - link "Retour à l'accueil":
        - /url: /
      - heading "Mentions légales" [level=1]
      - heading "Éditeur" [level=2]
      - definition:
        - link "${email}":
          - /url: mailto:${email}
      - heading "Hébergement" [level=2]
      - heading "Vos données" [level=2]
      - paragraph:
        - link "${email}":
          - /url: mailto:${email}
      - paragraph:
        - link "Comment ce site est fait":
          - /url: /colophon/
  `,
}

const indexed = [
  '/',
  '/logiciel-metier/',
  '/developpeur-startup/',
  '/colophon/',
  '/mentions-legales/',
]

async function fields(page: Page) {
  const terms = await page.getByRole('term').allInnerTexts()
  const definitions = await page.getByRole('definition').allInnerTexts()
  return Object.fromEntries(terms.map((term, index) => [term, definitions[index]]))
}

test('each page has its own title, its canonical URL and a short description', async ({ page }) => {
  const titles: string[] = []
  for (const path of indexed) {
    await page.goto(path)
    const title = await page.title()
    const description = await page.locator('meta[name="description"]').getAttribute('content')
    expect(title).not.toBe('')
    titles.push(title)
    // Search results cut a description past about 160 characters.
    expect(description?.length).toBeGreaterThan(0)
    expect(description?.length).toBeLessThanOrEqual(160)
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      `https://wfontaine.fr${path}`,
    )
  }
  expect(new Set(titles).size).toBe(titles.length)
})

for (const path of Object.keys(mains) as (keyof typeof mains)[]) {
  for (const width of [390, 1440] as const) {
    test(`${path} aria snapshot at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(path)
      await expect(page.getByRole('banner')).toMatchAriaSnapshot(header[width])
      await expect(page.getByRole('main')).toMatchAriaSnapshot(mains[path])
      await expect(page.getByRole('contentinfo')).toMatchAriaSnapshot(footer)
    })
  }
}

test('colophon credits the relief, photos, fonts and icons', async ({ page }) => {
  await page.goto('/colophon/')
  const credits = await fields(page)
  expect(Object.keys(credits)).toEqual(['Relief', 'Photos', 'Polices', 'Icônes'])
  expect(Object.values(credits)).not.toContain('')
})

for (const [width, gap, beside] of [
  [768, 2, false],
  [1024, 0, true],
] as const) {
  test(`a legal field's value sits ${beside ? 'beside' : 'under'} its label at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/mentions-legales/')
    const label = await box(page.getByRole('term').filter({ hasText: 'SIREN' }))
    const value = await box(page.getByRole('definition').nth(2))
    expect(value.y === label.y).toBe(beside)
    expect(Math.max(0, value.y - (label.y + label.height))).toBe(gap)
  })
}

for (const width of [390, 768]) {
  test(`an annex section's body sits 12px under its heading at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/mentions-legales/')
    const section = page
      .locator('section')
      .filter({ has: page.getByRole('heading', { name: 'Éditeur' }) })
    const heading = await box(section.getByRole('heading'))
    const body = await box(section.locator('dl'))
    expect(body.y - (heading.y + heading.height)).toBe(12)
  })
}

test('legal notice names the publisher and the host', async ({ page }) => {
  await page.goto('/mentions-legales/')
  expect(await fields(page)).toEqual({
    Nom: 'William Fontaine, entrepreneur individuel',
    Siège: 'Appartement 2, 45 rue Alfred de Musset, 63000 Clermont-Ferrand',
    SIREN: `992${nbsp}983${nbsp}148`,
    SIRET: `992${nbsp}983${nbsp}148${nbsp}00022`,
    Contact: email,
    Publication: 'William Fontaine, directeur de la publication',
    Hébergeur: 'Cloudflare, Inc., 101 Townsend Street, San Francisco, CA 94107, États-Unis',
    Téléphone: `+1${nbsp}650${nbsp}319${nbsp}8930`,
  })
})

test.describe('colophon line', () => {
  test.use({ reducedMotion: 'reduce' })

  for (const width of widths) {
    const [text, side] =
      width >= 1024
        ? [`Puy de Dôme (1${nbsp}465${nbsp}m) et sa tour`, 1]
        : [`Puy de Dôme, 1${nbsp}465${nbsp}m`, -1]

    test(`stays undistorted with its tower annotation beside the tower at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto('/colophon/')
      const figure = page.getByRole('figure')
      const sky = figure.locator('svg[data-sky]').first()
      const { width: w, height: h } = await box(sky)
      expect(w).toBe(width)
      expect(261.08 * Math.max(w / 10800, h / 322) + 1).toBeLessThanOrEqual(h)
      const [a, d] = await sky.evaluate((svg) => {
        const ctm = (svg as SVGSVGElement).getScreenCTM()!
        return [ctm.a, ctm.d]
      })
      expect(a).toBe(d)
      expect((await box(figure.locator('figcaption'))).width).toBe(Math.min(width, 1440))

      const tower = await box(figure.locator('[data-sky-tower]'))
      const centre = tower.x + tower.width / 2
      expect(Math.abs(centre - width / 2)).toBeLessThanOrEqual(1)
      const note = figure.getByText(text, { exact: true })
      await expect(note).toBeVisible()
      const { x, width: noteWidth, y, height } = await box(note)
      expect(Math.sign(x + noteWidth / 2 - centre)).toBe(side)
      const gap = Math.min(Math.abs(x - centre), Math.abs(x + noteWidth - centre))
      expect(Math.abs(gap - 12)).toBeLessThanOrEqual(1)
      expect(y + height / 2).toBeGreaterThanOrEqual(tower.y)
      expect(y + height / 2).toBeLessThanOrEqual(tower.y + tower.height)
    })
  }
})

test('/colophon without a slash redirects to /colophon/', async ({ request }) => {
  const response = await request.get('/colophon', { maxRedirects: 0 })
  expect(response.status()).toBe(307)
  expect(response.headers()['location']).toBe('/colophon/')
})

test.describe('banner page', () => {
  test.use({ colorScheme: 'dark' })

  test('is noindex and holds the banners and the share image', async ({ page }) => {
    await page.goto('/banniere/')
    await expect(page).toHaveTitle('Bannières · William Fontaine')
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex')
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(0)

    const banner = page.getByRole('region', { name: 'Bannière LinkedIn' })
    expect(await box(banner)).toMatchObject({ width: 1584, height: 396 })
    await expect(banner).toHaveCSS('background-color', 'rgb(250, 246, 243)')
    await expect(banner.locator('svg[viewBox="0 0 24 24"]')).toHaveCount(9)

    const share = page.getByRole('region', { name: 'Image de partage' })
    expect(await box(share)).toMatchObject({ width: 1200, height: 630 })
    await expect(share).toHaveCSS('background-color', 'rgb(250, 246, 243)')

    const light = page.getByRole('region', { name: 'Bannière GitHub claire' })
    const dark = page.getByRole('region', { name: 'Bannière GitHub sombre' })
    expect(await box(light)).toMatchObject({ width: 1280, height: 320 })
    expect(await box(dark)).toMatchObject({ width: 1280, height: 320 })
    await expect(light).toHaveCSS('color-scheme', 'light')
    await expect(dark).toHaveCSS('color-scheme', 'dark')
  })
})

test('no page links to the banner', async ({ page }) => {
  for (const path of indexed) {
    await page.goto(path)
    await expect(page.locator('a[href*="banniere"]')).toHaveCount(0)
  }
})

test('robots.txt is served as committed and disallows nothing', async ({ request }) => {
  const response = await request.get('/robots.txt')
  expect(response.status()).toBe(200)
  const body = await response.text()
  expect(body).toBe(await readFile('public/robots.txt', 'utf8'))
  expect(body).not.toMatch(/disallow/i)
})

test('robots.txt leads to a sitemap of every indexable page and nothing else', async ({
  request,
}) => {
  const read = async (path: string) => {
    const response = await request.get(path)
    expect(response.status()).toBe(200)
    return response.text()
  }
  const paths = (xml: string) =>
    [...xml.matchAll(/<loc>https:\/\/wfontaine\.fr([^<]+)/g)].map((m) => m[1]!)
  const index = /^Sitemap: https:\/\/wfontaine\.fr(.+)$/m.exec(await read('/robots.txt'))![1]!
  const [sitemap] = paths(await read(index))
  expect(paths(await read(sitemap!)).sort()).toEqual([...indexed].sort())
})

test('home carries absolute share metadata and its JSON-LD', async ({ page }) => {
  await page.goto('/')
  await arrived(page)
  const meta = (key: string) => page.locator(`meta[property="${key}"], meta[name="${key}"]`)
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    'href',
    'https://wfontaine.fr/',
  )
  await expect(meta('og:image')).toHaveAttribute('content', 'https://wfontaine.fr/og.png')
  await expect(meta('og:image:width')).toHaveAttribute('content', '1200')
  await expect(meta('og:image:height')).toHaveAttribute('content', '630')
  await expect(meta('og:image:alt')).toHaveAttribute('content', /\S/)
  await expect(meta('twitter:card')).toHaveAttribute('content', 'summary_large_image')

  const scripts = page.locator('script[type="application/ld+json"]')
  await expect(scripts).toHaveCount(1)
  const data = JSON.parse((await scripts.textContent())!)
  expect(data).toEqual({
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebSite', name: 'William Fontaine', url: 'https://wfontaine.fr/' },
      {
        '@type': 'Person',
        name: 'William Fontaine',
        jobTitle: 'Développeur full-stack freelance',
        url: 'https://wfontaine.fr/',
        image: expect.stringMatching(/^https:\/\/wfontaine\.fr\/_astro\/.+/),
        address: {
          '@type': 'PostalAddress',
          addressLocality: 'Clermont-Ferrand',
          addressRegion: 'Auvergne-Rhône-Alpes',
          addressCountry: 'FR',
        },
        sameAs: [linkedin, malt, github],
      },
    ],
  })
  const person = data['@graph'][1]
  // Search engines match the plain hyphen: only the visible line binds « full-stack ».
  await expect(
    page.getByRole('complementary', { name: 'En bref' }).getByRole('paragraph').nth(1),
  ).toHaveText(person.jobTitle.replace('full-stack', 'full\u2011stack'))
  const image = await page.request.get(person.image.replace('https://wfontaine.fr', ''))
  expect(image.status()).toBe(200)
  expect(image.headers()['content-type']).toMatch(/^image\//)
})

test('the share image is served at 1200 by 630', async ({ request }) => {
  const response = await request.get('/og.png')
  expect(response.status()).toBe(200)
  const png = await response.body()
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630])
})

test.describe('not found', () => {
  test.use({ notFound: true })

  test('an unknown path answers 404 with the site page, noindex', async ({ page }) => {
    const response = await page.goto('/inexistant/')
    expect(response?.status()).toBe(404)
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex')
    await expect(page.getByRole('banner')).toMatchAriaSnapshot(header[1440])
    await expect(page.getByRole('main')).toMatchAriaSnapshot(`
      - main:
        - heading "Cette page n'existe pas" [level=1]
        - link "Retour à l'accueil":
          - /url: /
    `)
    await expect(page.getByRole('contentinfo')).toMatchAriaSnapshot(footer)
  })

  // Common laptop windows, a 1366x768 screen giving the shortest, then larger screens.
  for (const [width, height] of [
    [390, 900],
    [1024, 768],
    [1280, 720],
    [1366, 650],
    [1440, 790],
    [1536, 730],
    [1024, 900],
    [1440, 900],
    [1920, 900],
    [2560, 900],
    [3440, 900],
    [2560, 1440],
  ] as const) {
    test(`the line rests on the footer at the bottom of a ${width}x${height} window`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height })
      await page.goto('/inexistant/')
      expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(height)
      const { y, height: footerHeight } = await box(page.getByRole('contentinfo'))
      expect(y + footerHeight).toBe(height)
      const line = await box(page.locator('[data-arrival]'))
      expect(line.y + line.height).toBe(y)
    })
  }
})

for (const [width, stacked] of [
  [390, true],
  [1440, false],
] as const) {
  test(`the legal contact email ${stacked ? 'sits under' : 'lines up with'} its label at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/mentions-legales/')
    const field = page.locator('dt', { hasText: 'Contact' }).locator('..')
    const other = page.locator('dt', { hasText: 'SIREN' }).locator('..')
    const link = field.getByRole('link')
    const textTop = (locator: typeof link) =>
      locator.evaluate((element) => {
        const range = document.createRange()
        range.selectNodeContents(element)
        return range.getClientRects()[0]!.top
      })
    const label = field.locator('dt')
    expect(Math.sign((await textTop(link)) - (await textTop(label)))).toBe(Number(stacked))
    expect((await box(field)).height).toBe((await box(other)).height)
    // The tap target still reaches 44 px around the link.
    const { x, y, width: w, height: h } = await box(link)
    for (const dy of [-(44 - h) / 2, h + (44 - h) / 2 - 1]) {
      expect(
        await page.evaluate(
          ([px, py]) => document.elementFromPoint(px!, py!)?.closest('a')?.href ?? '',
          [x + w / 2, y + dy],
        ),
      ).toMatch(/^mailto:/)
    }
  })
}

test('/404 is noindex too', async ({ page }) => {
  await page.goto('/404')
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex')
})

test.describe('captured', () => {
  test.use({ reducedMotion: 'reduce' })

  for (const [name, path, notFound] of [
    ['logiciel-metier', '/logiciel-metier/', false],
    ['developpeur-startup', '/developpeur-startup/', false],
    ['colophon', '/colophon/', false],
    ['mentions', '/mentions-legales/', false],
    ['404', '/inexistant/', true],
    ['banniere', '/banniere/', false],
  ] as const) {
    test.describe(name, () => {
      test.use({ notFound })

      for (const scheme of ['light', 'dark'] as const) {
        for (const width of [390, 1440]) {
          test(`no axe violation in ${scheme} at ${width}px`, async ({ page, makeAxeBuilder }) => {
            await page.emulateMedia({ colorScheme: scheme })
            await page.setViewportSize({ width, height: 900 })
            await page.goto(path)
            expect((await makeAxeBuilder().analyze()).violations).toEqual([])
            await captureFullPage(page, `${name}-${scheme}-${width}`)
          })
        }
      }
    })
  }
})
