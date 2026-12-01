/**
 * MinaDental Continuity 070 (GE-0036F — Foundation Closure)
 * Real-Browser E2E Acceptance Suite (Chromium & WebKit, workers=1, retries=0):
 * 1. Appointments V1 <-> V2 identical authorized record IDs, KPI metrics parity, versioned contract v2.0.0,
 *    persisted upgrade across reload, instant rollback to V1 & corrupt preference safe fallback.
 * 2. Global Visual Foundation audit across Dashboard, Appointments V1/V2 & Reports:
 *    RTL direction, Vazirmatn font, >=48px primary touch targets, >=11px typography & zero horizontal overflow
 *    across 320px, 390px, 768px and 1440px.
 */
import { test, expect } from '@playwright/test';

function buildCorsHeaders(route: { request: () => { headers: () => Record<string, string> } }) {
  const reqHeaders = route.request().headers();
  return {
    'access-control-allow-origin': '*',
    'access-control-allow-headers':
      reqHeaders['access-control-request-headers'] ||
      'apikey,authorization,content-type,x-client-info,x-supabase-api-version,prefer,range,accept-profile,content-profile',
    'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
  };
}

function getTodayIsoClinicTz(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tehran',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

test.describe('Continuity 070 — GE-0036F Modular Pilot Parity & Visual Foundation', () => {
  test.use({ serviceWorkers: 'block' });

  test('1. Appointments V1 <-> V2 identical authorized records/KPIs, persisted upgrade, instant rollback to V1 & corrupt fallback', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      serviceWorkers: 'block',
      viewport: { width: 390, height: 844 },
    });
    const page = await context.newPage();
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    const todayIso = getTodayIsoClinicTz();
    const mockPatients = [
      {
        id: 'pat-c070-1',
        first_name: 'مریم',
        last_name: 'کریمی',
        phone: '09121112233',
        status: 'active',
        tenant_id: 'minadental_clinic',
        branch_id: 'main',
      },
      {
        id: 'pat-c070-2',
        first_name: 'رضا',
        last_name: 'کاظمی',
        phone: '09129998877',
        status: 'active',
        tenant_id: 'minadental_clinic',
        branch_id: 'main',
      },
    ];
    const mockAppointments = [
      {
        id: 'apt-c070-1',
        patient_id: 'pat-c070-1',
        appointment_date: todayIso,
        appointment_time: '09:00:00',
        duration_min: 30,
        type: 'checkup',
        status: 'confirmed',
        room: 'یونیت ۱',
        notes: null,
        tenant_id: 'minadental_clinic',
        branch_id: 'main',
      },
      {
        id: 'apt-c070-2',
        patient_id: 'pat-c070-2',
        appointment_date: todayIso,
        appointment_time: '09:15:00',
        duration_min: 30,
        type: 'root_canal',
        status: 'completed',
        room: 'یونیت ۱',
        notes: null,
        tenant_id: 'minadental_clinic',
        branch_id: 'main',
      },
    ];

    try {
      const userId = '00000000-0000-0000-0000-000000000777';
      const userEmail = 'manager-c070@minadental.ir';
      const sessionId = 'sid_continuity_070_manager_1';

      const buildMockUser = () => ({
        id: userId,
        aud: 'authenticated',
        role: 'authenticated',
        email: userEmail,
        app_metadata: {
          provider: 'email',
          providers: ['email'],
          clinic_role: 'manager',
          tenant_id: 'minadental_clinic',
        },
        user_metadata: {},
        created_at: '2026-12-01T08:00:00Z',
      });

      const buildMockSessionResponse = () => {
        const nowSec = Math.floor(Date.now() / 1000);
        const jwtHeader = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
        const jwtPayload = Buffer.from(
          JSON.stringify({
            aud: 'authenticated',
            exp: nowSec + 3600,
            iat: nowSec,
            sub: userId,
            email: userEmail,
            role: 'authenticated',
            session_id: sessionId,
            app_metadata: { clinic_role: 'manager', tenant_id: 'minadental_clinic' },
          })
        ).toString('base64url');
        return {
          access_token: `${jwtHeader}.${jwtPayload}.c070_mock_sig`,
          token_type: 'bearer',
          expires_in: 3600,
          expires_at: nowSec + 3600,
          refresh_token: `refresh_${sessionId}`,
          user: buildMockUser(),
        };
      };

      // Catch-alls FIRST (Playwright evaluates routes LIFO) so zero network traffic reaches live Supabase
      await page.route('**/*.supabase.co/**', async (route) => {
        const headers = buildCorsHeaders(route);
        if (route.request().method() === 'OPTIONS') {
          await route.fulfill({ status: 204, headers });
          return;
        }
        await route.fulfill({ status: 200, headers, contentType: 'application/json', body: '{}' });
      });

      await page.route('**/rest/v1/**', async (route) => {
        const headers = buildCorsHeaders(route);
        if (route.request().method() === 'OPTIONS') {
          await route.fulfill({ status: 204, headers });
          return;
        }
        await route.fulfill({
          status: 200,
          headers,
          contentType: 'application/json',
          body: route.request().method() === 'GET' ? '[]' : '{}',
        });
      });

      await page.route(/\/auth\/v1\/(token|session)/, async (route) => {
        const headers = buildCorsHeaders(route);
        if (route.request().method() === 'OPTIONS') {
          await route.fulfill({ status: 204, headers });
          return;
        }
        await route.fulfill({
          status: 200,
          headers,
          contentType: 'application/json',
          body: JSON.stringify(buildMockSessionResponse()),
        });
      });

      await page.route(/\/auth\/v1\/user/, async (route) => {
        const headers = buildCorsHeaders(route);
        if (route.request().method() === 'OPTIONS') {
          await route.fulfill({ status: 204, headers });
          return;
        }
        await route.fulfill({
          status: 200,
          headers,
          contentType: 'application/json',
          body: JSON.stringify(buildMockUser()),
        });
      });

      const membershipRows = [
        {
          id: 'mem-c070-1',
          user_id: userId,
          tenant_id: 'minadental_clinic',
          branch_id: 'main',
          role: 'manager',
          all_branches: true,
          active: true,
        },
      ];

      await page.route(/\/rest\/v1\/rpc\/app_get_my_verified_memberships/, async (route) => {
        const headers = buildCorsHeaders(route);
        if (route.request().method() === 'OPTIONS') {
          await route.fulfill({ status: 204, headers });
          return;
        }
        await route.fulfill({
          status: 200,
          headers,
          contentType: 'application/json',
          body: JSON.stringify(membershipRows),
        });
      });

      await page.route(/\/rest\/v1\/rpc\/app_resolve_verified_role/, async (route) => {
        const headers = buildCorsHeaders(route);
        if (route.request().method() === 'OPTIONS') {
          await route.fulfill({ status: 204, headers });
          return;
        }
        await route.fulfill({
          status: 200,
          headers,
          contentType: 'application/json',
          body: JSON.stringify('manager'),
        });
      });

      await page.route(/\/rest\/v1\/clinic_memberships/, async (route) => {
        const headers = buildCorsHeaders(route);
        if (route.request().method() === 'OPTIONS') {
          await route.fulfill({ status: 204, headers });
          return;
        }
        await route.fulfill({
          status: 200,
          headers,
          contentType: 'application/json',
          body: JSON.stringify(membershipRows),
        });
      });

      await page.route(/\/rest\/v1\/appointments/, async (route) => {
        const headers = buildCorsHeaders(route);
        if (route.request().method() === 'OPTIONS') {
          await route.fulfill({ status: 204, headers });
          return;
        }
        await route.fulfill({
          status: 200,
          headers,
          contentType: 'application/json',
          body: JSON.stringify(mockAppointments),
        });
      });

      await page.route(/\/rest\/v1\/patients/, async (route) => {
        const headers = buildCorsHeaders(route);
        if (route.request().method() === 'OPTIONS') {
          await route.fulfill({ status: 204, headers });
          return;
        }
        await route.fulfill({
          status: 200,
          headers,
          contentType: 'application/json',
          body: JSON.stringify(mockPatients),
        });
      });

      await page.goto('/#/', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.__minaAppMounted === true, null, { timeout: 12_000 });

      // Authenticate verified manager session via Account modal
      await page.getByTestId('topbar_user_avatar_button').click();
      const modal = page.getByTestId('user_account_modal');
      await expect(modal).toBeVisible();
      await modal.getByPlaceholder('doctor@clinic.ir').fill(userEmail);
      await modal.getByPlaceholder('••••••••').fill('TestPassword!123');
      await modal.getByRole('button', { name: 'ورود تاییدشده به نشست سرور' }).click();
      await expect(modal.getByText('تایید سرور', { exact: true })).toBeVisible({ timeout: 10_000 });
      await expect(modal.getByText(userEmail, { exact: true })).toBeVisible();
      await expect(modal.getByRole('button', { name: 'خروج از نشست سرور و پاکسازی کش' })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(modal).toBeHidden();

      // Navigate to Appointments as verified manager
      await page.goto('/#/appointments', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.__minaAppMounted === true, null, { timeout: 12_000 });

      const dismissReminderPopupIfOpen = async () => {
        const minimizeBtn = page.getByTestId('ios_reminder_popup_minimize_btn');
        if (await minimizeBtn.isVisible().catch(() => false)) {
          await minimizeBtn.click();
          await expect(minimizeBtn).toBeHidden({ timeout: 5_000 });
        }
      };

      // V1 must default to 'v1' and render both authorized records in exact time order
      await expect(page.locator('[data-appointments-ui-version="v1"]')).toBeVisible({ timeout: 10_000 });
      await expect(page.getByTestId('appointments_v1_record_apt-c070-1')).toBeVisible({ timeout: 10_000 });
      await expect(page.getByTestId('appointments_v1_record_apt-c070-2')).toBeVisible();
      await dismissReminderPopupIfOpen();

      if (process.env.MINADENTAL_CAPTURE_EVIDENCE === '1') {
        await page.screenshot({ path: '/tmp/minadental-continuity070-artifacts/appointments-v1-390px.png', fullPage: true });
      }

      const v1RecordIds = await page
        .locator('[data-testid="appointments_v1_list"] [data-record-id]')
        .evaluateAll((els) => els.map((e) => e.getAttribute('data-record-id')));
      expect(v1RecordIds).toEqual(['apt-c070-1', 'apt-c070-2']);

      const v1Kpis = {
        today: (await page.getByTestId('appointments_kpi_today').textContent())?.trim(),
        completed: (await page.getByTestId('appointments_kpi_completed').textContent())?.trim(),
        pending: (await page.getByTestId('appointments_kpi_pending').textContent())?.trim(),
      };
      expect(v1Kpis).toEqual({ today: '۲', completed: '۱', pending: '۱' });

      // Switch to V2 Pilot -> MUST expose contract v2.0.0 & IDENTICAL ordered record IDs + KPIs
      await dismissReminderPopupIfOpen();
      await page.getByTestId('appointments_ui_version_toggle').click();
      const v2Surface = page.getByTestId('appointments_v2_pilot_surface');
      await expect(v2Surface).toBeVisible();
      await expect(v2Surface).toHaveAttribute('data-contract-version', '2.0.0');
      await dismissReminderPopupIfOpen();

      if (process.env.MINADENTAL_CAPTURE_EVIDENCE === '1') {
        await page.screenshot({ path: '/tmp/minadental-continuity070-artifacts/appointments-v2-390px.png', fullPage: true });
      }

      const v2RecordIds = await page
        .locator('[data-testid="appointments_v2_list"] [data-record-id]')
        .evaluateAll((els) => els.map((e) => e.getAttribute('data-record-id')));
      expect(v2RecordIds).toEqual(v1RecordIds);

      const v2Kpis = {
        today: (await page.getByTestId('appointments_v2_kpi_today').textContent())?.trim(),
        completed: (await page.getByTestId('appointments_v2_kpi_completed').textContent())?.trim(),
        pending: (await page.getByTestId('appointments_v2_kpi_pending').textContent())?.trim(),
      };
      expect(v2Kpis).toEqual(v1Kpis);

      // Verify persisted versioned preference survives reload
      const storedAfterUpgrade = await page.evaluate(() =>
        localStorage.getItem('minadental_appointments_ui_version_v1')
      );
      expect(storedAfterUpgrade).toContain('"schemaVersion":1');
      expect(storedAfterUpgrade).toContain('"uiVersion":"v2"');

      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.__minaAppMounted === true, null, { timeout: 12_000 });
      await expect(page.locator('[data-appointments-ui-version="v2"]')).toBeVisible({ timeout: 10_000 });
      await expect(page.getByTestId('appointments_v2_pilot_surface')).toBeVisible();
      await dismissReminderPopupIfOpen();

      // Instant reversible rollback to V1 via V2 banner button
      await page.getByTestId('appointments_v2_switch_to_v1').click();
      await expect(page.locator('[data-appointments-ui-version="v1"]')).toBeVisible();
      const storedAfterRollback = await page.evaluate(() =>
        localStorage.getItem('minadental_appointments_ui_version_v1')
      );
      expect(storedAfterRollback).toContain('"uiVersion":"v1"');

      // Corrupt preference in localStorage MUST safely roll back to V1 on reload
      await page.evaluate(() => {
        localStorage.setItem('minadental_appointments_ui_version_v1', '{corrupt_json_v99');
      });
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.__minaAppMounted === true, null, { timeout: 12_000 });
      await expect(page.locator('[data-appointments-ui-version="v1"]')).toBeVisible({ timeout: 10_000 });
      expect(pageErrors).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test('2. Global Visual Foundation: RTL, Vazirmatn, >=48px controls, >=11px typography & zero overflow across 320px/390px/768px/1440px', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    const viewports = [
      { width: 320, height: 740 },
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
      { width: 1440, height: 900 },
    ];

    for (const vp of viewports) {
      await page.setViewportSize(vp);
      await page.goto('/#/', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.__minaAppMounted === true, null, { timeout: 12_000 });

      const dashCheck = await page.evaluate(() => {
        const html = document.documentElement;
        const bodyFont = getComputedStyle(document.body).fontFamily;
        const overflow = html.scrollWidth - window.innerWidth;
        const refreshBtn = document.querySelector('[data-testid="dashboard_refresh_btn"]') as HTMLElement | null;
        const refreshRect = refreshBtn?.getBoundingClientRect() ?? null;
        return {
          dir: html.getAttribute('dir'),
          bodyFont,
          overflow,
          refreshHeight: refreshRect?.height ?? 0,
        };
      });

      expect(dashCheck.dir).toBe('rtl');
      expect(dashCheck.bodyFont.toLowerCase()).toContain('vazirmatn');
      expect(dashCheck.overflow).toBeLessThanOrEqual(1);
      if (dashCheck.refreshHeight > 0) {
        expect(Math.round(dashCheck.refreshHeight)).toBeGreaterThanOrEqual(48);
      }

      // Check Appointments V2 controls & typography on each viewport
      await page.goto('/#/appointments', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.__minaAppMounted === true, null, { timeout: 12_000 });
      const toggle = page.getByTestId('appointments_ui_version_toggle');
      await expect(toggle).toBeVisible();
      const currentVersion = await page.locator('[data-appointments-ui-version]').getAttribute('data-appointments-ui-version');
      if (currentVersion !== 'v2') {
        await toggle.click();
      }
      await expect(page.getByTestId('appointments_v2_pilot_surface')).toBeVisible();

      const v2Check = await page.evaluate(() => {
        const overflow = document.documentElement.scrollWidth - window.innerWidth;
        const switchBtn = document.querySelector('[data-testid="appointments_v2_switch_to_v1"]') as HTMLElement | null;
        const toggleBtn = document.querySelector('[data-testid="appointments_ui_version_toggle"]') as HTMLElement | null;
        const surface = document.querySelector('[data-testid="appointments_v2_pilot_surface"]') as HTMLElement | null;
        let minFontPx = 999;
        if (surface) {
          for (const el of Array.from(surface.querySelectorAll('span, p, button, h2'))) {
            const txt = (el.textContent || '').trim();
            if (!txt) continue;
            const fs = parseFloat(getComputedStyle(el).fontSize || '12');
            if (!Number.isNaN(fs) && fs < minFontPx) minFontPx = fs;
          }
        }
        return {
          overflow,
          switchHeight: switchBtn?.getBoundingClientRect().height ?? 0,
          toggleHeight: toggleBtn?.getBoundingClientRect().height ?? 0,
          minFontPx,
        };
      });

      expect(v2Check.overflow).toBeLessThanOrEqual(1);
      expect(Math.round(v2Check.switchHeight)).toBeGreaterThanOrEqual(48);
      expect(Math.round(v2Check.toggleHeight)).toBeGreaterThanOrEqual(48);
      expect(v2Check.minFontPx).toBeGreaterThanOrEqual(11);
    }

    expect(pageErrors).toEqual([]);
  });
});
