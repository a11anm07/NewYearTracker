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
