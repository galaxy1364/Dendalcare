/**
 * MinaDental REG-PREPUSH-001 (REG-046 & REG-047) — Deterministic Real-Browser Regression Suite
 * Runs across Chromium and WebKit with retries=0:
 * 1. Unauthorized initial route & hash navigation survive paired/duplicate popstate+hashchange events until explicit dismissal or distinct authorized route
 * 2. Complete URL & window.history.state PHI sanitization on boot and live hashchange ingress
 * 3. Real V1/V2 Appointments pilot toggle preserves identical fail-closed DataStateContract & zero impact on unrelated routes
 * 4. Strict 320px narrow-viewport geometry & WebKit stability check (zero console/page crashes, zero overflow)
 */
import { test, expect } from '@playwright/test';

test.describe('REG-PREPUSH-001 — Navigation Race, PHI Privacy & V1/V2 Pilot Acceptance', () => {
  test('1. Unauthorized initial #/finance & duplicate popstate/hashchange events preserve deniedRouteNotice without timers', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    await page.setViewportSize({ width: 390, height: 844 });
    // Direct unauthorized initial boot on #/finance
    await page.goto('/#/finance?query=09123456789', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__minaAppMounted === true, null, { timeout: 12_000 });

    const deniedBanner = page.getByText('دسترسی نقش فعلی به بخش «finance» محدود شده است.');
    await expect(deniedBanner).toBeVisible();

    // Verify URL & history.state immediately scrubbed to dashboard (#/) with zero PHI
    const afterBoot = await page.evaluate(() => ({
      hash: window.location.hash,
      state: window.history.state,
    }));
    expect(afterBoot.hash).toBe('#/');
    expect(JSON.stringify(afterBoot.state)).not.toContain('09123456789');
    expect(JSON.stringify(afterBoot.state)).not.toContain('query');

    // Dispatch duplicate hashchange & popstate echo events (both orders) — notice MUST survive
    await page.evaluate(() => {
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }));
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    await expect(deniedBanner).toBeVisible();

    // Navigate via distinct authorized hash route (#/appointments) -> notice MUST clear
    await page.evaluate(() => {
      window.location.hash = '#/appointments';
    });
    await expect(page.getByTestId('appointments_ui_version_toggle')).toBeVisible();
    await expect(deniedBanner).toHaveCount(0);

    // Now trigger unauthorized hash navigation to #/finance again -> notice MUST appear and survive
    await page.evaluate(() => {
      window.location.hash = '#/finance';
    });
    await expect(deniedBanner).toBeVisible();
    await page.evaluate(() => {
      window.dispatchEvent(new PopStateEvent('popstate', { state: { minadental: true, route: 'dashboard', params: {}, depth: 0 } }));
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    await expect(deniedBanner).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test('2. URL & window.history.state scrub raw query, Persian phones, National IDs & unallowlisted filters on ingress', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/#/patients?query=09123456789&f_phone=09123456789&f_status=active&subTab=invalid_tab&recordId=0012345678', {
      waitUntil: 'domcontentloaded',
    });
    await page.waitForFunction(() => window.__minaAppMounted === true, null, { timeout: 12_000 });

    const bootState = await page.evaluate(() => ({
      hash: window.location.hash,
      stateStr: JSON.stringify(window.history.state ?? {}),
    }));
    expect(bootState.hash).toBe('#/patients?f_status=active');
    expect(bootState.stateStr).not.toContain('09123456789');
    expect(bootState.stateStr).not.toContain('0012345678');
    expect(bootState.stateStr).not.toContain('query');
    expect(bootState.stateStr).not.toContain('invalid_tab');

    // In-app hashchange with synthetic PHI must also scrub immediately
    await page.evaluate(() => {
      window.location.hash = '#/appointments?query=علی%20رضایی&f_status=confirmed&f_phone=09121112222';
    });
    await page.waitForFunction(() => window.location.hash === '#/appointments?f_status=confirmed', null, { timeout: 8_000 });

    const navState = await page.evaluate(() => ({
      hash: window.location.hash,
      stateStr: JSON.stringify(window.history.state ?? {}),
    }));
    expect(navState.hash).toBe('#/appointments?f_status=confirmed');
    expect(navState.stateStr).not.toContain('09121112222');
    expect(navState.stateStr).not.toContain('query');
    expect(pageErrors).toEqual([]);
  });

  test('3. Real Appointments V1 <-> V2 Pilot shares fail-closed DataStateContract & keeps unrelated routes unaffected', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/#/appointments', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__minaAppMounted === true, null, { timeout: 12_000 });

    const toggle = page.getByTestId('appointments_ui_version_toggle');
    await expect(toggle).toBeVisible();
    await expect(page.locator('[data-appointments-ui-version="v1"]')).toBeVisible();

    await toggle.click();
    await expect(page.getByTestId('appointments_v2_pilot_surface')).toBeVisible();
    await expect(page.locator('[data-appointments-ui-version="v2"]')).toBeVisible();
    // Unauthenticated KPI MUST fail closed with '—', never false '۰'
    await expect(page.getByTestId('appointments_v2_kpi_today')).toHaveText('—');

    const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(mobileOverflow).toBeLessThanOrEqual(1);

    // Desktop 1440px check
    await page.setViewportSize({ width: 1440, height: 900 });
    const desktopOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(desktopOverflow).toBeLessThanOrEqual(1);

    // Instant reversible switch back to V1
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByTestId('appointments_v2_switch_to_v1').click();
    await expect(page.locator('[data-appointments-ui-version="v1"]')).toBeVisible();

    // Unrelated route (#/calendar) unaffected
    await page.goto('/#/calendar', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__minaAppMounted === true, null, { timeout: 12_000 });
    const calOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(calOverflow).toBeLessThanOrEqual(1);
    expect(pageErrors).toEqual([]);
  });

  test('4. Narrow 320px viewport geometry stability & zero page/console crashes', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    await page.setViewportSize({ width: 320, height: 740 });
    await page.goto('/#/', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__minaAppMounted === true, null, { timeout: 12_000 });

    const metrics = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      dir: document.documentElement.getAttribute('dir'),
      hasMain: Boolean(document.querySelector('main')),
    }));
    expect(metrics.dir).toBe('rtl');
    expect(metrics.hasMain).toBe(true);
    expect(metrics.overflow).toBeLessThanOrEqual(1);
    expect(pageErrors).toEqual([]);
  });
});
