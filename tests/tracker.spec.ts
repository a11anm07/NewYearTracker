import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-31T15:36:12Z'))
  await page.goto('/')
})

test('follows the next arrival, browses in either direction and returns live', async ({ page }) => {
  const title = page.getByRole('heading', { level: 1 })
  await expect(title).toContainText('Perth')
  await expect(page.locator('.timeline-top button')).toHaveCount(0)
  await expect(page.getByRole('timer')).toHaveAccessibleName('00:23:48')
  await page.getByRole('button', { name: 'Next midnight' }).click()
  await expect(title).toContainText('Bangkok')
  await page.getByRole('button', { name: 'Previous midnight' }).click()
  await expect(title).toContainText('Perth')
  await expect(page.locator('.timeline-top button')).toHaveCount(0)
  await page.getByRole('button', { name: 'Previous midnight' }).click()
  await expect(title).toContainText('Eucla')
  await page.getByRole('button', { name: 'Back to live' }).click()
  await expect(title).toContainText('Perth')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
})

test('search is reversible and can open a specific regional midnight', async ({ page }) => {
  await page.getByRole('button', { name: 'Countries', exact: true }).click()
  const field = page.getByRole('searchbox')
  await field.fill('unfindable')
  await expect(page.getByText('No matches')).toBeVisible()
  await field.fill('new zealand')
  await expect(page.getByText('10:15', { exact: true })).toBeVisible()
  await expect(page.getByText('11:00', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: /Chatham Islands/ }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Chatham Islands')
})

test('midnight arrival and automatic advancement', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-31T16:00:00Z'))
  await expect(page.getByText('Happy New Year!', { exact: true })).toBeVisible()
  await page.clock.setFixedTime(new Date('2026-12-31T16:01:00Z'))
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Bangkok')
})

test('selects the city that matched in a multi-city zone', async ({ page }) => {
  await page.getByRole('button', { name: 'Countries', exact: true }).click()
  await page.getByRole('searchbox').fill('Detroit')
  await page.locator('.place-row').click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Detroit')
  await expect(page.locator('.stop[aria-current]')).toContainText('Detroit')
})

test('country search bar stays above scrolled rows with a blurred top backdrop', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Countries', exact: true }).click()
  const bar = page.locator('.filters-bar')
  await expect(bar).not.toHaveClass(/\bstuck\b/)

  await page.evaluate(() => window.scrollTo(0, 420))
  await expect(bar).toHaveClass(/\bstuck\b/)

  const state = await page.evaluate(() => {
    const barEl = document.querySelector('.filters-bar')!
    const searchEl = document.querySelector('.search')!
    const orderEl = document.querySelector('.order')!
    const searchRect = searchEl.getBoundingClientRect()
    const orderRect = orderEl.getBoundingClientRect()
    const searchHit = document.elementFromPoint(
      searchRect.left + searchRect.width / 2,
      searchRect.top + searchRect.height / 2,
    )
    const orderHit = document.elementFromPoint(
      orderRect.left + orderRect.width / 2,
      orderRect.top + orderRect.height / 2,
    )
    const style = getComputedStyle(barEl)
    return {
      barTop: barEl.getBoundingClientRect().top,
      barWidth: barEl.getBoundingClientRect().width,
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      backdropFilter: style.backdropFilter,
      searchOnTop: Boolean(searchHit?.closest('.search')),
      orderOnTop: Boolean(orderHit?.closest('.order')),
    }
  })

  expect(state.barTop).toBeCloseTo(0, 0)
  expect(state.barWidth).toBeCloseTo(state.innerWidth, 0)
  expect(state.scrollWidth).toBeLessThanOrEqual(state.innerWidth)
  expect(state.backdropFilter).toContain('blur(')
  expect(state.searchOnTop).toBe(true)
  expect(state.orderOnTop).toBe(true)

  await page.evaluate(() => window.scrollTo(0, 0))
  await expect(bar).not.toHaveClass(/\bstuck\b/)
})

test('changes the display zone and restores the local zone', async ({ page }) => {
  const zone = page.getByRole('button', { name: /Display time zone/ })
  await expect(zone.getByText('15:36')).toBeVisible()
  await zone.click()
  await page.getByPlaceholder('Search time zones').fill('tokyo')
  await page.getByRole('button', { name: 'Asia/Tokyo' }).click()
  await expect(zone.getByText('00:36')).toBeVisible()
  await expect(page.locator('.timeline-top')).toContainText('1 Jan')
  await expect(page.locator('.stop[aria-current]')).toContainText('01:00')
  await zone.click()
  await page.getByRole('button', { name: /Local time/ }).click()
  await expect(page.locator('.stop[aria-current]')).toContainText('16:00')
})

test('keyboard navigation can reach both ends of the timeline', async ({ page }) => {
  await page.locator('.stop[aria-current]').focus()
  await page.keyboard.press('Home')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Kiritimati')
  await page.keyboard.press('End')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Baker and Howland')
  await expect(page.getByRole('button', { name: 'Next midnight' })).toBeDisabled()
})

test('drag or touch-swipe changes the selected midnight', async ({ page }, testInfo) => {
  const box = (await page.locator('.rail').boundingBox())!
  const x = box.x + box.width * 0.71,
    y = box.y + 55
  if (testInfo.project.name === 'phone') {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    for (let i = 1; i <= 8; i++) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: x - i * 14, y }],
      })
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  } else {
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x - 160, y, { steps: 8 })
    await page.mouse.up()
  }
  await expect(page.getByRole('heading', { level: 1 })).not.toContainText('Perth')
  await expect(page.getByRole('button', { name: 'Back to live' })).toBeVisible()
})

test('the landscape moves between stops, tracks the hand, then snaps to the rail', async ({
  page,
}, info) => {
  const map = page.getByRole('slider', { name: /World map/ })
  const box = (await map.boundingBox())!
  const x = box.x + box.width * 0.4,
    y = box.y + box.height * 0.72
  const strip = page.locator('.rail')
  const selected = page.locator('.stop[aria-current]')
  const stride = (await selected.boundingBox())!.width
  const left = () => page.locator('.globe').evaluate((el) => el.getBoundingClientRect().x)
  const globeY = () => page.locator('.globe').evaluate((el) => el.getBoundingClientRect().y)
  const before = await left()
  const initialY = await globeY()
  const timerY = (await page.getByRole('timer').boundingBox())!.y
  const touch = info.project.name === 'phone' ? await page.context().newCDPSession(page) : null
  if (touch)
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  else {
    await page.mouse.move(x, y)
    await page.mouse.down()
  }
  async function move(dx: number) {
    if (touch)
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: x + dx, y }],
      })
    else await page.mouse.move(x + dx, y, { steps: 4 })
  }
  await move(stride * 0.36)
  await expect.poll(left).toBeGreaterThan(before + 3)
  expect(await globeY()).toBeCloseTo(initialY, 1)
  await expect(selected).toContainText('Perth')
  await move(stride * 1.2)
  await expect(selected).toContainText('Bangkok')
  await expect(map).toHaveAttribute('aria-valuetext', /Bangkok/)
  await expect(page.locator('.map-marker')).toHaveText('Bangkok')
  expect(await globeY()).toBeCloseTo(initialY, 1)
  expect((await page.getByRole('timer').boundingBox())!.y).toBeCloseTo(timerY, 0)
  if (touch) await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  else await page.mouse.up()
  await expect
    .poll(async () => Math.abs((await strip.evaluate((el) => el.scrollLeft)) / stride - 11))
    .toBeLessThan(0.02)
  await page.getByRole('button', { name: 'Back to live' }).click()
  await expect.poll(left).toBeCloseTo(before, 0)
  await expect(page.locator('.map-marker')).toHaveText('Perth')
})

test('the overview fits the northern and southern stops without shifting vertically', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const atlas = (await page.locator('.atlas').boundingBox())!
  const globe = page.locator('.globe')
  const initialY = (await globe.boundingBox())!.y
  for (const city of ['Chatham Islands', 'Nuuk', 'Buenos Aires', 'St. John’s']) {
    const stop = page.getByRole('button', { name: new RegExp('^' + city + ',') })
    await stop.evaluate((button: HTMLButtonElement) => button.click())
    await expect(page.locator('.map-marker')).toHaveText(city)
    expect((await globe.boundingBox())!.y).toBeCloseTo(initialY, 1)
    for (const selector of ['.map-marker', '.map-marker span']) {
      const box = (await page.locator(selector).boundingBox())!
      expect(box.y).toBeGreaterThan(atlas.y + atlas.height * 0.1)
      expect(box.y + box.height).toBeLessThan(atlas.y + atlas.height * 0.9)
    }
  }
})

test('horizontal trackpad movement accumulates and the map supports keyboard navigation', async ({
  page,
}) => {
  const map = page.getByRole('slider')
  await map.hover()
  for (let i = 0; i < 6; i++) await page.mouse.wheel(15, 0)
  await expect(page.locator('.map-marker')).toHaveText('Bangkok')
  await map.focus()
  await map.press('Home')
  await expect(page.locator('.map-marker')).toHaveText('Kiritimati')
  await map.press('ArrowRight')
  await expect(page.locator('.map-marker')).toHaveText('Chatham Islands')
  await map.press('End')
  await expect(page.locator('.map-marker')).toHaveText('Baker and Howland Islands')
  await map.press('ArrowRight')
  await expect(page.getByRole('button', { name: 'Next midnight' })).toBeDisabled()
})

test('search target lands on the map and keyboard navigation stays in sync', async ({ page }) => {
  await page.getByRole('button', { name: 'Countries', exact: true }).click()
  await page.getByRole('searchbox').fill('Detroit')
  await page.locator('.place-row').click()
  await expect(page.locator('.map-marker')).toHaveText('Detroit')
  await page.getByRole('slider').press('ArrowRight')
  await expect(page.locator('.map-marker')).toHaveText('Chicago')
})

test('a narrow startup viewport recovers to the selected location on resize', async ({ page }) => {
  const size = page.viewportSize()!
  await page.setViewportSize({ width: 1, height: 500 })
  await page.reload()
  await page.locator('.map-marker').waitFor({ state: 'attached' })
  await page.setViewportSize(size)
  await expect
    .poll(async () => {
      const pin = await page.locator('.map-marker').boundingBox()
      return pin ? (pin.x + pin.width / 2) / size.width : 0
    })
    .toBeCloseTo(size.width > 740 ? 0.71 : 0.5, 1)
  await expect(page.locator('.map-marker')).toHaveText('Perth')
})

test('zoom reveals cities and pan preserves midnight until reset', async ({ page }) => {
  const plus = page.getByRole('button', { name: 'Zoom in' })
  const minus = page.getByRole('button', { name: 'Zoom out' })
  const reset = page.getByRole('button', { name: 'Reset map' })
  const atlas = page.locator('.atlas')
  await expect(minus).toBeDisabled()
  await plus.click()
  await expect(atlas).toHaveAttribute('data-zoom', '2.00')
  await expect(page.locator('.detail-city').first()).toBeVisible()
  await plus.click()
  await expect(atlas).toHaveAttribute('data-zoom', '4.00')
  await expect(page.locator('.detail-city').filter({ hasText: 'Kalgoorlie' })).toBeVisible()
  const marker = page.locator('.map-marker')
  const box = (await atlas.boundingBox())!
  const x = box.x + box.width * 0.6,
    y = box.y + box.height * 0.53
  await expect
    .poll(async () => Math.abs((await marker.boundingBox())!.y - (box.y + box.height * 0.54 - 6.5)))
    .toBeLessThan(1)
  const old = (await marker.boundingBox())!
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 78, y - 52, { steps: 8 })
  await page.mouse.up()
  await expect.poll(async () => (await marker.boundingBox())!.x).toBeGreaterThan(old.x + 65)
  await expect.poll(async () => (await marker.boundingBox())!.y).toBeLessThan(old.y - 40)
  await expect(page.locator('.stop[aria-current]')).toContainText('Perth')
  await minus.click()
  await expect(atlas).toHaveAttribute('data-zoom', '2.00')
  await reset.click()
  await expect(plus).toBeEnabled()
  await expect(minus).toBeDisabled()
  await expect(page.locator('.detail-city')).toHaveCount(0)
  await page.getByRole('button', { name: 'Next midnight' }).click()
  await expect(page.locator('.map-marker')).toHaveText('Bangkok')
})

test('vertical wheel scrolls the page over the map without zooming', async ({ page }) => {
  const atlas = page.locator('.atlas')
  const box = (await atlas.boundingBox())!
  const x = box.x + box.width * 0.72
  const y = box.y + box.height * 0.5

  await page.mouse.move(x, y)
  await page.mouse.wheel(0, 200)
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
  await expect(atlas).toHaveAttribute('data-zoom', '1.00')

  await page.mouse.wheel(0, -200)
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
  await expect(atlas).toHaveAttribute('data-zoom', '1.00')

  await page.getByRole('button', { name: 'Zoom in' }).click()
  await expect(atlas).toHaveAttribute('data-zoom', '2.00')

  await page.mouse.move(x, y)
  await page.mouse.wheel(0, 200)
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
  await expect(atlas).toHaveAttribute('data-zoom', '2.00')

  await page.mouse.wheel(0, -200)
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
  await expect(atlas).toHaveAttribute('data-zoom', '2.00')
})

test('modifier wheel and keyboard zoom respect limits and return to overview on a new stop', async ({
  page,
}) => {
  const map = page.getByRole('slider')
  const box = (await page.locator('.atlas').boundingBox())!
  await page.mouse.move(box.x + box.width * 0.72, box.y + box.height * 0.5)
  await page.keyboard.down('Meta')
  await page.mouse.wheel(0, -160)
  await page.keyboard.up('Meta')
  await expect(page.locator('.detail-city').first()).toBeVisible()
  await map.press('0')
  await expect(page.locator('.atlas')).toHaveAttribute('data-zoom', '1.00')
  for (let i = 0; i < 5; i++) await map.press('=')
  await expect(page.getByRole('button', { name: 'Zoom in' })).toBeDisabled()
  await map.press('-')
  await expect(page.getByRole('button', { name: 'Zoom in' })).toBeEnabled()
  await map.press('ArrowRight')
  await expect(page.locator('.atlas')).toHaveAttribute('data-zoom', '1.00')
  await expect(page.locator('.stop[aria-current]')).toContainText('Bangkok')
})

test('pinch zoom keeps the selected city', async ({ page }, info) => {
  if (info.project.name === 'desktop') {
    const box = (await page.locator('.atlas').boundingBox())!
    await page.mouse.move(box.x + box.width * 0.72, box.y + box.height * 0.5)
    await page.keyboard.down('Control')
    await page.mouse.wheel(0, -65)
    await page.keyboard.up('Control')
    await expect(page.locator('.detail-city').first()).toBeVisible()
    await expect(page.locator('.stop[aria-current]')).toContainText('Perth')
    return
  }
  const cdp = await page.context().newCDPSession(page)
  const box = (await page.locator('.atlas').boundingBox())!
  const y = box.y + box.height / 2
  const dispatch = (type: 'touchStart' | 'touchMove' | 'touchEnd', xs: number[]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: xs.map((x, id) => ({ x, y, id })) })
  await dispatch('touchStart', [150, 220])
  for (let n = 1; n <= 5; n++) await dispatch('touchMove', [150 - 14 * n, 220 + 14 * n])
  await dispatch('touchEnd', [])
  await expect(page.locator('.detail-city').first()).toBeVisible()
  await expect(page.locator('.atlas')).toHaveAttribute('data-zoom', '3.00')
  await dispatch('touchStart', [160])
  for (let n = 1; n <= 6; n++) await dispatch('touchMove', [160 + 12 * n])
  await dispatch('touchEnd', [])
  await expect
    .poll(async () => (await page.locator('.map-marker').boundingBox())!.x)
    .toBeGreaterThan(240)
  await expect(page.locator('.stop[aria-current]')).toContainText('Perth')
})

test('camera eases into zoom and honours reduced motion', async ({ page }) => {
  const globe = page.locator('.globe')
  const sample = () =>
    globe.evaluate(async (el) => {
      const initial = el.getBoundingClientRect().width
      const button = document.querySelector<HTMLButtonElement>('button[aria-label="Zoom in"]')!
      button.click()
      const frames: number[] = []
      for (let i = 0; i < 40; i++) {
        await new Promise(requestAnimationFrame)
        const ratio = el.getBoundingClientRect().width / initial
        if (ratio > 1.0001) frames.push(ratio)
        if (ratio >= 1.995) break
      }
      return frames
    })
  const frames = await sample()
  expect(frames.length).toBeGreaterThan(2)
  expect(frames[0]).toBeLessThan(1.8)
  expect(frames.at(-1)).toBeCloseTo(2, 2)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.getByRole('button', { name: 'Reset map' }).click()
  const instant = await sample()
  expect(instant).toHaveLength(1)
  expect(instant[0]).toBeCloseTo(2, 2)
})

test('saved towns alert once at their New Year across views and reloads', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'Notification', {
      value: class {
        static permission = 'granted'
        static async requestPermission() {
          return this.permission
        }
        constructor(title: string) {
          document.body.append(
            Object.assign(document.createElement('output'), { textContent: title }),
          )
        }
      },
    })
  })
  await page.reload()
  await page.getByRole('button', { name: 'Countries', exact: true }).click()
  const favorites = page.getByRole('button', { name: 'Favorites', exact: true })
  const field = page.getByRole('searchbox')
  await field.fill('Perth')
  await page.locator('.country-entry .favorite-star').click()
  await field.fill('Mandurah Australia')
  await page.getByRole('button', { name: 'Add Mandurah to favorites' }).click()
  await field.fill('My village')
  await page.getByText(/Add it manually/).click()
  await page.getByLabel('Town time zone').selectOption('Australia/Perth')
  await page.getByText('Save town').click()
  await favorites.click()
  await expect(page.getByRole('searchbox')).toHaveCount(0)
  await page.getByRole('button', { name: 'Remove Perth from favorites' }).click()
  await page.getByText('Enable alerts').click()
  await expect(page.getByText('Alerts on')).toBeVisible()
  await page.reload()
  await favorites.click()
  await expect(page.locator('.place-row')).toHaveCount(2)
  await page.getByRole('button', { name: /Display time zone/ }).click()
  await page.getByPlaceholder('Search time zones').fill('tokyo')
  await page.getByRole('button', { name: 'Asia/Tokyo' }).click()
  await expect(page.locator('.place-time strong')).toHaveText(['01:00', '01:00'])
  await page.getByRole('button', { name: 'Timeline', exact: true }).click()
  await page.clock.setFixedTime(new Date('2026-12-31T16:00:01Z'))
  await expect(page.locator('output')).toHaveText([
    'Happy New Year, Mandurah!',
    'Happy New Year, My village!',
  ])
  await page.clock.setFixedTime(new Date('2026-12-31T16:01:01Z'))
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Bangkok')
  await expect(page.locator('output')).toHaveCount(2)
})

test('country stars toggle independently of opening a regional midnight', async ({ page }) => {
  await page.getByRole('button', { name: 'Countries', exact: true }).click()
  await page.getByRole('searchbox').fill('New Zealand')
  const stars = page.locator('.country-entry .favorite-star')
  await expect(stars).toHaveCount(2)
  await stars.first().click()
  await expect(stars.first()).toHaveAttribute('aria-pressed', 'true')
  await expect(stars.last()).toHaveAttribute('aria-pressed', 'false')
  await stars.last().click()
  await stars.first().click()
  await page.getByRole('button', { name: 'Favorites', exact: true }).click()
  await expect(page.locator('.place-row')).toHaveCount(1)
  await expect(page.locator('.place-row')).toContainText('Auckland')
})

test('country sort dropdown has rounded options and supports pointer and keyboard selection', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Countries', exact: true }).click()
  const sort = page.getByRole('button', { name: /^Sort countries/ })
  await sort.focus()
  const wrapper = page.locator('.order')
  await expect(sort).toHaveCSS('outline-style', 'none')
  await expect(wrapper).toHaveCSS('border-radius', '6px')
  await expect(wrapper).toHaveCSS('outline-style', 'solid')
  await expect(wrapper).toHaveCSS('border-top-color', 'rgb(255, 187, 85)')

  const menu = page.getByRole('menu', { name: 'Sort countries' })
  const alphabetical = menu.getByRole('menuitemradio', { name: 'A–Z' })
  const chronological = menu.getByRole('menuitemradio', { name: 'Time' })
  const firstCountry = page.locator('.country-entry strong').first()
  await expect(firstCountry).toHaveText('Afghanistan')
  await sort.click()
  await expect(menu).toHaveCSS('border-radius', '10px')
  await expect(alphabetical).toHaveCSS('border-radius', '6px')
  await expect(chronological).toHaveCSS('border-radius', '6px')
  await chronological.click()
  await expect(menu).toBeHidden()
  await expect(firstCountry).toHaveText('Kiribati')

  await sort.press('Enter')
  await expect(chronological).toBeFocused()
  await chronological.press('ArrowUp')
  await expect(alphabetical).toBeFocused()
  await alphabetical.press('Enter')
  await expect(firstCountry).toHaveText('Afghanistan')
  await expect(sort).toBeFocused()
  await sort.press('ArrowDown')
  await alphabetical.press('Escape')
  await expect(menu).toBeHidden()
  await expect(sort).toBeFocused()
})
