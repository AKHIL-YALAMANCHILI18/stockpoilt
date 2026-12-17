import { expect, test } from '@playwright/test'

const VIEWPORTS = [
  { name: 'desktop-1440', width: 1440, height: 900 },
  { name: 'laptop-1024', width: 1024, height: 768 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'mobile-390', width: 390, height: 844 },
]

const SCREENSHOT_DIR =
  'C:/Users/akhil/.gemini/antigravity/brain/6e19adef-ba02-4b31-85a1-794b44993475/scratch'

for (const vp of VIEWPORTS) {
  test(`renders login & checks responsiveness without horizontal overflow at ${vp.name}`, async ({
    page,
  }) => {
    const errors: string[] = []
    page.on('pageerror', (err) => errors.push(err.message))

    await page.setViewportSize({ width: vp.width, height: vp.height })
    await page.goto('/login')

    await expect(page.getByRole('heading', { name: 'Employee Sign In' })).toBeVisible()
    await expect(page.getByText('Supabase environment not configured')).toHaveCount(0)
    await expect(page.getByLabel('Work Email')).toBeVisible()
    await expect(page.getByLabel('Password')).toBeVisible()

    await page.getByRole('button', { name: 'Manager' }).click()
    await expect(page.getByLabel('Work Email')).toHaveValue('manager@stockpilot.demo')

    if (vp.name === 'desktop-1440') {
      await page.screenshot({ path: `${SCREENSHOT_DIR}/login-1440.png`, fullPage: true })
    }

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    )
    expect(overflow).toBe(false)
    expect(errors).toEqual([])
  })
}

test('authenticated manager navigates Dashboard, Inventory, Orders, Restocking, Expiry & Reports', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/login')
  await page.getByRole('button', { name: 'Manager' }).click()
  await page.getByRole('button', { name: 'Sign In' }).click()

  await expect(page.getByRole('heading', { name: 'Operations Dashboard' })).toBeVisible({
    timeout: 15_000,
  })
  await expect(page.getByText('Today\'s Sold Units')).toBeVisible({ timeout: 10_000 })
  await page.waitForTimeout(1200)
  await page.screenshot({ path: `${SCREENSHOT_DIR}/dashboard-1440.png` })

  // Inventory
  await page.goto('/inventory')
  await expect(page.getByRole('heading', { name: 'Store Stock & Batch Inventory' })).toBeVisible()
  await expect(page.getByText('Fresh Toned Milk (1L)')).toBeVisible({ timeout: 10_000 })
  await page.screenshot({ path: `${SCREENSHOT_DIR}/inventory-1440.png` })

  // Orders
  await page.goto('/orders')
  await expect(page.getByRole('heading', { name: 'Incoming Orders' })).toBeVisible()
  await expect(page.getByText('ORD-SEED-1004')).toBeVisible({ timeout: 10_000 })
  await page.screenshot({ path: `${SCREENSHOT_DIR}/orders-1440.png` })

  // Restocking
  await page.goto('/restocking')
  await expect(page.getByRole('heading', { name: 'Restocking & Goods Receiving' })).toBeVisible()

  // Expiry & Waste
  await page.goto('/expiry-waste')
  await expect(page.getByRole('heading', { name: 'Expiry & Wastage Management' })).toBeVisible()

  // Reports
  await page.goto('/reports')
  await expect(page.getByRole('heading', { name: 'Daily Reports & Analytics' })).toBeVisible()
  await expect(page.getByText('Units Sold')).toBeVisible({ timeout: 10_000 })
  await page.screenshot({ path: `${SCREENSHOT_DIR}/reports-1440.png` })

  // Mobile check on authenticated dashboard
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Operations Dashboard' })).toBeVisible()
  const mobileOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth
  )
  expect(mobileOverflow).toBe(false)
  await page.screenshot({ path: `${SCREENSHOT_DIR}/dashboard-390.png` })

  expect(errors).toEqual([])
})
