import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-31T15:36:12Z'))
  await page.goto('/')
})

test('follows the next arrival, browses in either direction and returns live', async ({ page }) => {
  const title = page.getByRole('heading', { level: 1 })
  await expect(title).toContainText('Perth')
  await expect(page.getByRole('timer')).toHaveAccessibleName('00:23:48')
  await page.getByRole('button', { name: 'Next midnight' }).click()
  await expect(title).toContainText('Bangkok')
  await page.getByRole('button', { name: 'Previous midnight' }).click()
  await expect(title).toContainText('Perth')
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

test('changes the display zone and restores the local zone', async ({ page }) => {
  const zone = page.getByRole('button', { name: /Display time zone/ })
  await zone.click()
  await page.getByPlaceholder('Search time zones').fill('tokyo')
  await page.getByRole('button', { name: 'Asia/Tokyo' }).click()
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
  const before = await left()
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
  await expect(selected).toContainText('Perth')
  await move(stride * 1.2)
  await expect(selected).toContainText('Bangkok')
  await expect(map).toHaveAttribute('aria-valuetext', /Bangkok/)
  await expect(page.locator('.map-marker')).toHaveText('Bangkok')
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
