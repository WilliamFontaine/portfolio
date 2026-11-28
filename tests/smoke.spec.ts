import { expect, test } from './fixtures'

test('home serves the French document with a CSP meta tag', async ({ page }) => {
  const response = await page.goto('/')
  expect(response?.status()).toBe(200)
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr')
  await expect(page.locator('meta[http-equiv="content-security-policy"]')).toHaveAttribute(
    'content',
    /default-src 'self'/,
  )
})

// Astro renders a <script> where it is declared, and its compiler lets one through after </html>.
for (const path of ['/', '/colophon/']) {
  test(`${path} ends with </html>`, async ({ request }) => {
    const response = await request.get(path)
    expect(response.status()).toBe(200)
    const html = (await response.text()).trimEnd()
    expect(html.slice(html.lastIndexOf('</body>'))).toBe('</body></html>')
  })
}

// Every mail already sent shows these images by their URL.
for (const name of ['portrait', 'ligne-des-puys']) {
  test(`the mail signature's ${name} image stays served`, async ({ request }) => {
    const response = await request.get(`/signature/${name}.png`)
    expect(response.status()).toBe(200)
    expect(response.headers()['content-type']).toBe('image/png')
  })
}

test.describe('unknown path', () => {
  test.use({ notFound: true })

  test('answers 404 with the 404 page', async ({ page }) => {
    const response = await page.goto('/inexistant/')
    expect(response?.status()).toBe(404)
    await expect(page).toHaveTitle('Page introuvable · William Fontaine')
  })
})
