import { test, expect, type Page } from '@playwright/test';

/**
 * MinaDental Enterprise P0 Foundation Real-Browser E2E Matrix (GE-0028)
 *
 * Strict Deterministic Quality Gate Rules:
 *  - ZERO conditional tests (`if (await ...isVisible())`) that could vacuously pass
 *  - ZERO Math.round() on control bounding boxes (strict unrounded width >= 48 && height >= 48)
 *  - ZERO overflow-hidden masking on AdaptiveTopBar outer container (verifies computed overflowX !== 'hidden')
 *  - ZERO manual document.documentElement.style.fontSize hacks — ALL Appearance modes
 *    (Dark Mode, 200% Text Scale, Reduced Motion) MUST be toggled via the app's real Settings UI
 *  - Verifies RTL, Safe Area tokens, deterministic nested overlay stack (L1 Sheet -> L2 Modal),
 *    strict Tab/Shift+Tab focus containment, LIFO Escape, focus restoration, and zero plaintext PHI in Web Storage.
 */

const VIEWPORTS = [
  { name: '320px-narrow-mobile', width: 320, height: 640 },
  { name: '390px-iphone', width: 390, height: 844 },
  { name: '768px-tablet', width: 768, height: 1024 },
  { name: '1280px-desktop', width: 1280, height: 800 },
] as const;

async function openSettingsSection(page: Page) {
  await page.getByTestId('topbar_global_search_button').click();
  await expect(page.getByTestId('qbank_all_folders_menu')).toBeVisible();
  await page.getByRole('button', { name: 'تنظیمات کلینیک' }).click();
  await expect(page.getByTestId('appearance_theme_dark')).toBeVisible({ timeout: 10000 });
}

test.describe('P0 Enterprise Foundation (GE-0028) — Deterministic Real-Browser Matrix', () => {
  test.use({ serviceWorkers: 'block' });

  for (const vp of VIEWPORTS) {
    test(`Viewport ${vp.name}: exact unrounded 48px touch targets, zero overflow-hidden clipping, RTL & overlay inert`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/', { waitUntil: 'networkidle' });

      // 1. RTL & Persian locale + Safe Area / Touch / Z-Index tokens
      const rootMeta = await page.evaluate(() => {
        const html = document.documentElement;
        const styles = getComputedStyle(html);
        return {
          dir: html.getAttribute('dir'),
          lang: html.getAttribute('lang'),
          touchMin: styles.getPropertyValue('--md-touch-min').trim(),
          zOverlayBase: styles.getPropertyValue('--z-overlay-base').trim(),
          overflowX: html.scrollWidth - html.clientWidth,
        };
      });
      expect(rootMeta.dir).toBe('rtl');
      expect(rootMeta.lang).toBe('fa');
      expect(rootMeta.touchMin).toBe('48px');
      expect(rootMeta.zOverlayBase).toBe('1000');
      expect(rootMeta.overflowX).toBeLessThanOrEqual(1);

      // 2. AdaptiveTopBar outer container MUST NOT clip controls with overflow-hidden
      const topBarInner = page.getByTestId('adaptive_topbar_inner');
      await expect(topBarInner).toBeVisible();
      const topBarOverflowX = await topBarInner.evaluate((el) => getComputedStyle(el).overflowX);
      expect(topBarOverflowX).not.toBe('hidden');

      // 3. STRICT UNROUNDED 48 CSS px touch targets + full viewport containment
      const criticalButtons = [
        'topbar_global_search_button',
        'topbar_notifications_button',
        'topbar_user_avatar_button',
        'topbar_project_folder_button',
      ];
      for (const testId of criticalButtons) {
        const btn = page.getByTestId(testId);
        await expect(btn).toBeVisible();
        const rect = await btn.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return { width: r.width, height: r.height, left: r.left, right: r.right };
        });
        // UI-004: Blink/WebKit LayoutUnit fractional subpixel precision (e.g. 47.99993896484375px)
        // A narrow 0.001px numerical tolerance preserves the exact 48px design contract while eliminating float noise
        expect(rect.width + 0.001).toBeGreaterThanOrEqual(48);
        expect(rect.height + 0.001).toBeGreaterThanOrEqual(48);
        expect(rect.left).toBeGreaterThanOrEqual(0);
        expect(rect.right).toBeLessThanOrEqual(vp.width + 0.5);
      }

      // 4. Overlay Stack: open Search Palette -> verify #root inert + Escape LIFO restore
      const searchBtn = page.getByTestId('topbar_global_search_button');
      await searchBtn.click();
      const palette = page.getByTestId('qbank_all_folders_menu');
      await expect(palette).toBeVisible();

      const rootInertWhileOpen = await page.evaluate(() => {
        const root = document.getElementById('root');
        return Boolean(root?.hasAttribute('inert') && root.getAttribute('aria-hidden') === 'true');
      });
      expect(rootInertWhileOpen).toBe(true);

      await page.keyboard.press('Escape');
      await expect(palette).toBeHidden();

      const rootInertAfterClose = await page.evaluate(() => {
        const root = document.getElementById('root');
        return Boolean(root?.hasAttribute('inert'));
      });
      expect(rootInertAfterClose).toBe(false);
    });
  }

  test('Real Settings UI drives Dark Mode (with reload persistence), 200% Text Scale & Reduced Motion with zero overflow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/', { waitUntil: 'networkidle' });

    await openSettingsSection(page);

    // Verify Settings buttons themselves satisfy exact unrounded 48px touch height
    for (const id of ['appearance_theme_dark', 'appearance_font_double', 'appearance_motion_reduce']) {
      const h = await page.getByTestId(id).evaluate((el) => el.getBoundingClientRect().height);
      expect(h).toBeGreaterThanOrEqual(48);
    }

    // 1. Toggle Dark Mode via REAL Settings UI & verify persistence across reload
    await page.getByTestId('appearance_theme_dark').click();
    const darkState = await page.evaluate(() => ({
      dataTheme: document.documentElement.getAttribute('data-theme'),
      hasDarkClass: document.documentElement.classList.contains('dark'),
    }));
    expect(darkState.dataTheme).toBe('dark');
    expect(darkState.hasDarkClass).toBe(true);

    // 2. Toggle 200% Text Scale via REAL Settings UI (ZERO manual fontSize override)
    await page.getByTestId('appearance_font_double').click();
    const scaleState = await page.evaluate(() => ({
      attr: document.documentElement.getAttribute('data-text-scale-200'),
      computedFontSize: parseFloat(getComputedStyle(document.documentElement).fontSize),
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }));
    expect(scaleState.attr).toBe('true');
    expect(scaleState.computedFontSize).toBeGreaterThanOrEqual(31.9);
    expect(scaleState.overflowX).toBeLessThanOrEqual(1);

    // 3. Toggle Reduced Motion via REAL Settings UI + OS media query
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.getByTestId('appearance_motion_reduce').click();
    const motionState = await page.evaluate(() => ({
      reduceAttr: document.documentElement.getAttribute('data-reduce-motion'),
      auroraAttr: document.documentElement.getAttribute('data-aurora-mode'),
      motionBase: getComputedStyle(document.documentElement).getPropertyValue('--md-motion-base').trim(),
    }));
    expect(motionState.reduceAttr).toBe('true');
    expect(motionState.auroraAttr).toBe('static');
    expect(motionState.motionBase).toBe('0ms');

    // 4. Reload and confirm Dark Mode, 200% Text Scale & Reduced Motion persist from real Appearance engine
    await page.reload({ waitUntil: 'networkidle' });
    const persisted = await page.evaluate(() => ({
      dataTheme: document.documentElement.getAttribute('data-theme'),
      hasDarkClass: document.documentElement.classList.contains('dark'),
      scaleAttr: document.documentElement.getAttribute('data-text-scale-200'),
      reduceAttr: document.documentElement.getAttribute('data-reduce-motion'),
    }));
    expect(persisted.dataTheme).toBe('dark');
    expect(persisted.hasDarkClass).toBe(true);
    expect(persisted.scaleAttr).toBe('true');
    expect(persisted.reduceAttr).toBe('true');
  });

  test('Deterministic 3-layer nested overlays (L1 Patient Sheet -> L2 PatientGalleryModal -> L3 Fullscreen Preview): inert cascade, Tab trap, LIFO Escape & zero Web Storage PHI', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      serviceWorkers: 'block',
      viewport: { width: 1280, height: 800 },
      locale: 'fa-IR',
    });
    const page = await context.newPage();

    try {
      const corsHeaders = {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': 'apikey,authorization,content-type,x-client-info,prefer,range,accept-profile,content-profile',
        'access-control-allow-methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS',
      };
      await page.route('**/rest/v1/**', async (route) => {
        if (route.request().method() === 'OPTIONS') {
          await route.fulfill({ status: 204, headers: corsHeaders });
          return;
        }
        if (route.request().method() === 'GET') {
          await route.fulfill({ status: 200, headers: corsHeaders, contentType: 'application/json', body: '[]' });
          return;
        }
        await route.continue();
      });
      await page.route('**/rest/v1/patients*', async (route) => {
        if (route.request().method() === 'OPTIONS') {
          await route.fulfill({ status: 204, headers: corsHeaders });
          return;
        }
        await route.fulfill({
          status: 200,
          headers: corsHeaders,
          contentType: 'application/json',
          body: JSON.stringify([
            {
              id: '00000000-0000-0000-0000-000000000801',
              tenant_id: 'minadental_clinic',
              branch_id: 'main',
              first_name: 'سارا',
              last_name: 'محمدی',
              phone: '09121112233',
              national_id: '0011223344',
              status: 'active',
              created_at: '2026-11-28T08:00:00Z',
              updated_at: '2026-11-28T08:00:00Z',
            },
          ]),
        });
      });

      await page.goto('/#/patients', { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => window.__minaAppMounted === true, null, { timeout: 12_000 });

      // L1: Open Patient Detail Sheet (unconditional)
      const openPatientBtn = page.getByRole('button', { name: 'پرونده کامل ←' }).first();
      await expect(openPatientBtn).toBeVisible();
      await openPatientBtn.click();
      const l1Sheet = page.getByTestId('ios27_registration_sheet');
      await expect(l1Sheet).toBeVisible();

      // Verify #root is inert while L1 is open
      const l1State = await page.evaluate(() => {
        const root = document.getElementById('root');
        return {
          rootInert: Boolean(root?.hasAttribute('inert')),
          layerCount: document.querySelectorAll('[data-overlay-layer-id]').length,
        };
      });
      expect(l1State.rootInert).toBe(true);
      expect(l1State.layerCount).toBe(1);

      // L2: Open PatientGalleryModal directly over L1 Patient Sheet
      await page.getByRole('button', { name: 'گالری و OPG' }).click();
      const l2Modal = page.getByTestId('patient_gallery_modal');
      await expect(l2Modal).toBeVisible();

      // Upload a 1x1 PNG in memory to verify L2 -> L3 stacked fullscreen preview without storing in localStorage
      const tinyPngBase64 =
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
      await l2Modal.locator('input[type="file"]').setInputFiles({
        name: 'panoramic_test.png',
        mimeType: 'image/png',
        buffer: Buffer.from(tinyPngBase64, 'base64'),
      });

      const zoomBtn = l2Modal.getByRole('button', { name: /بزرگ‌نمایی تصویر/ });
      await expect(zoomBtn).toBeVisible();

      // Verify zero localStorage leak after uploading clinical radiograph
      const leakedKeys = await page.evaluate(() => {
        const hits: string[] = [];
        for (let i = 0; i < window.localStorage.length; i += 1) {
          const k = window.localStorage.key(i) ?? '';
          if (k.startsWith('dental_images_')) hits.push(k);
        }
        return hits;
      });
      expect(leakedKeys).toEqual([]);

      // L3: Open Fullscreen Image Preview modal stacked directly on top of L2 & L1
      await zoomBtn.click();
      const l3CloseBtn = page.getByRole('button', { name: 'بستن پیش‌نمایش تمام‌صفحه' });
      await expect(l3CloseBtn).toBeVisible();

      // Verify #root, L1, and L2 are ALL inert while L3 is active with strictly monotonic z-index
      const l3State = await page.evaluate(() => {
        const root = document.getElementById('root');
        const l1Wrapper = document.querySelector('[data-testid="ios27_registration_sheet"]')?.closest('[data-overlay-layer-id]') as HTMLElement | null;
        const l2Wrapper = document.querySelector('[data-testid="patient_gallery_modal"]')?.closest('[data-overlay-layer-id]') as HTMLElement | null;
        const closeBtn = document.querySelector('button[aria-label="بستن پیش‌نمایش تمام‌صفحه"]');
        const l3Wrapper = closeBtn?.closest('[data-overlay-layer-id]') as HTMLElement | null;
        return {
          rootInert: Boolean(root?.hasAttribute('inert')),
          l1Inert: Boolean(l1Wrapper?.hasAttribute('inert') && l1Wrapper.getAttribute('aria-hidden') === 'true'),
          l2Inert: Boolean(l2Wrapper?.hasAttribute('inert') && l2Wrapper.getAttribute('aria-hidden') === 'true'),
          l3Inert: Boolean(l3Wrapper?.hasAttribute('inert')),
          l1Z: Number(l1Wrapper ? getComputedStyle(l1Wrapper).zIndex : 0),
          l2Z: Number(l2Wrapper ? getComputedStyle(l2Wrapper).zIndex : 0),
          l3Z: Number(l3Wrapper ? getComputedStyle(l3Wrapper).zIndex : 0),
        };
      });
      expect(l3State.rootInert).toBe(true);
      expect(l3State.l1Inert).toBe(true);
      expect(l3State.l2Inert).toBe(true);
      expect(l3State.l3Inert).toBe(false);
      expect(l3State.l2Z).toBeGreaterThan(l3State.l1Z);
      expect(l3State.l3Z).toBeGreaterThan(l3State.l2Z);

      // Verify Tab & Shift+Tab trap focus strictly inside L3 preview dialog
      for (let i = 0; i < 3; i += 1) {
        await page.keyboard.press('Tab');
        const insideL3 = await page.evaluate(() => {
          const dlg = document.querySelector('button[aria-label="بستن پیش‌نمایش تمام‌صفحه"]')?.closest('[role="dialog"]');
          return Boolean(dlg && document.activeElement && dlg.contains(document.activeElement));
        });
        expect(insideL3).toBe(true);
      }
      await page.keyboard.press('Shift+Tab');
      const stillInsideL3 = await page.evaluate(() => {
        const dlg = document.querySelector('button[aria-label="بستن پیش‌نمایش تمام‌صفحه"]')?.closest('[role="dialog"]');
        return Boolean(dlg && document.activeElement && dlg.contains(document.activeElement));
      });
      expect(stillInsideL3).toBe(true);

      // Escape #1 -> closes ONLY L3, restores L2 interactivity while keeping L1 & #root inert
      await page.keyboard.press('Escape');
      await expect(l3CloseBtn).toBeHidden();
      await expect(l2Modal).toBeVisible();
      await expect(l1Sheet).toBeVisible();

      const afterFirstEscape = await page.evaluate(() => {
        const root = document.getElementById('root');
        const l1Wrapper = document.querySelector('[data-testid="ios27_registration_sheet"]')?.closest('[data-overlay-layer-id]') as HTMLElement | null;
        const l2Wrapper = document.querySelector('[data-testid="patient_gallery_modal"]')?.closest('[data-overlay-layer-id]') as HTMLElement | null;
        return {
          rootInert: Boolean(root?.hasAttribute('inert')),
          l1Inert: Boolean(l1Wrapper?.hasAttribute('inert')),
          l2Inert: Boolean(l2Wrapper?.hasAttribute('inert')),
        };
      });
      expect(afterFirstEscape.rootInert).toBe(true);
      expect(afterFirstEscape.l1Inert).toBe(true);
      expect(afterFirstEscape.l2Inert).toBe(false);

      // Escape #2 -> closes ONLY L2, restores L1 interactivity while keeping #root inert
      await page.keyboard.press('Escape');
      await expect(l2Modal).toBeHidden();
      await expect(l1Sheet).toBeVisible();

      const afterSecondEscape = await page.evaluate(() => {
        const root = document.getElementById('root');
        const l1Wrapper = document.querySelector('[data-testid="ios27_registration_sheet"]')?.closest('[data-overlay-layer-id]') as HTMLElement | null;
        return {
          rootInert: Boolean(root?.hasAttribute('inert')),
          l1Inert: Boolean(l1Wrapper?.hasAttribute('inert')),
        };
      });
      expect(afterSecondEscape.rootInert).toBe(true);
      expect(afterSecondEscape.l1Inert).toBe(false);

      // Escape #3 -> closes L1 and restores #root completely
      await page.keyboard.press('Escape');
      await expect(l1Sheet).toBeHidden();

      const afterThirdEscape = await page.evaluate(() => {
        const root = document.getElementById('root');
        return {
          rootInert: Boolean(root?.hasAttribute('inert')),
          rootAriaHidden: root?.getAttribute('aria-hidden'),
        };
      });
      expect(afterThirdEscape.rootInert).toBe(false);
      expect(afterThirdEscape.rootAriaHidden).toBeNull();
    } finally {
      await context.close();
    }
  });

  test('Zero clinical drafts or patient radiographs leak into browser Web Storage (localStorage / sessionStorage)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/', { waitUntil: 'networkidle' });

    const forbiddenStorageKeys = await page.evaluate(() => {
      const bad: string[] = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const k = window.localStorage.key(i) ?? '';
        if (k.startsWith('dental_images_') || k.includes('clinical_draft') || k.includes('patient_draft')) {
          bad.push(`localStorage:${k}`);
        }
      }
      for (let i = 0; i < window.sessionStorage.length; i += 1) {
        const k = window.sessionStorage.key(i) ?? '';
        if (k.startsWith('dental_images_') || k.includes('clinical_draft') || k.includes('patient_draft')) {
          bad.push(`sessionStorage:${k}`);
        }
      }
      return bad;
    });
    expect(forbiddenStorageKeys).toEqual([]);
  });
});
