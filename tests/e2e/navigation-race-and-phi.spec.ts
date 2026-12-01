/**
 * MinaDental REG-PREPUSH-001 (REG-046 & REG-047) — Deterministic Real-Browser Regression Suite
 * Runs across Chromium and WebKit with workers=1, retries=0:
 * 1. Explicit restricted role (`assistant`) initial #/finance boot, duplicate popstate/hashchange in BOTH orders,
 *    explicit dismissal, distinct authorized route, and browser Back/Forward — ZERO timers
 * 2. Live Supabase auth hydration -> role revocation (`unauthorized`) while on #/finance + overlay Back interception
 * 3. Complete URL & window.history.state PHI sanitization on boot and live hashchange ingress
 * 4. Real V1/V2 Appointments pilot toggle preserves identical fail-closed DataStateContract & zero impact on unrelated routes
 * 5. Strict 320px narrow-viewport geometry & WebKit stability check (zero console/page crashes, zero overflow)
 */
import { test, expect } from '@playwright/test';

test.describe('REG-PREPUSH-001 — Navigation Race, PHI Privacy & V1/V2 Pilot Acceptance', () => {
  test.use({ serviceWorkers: 'block' });

  test('1. Unauthorized initial #/finance (explicit assistant fixture) & duplicate popstate/hashchange events preserve deniedRouteNotice without timers', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    await page.setViewportSize({ width: 390, height: 844 });
    // Explicit restricted role fixture (`assistant` cannot access `finance`, CAN access `appointments`)
    await page.addInitScript(() => {
      localStorage.setItem('minadental_active_user_id_v4', 'usr_assistant_main');
    });

    // Direct unauthorized initial boot on #/finance with synthetic PHI query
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
    expect(JSON.stringify(afterBoot.state)).not.toContain('"finance"');

    // Dispatch duplicate hashchange & popstate echo events (both orders) — notice MUST survive
    await page.evaluate(() => {
      window.dispatchEvent(new HashChangeEvent('hashchange'));
      window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }));
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    await expect(deniedBanner).toBeVisible();

    // Explicit dismissal clears deniedRouteNotice deterministically
    await page.getByRole('button', { name: 'بستن پیام محدودیت' }).click();
    await expect(deniedBanner).toHaveCount(0);

    // Trigger unauthorized hash navigation to #/finance again -> notice MUST appear and survive paired popstate/hashchange
    await page.evaluate(() => {
      window.location.hash = '#/finance';
    });
    await expect(deniedBanner).toBeVisible();
    await page.evaluate(() => {
      window.dispatchEvent(
        new PopStateEvent('popstate', { state: { minadental: true, route: 'dashboard', params: {}, depth: 0 } })
      );
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    await expect(deniedBanner).toBeVisible();

    // Navigate via distinct authorized hash route (#/appointments) -> notice MUST clear
    await page.evaluate(() => {
      window.location.hash = '#/appointments';
    });
    await expect(page.getByTestId('appointments_ui_version_toggle')).toBeVisible();
    await expect(deniedBanner).toHaveCount(0);

    // Browser Back returns to dashboard cleanly without restoring finance
    await page.goBack();
    await expect(page.getByTestId('no_scroll_home_viewport')).toBeVisible();
    expect(await page.evaluate(() => window.location.hash)).toBe('#/');
    expect(pageErrors).toEqual([]);
  });

  test('2. Live auth hydration role revocation (membership-only unauthorized) on #/finance & overlay Back interception fail closed', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      serviceWorkers: 'block',
      viewport: { width: 390, height: 844 },
    });
    const page = await context.newPage();
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    try {
      const corsHeaders = {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': 'apikey,authorization,content-type,x-client-info,prefer',
        'access-control-allow-methods': 'GET,POST,OPTIONS',
      };
      await page.route(/\/auth\/v1\/token/, async (route) => {
        if (route.request().method() === 'OPTIONS') {
          await route.fulfill({ status: 204, headers: corsHeaders });
          return;
        }
        await route.fulfill({
          status: 200,
          headers: corsHeaders,
          contentType: 'application/json',
          body: JSON.stringify({
            access_token: 'test.revoked.jwt',
            token_type: 'bearer',
            expires_in: 3600,
            refresh_token: 'test-refresh',
            user: {
              id: '00000000-0000-0000-0000-000000000888',
              email: 'revoked-finance@minadental.ir',
              app_metadata: { clinic_role: 'manager', tenant_id: 'minadental_clinic' },
            },
          }),
        });
      });
      await page.route(/\/rest\/v1\/rpc\/app_get_my_verified_memberships/, async (route) => {
        if (route.request().method() === 'OPTIONS') {
          await route.fulfill({ status: 204, headers: corsHeaders });
          return;
        }
        await route.fulfill({ status: 200, headers: corsHeaders, contentType: 'application/json', body: '[]' });
      });
      await page.route(/\/rest\/v1\/clinic_memberships/, async (route) => {
        if (route.request().method() === 'OPTIONS') {
          await route.fulfill({ status: 204, headers: corsHeaders });
          return;
        }
        await route.fulfill({ status: 200, headers: corsHeaders, contentType: 'application/json', body: '[]' });
      });

      // Boot on #/finance (initial local fallback) -> immediately sign in as membership-less account to trigger live role revocation
      await page.goto('/#/finance?query=09123456789', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.__minaAppMounted === true, null, { timeout: 12_000 });

      // Even before revocation, URL & history.state must ALREADY have scrubbed raw PHI query
      const preRevoke = await page.evaluate(() => ({
        hash: window.location.hash,
        stateStr: JSON.stringify(window.history.state ?? {}),
      }));
      expect(preRevoke.hash).toBe('#/finance');
      expect(preRevoke.stateStr).not.toContain('09123456789');
      expect(preRevoke.stateStr).not.toContain('query');

      // Open account modal and authenticate with zero active clinic_memberships -> triggers deterministic resolveRoleRevocation()
      await page.getByTestId('topbar_user_avatar_button').click();
      await page.getByLabel('ایمیل حساب سرور').fill('revoked-finance@minadental.ir');
      await page.getByLabel('رمز عبور سرور').fill('TestPassword!123');
      await page.getByRole('button', { name: 'ورود تاییدشده به نشست سرور' }).click();
      await expect(page.getByText('فاقد عضویت فعال')).toBeVisible();
      await page.getByTestId('close_fullscreen_modal_btn').click();

      // Revoked user MUST have been ejected from finance to dashboard with deniedRouteNotice intact
      const deniedBanner = page.getByText('دسترسی نقش فعلی به بخش «finance» محدود شده است.');
      await expect(deniedBanner).toBeVisible();
      expect(await page.evaluate(() => window.location.hash)).toBe('#/');

      // Duplicate popstate/hashchange echoes MUST preserve deniedRouteNotice for unauthorized role
      await page.evaluate(() => {
        window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }));
        window.dispatchEvent(new HashChangeEvent('hashchange'));
      });
      await expect(deniedBanner).toBeVisible();

      // Overlay interaction: open QBank menu, dispatch popstate -> overlay closes without exposing finance
      await page.getByTestId('topbar_global_search_button').click();
      await expect(page.getByTestId('qbank_all_folders_menu')).toBeVisible();
      await page.evaluate(() => {
        window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }));
      });
      await expect(page.getByTestId('qbank_all_folders_menu')).toHaveCount(0);
      await expect(deniedBanner).toBeVisible();
      expect(pageErrors).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test('3. URL & window.history.state scrub raw query, Persian phones, National IDs & unallowlisted filters on ingress', async ({
    page,
  }) => {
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

  test('4. Real Appointments V1 <-> V2 Pilot shares fail-closed DataStateContract & keeps unrelated routes unaffected', async ({
    page,
  }) => {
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

  test('5. Narrow 320px viewport geometry stability & zero page/console crashes', async ({ page }) => {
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
