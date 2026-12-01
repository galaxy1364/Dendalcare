import { test, expect, type Page } from '@playwright/test';

/**
 * GE-0035 — MinaDental Global Premium Adaptive Shell Real-Browser E2E Matrix
 *
 * Strict Deterministic Rules (P0-GE0028 #13 compliant):
 * - ZERO conditional checks (`if (await ...isVisible())`)
 * - ZERO Math.round() on touch target measurements (unrounded >= 48 CSS px)
 * - ZERO manual fontSize / theme style hacks (uses real UI controls)
 */

const MATRIX_VIEWPORTS = [
  { name: '320px-narrow-mobile', width: 320, height: 844 },
  { name: '390px-short-mobile', width: 390, height: 600 },
  { name: '390px-standard-mobile', width: 390, height: 844 },
  { name: '430px-large-mobile', width: 430, height: 932 },
  { name: '768px-tablet', width: 768, height: 1024 },
  { name: '1024px-small-desktop', width: 1024, height: 768 },
  { name: '1280px-laptop', width: 1280, height: 800 },
  { name: '1440px-desktop', width: 1440, height: 900 },
  { name: '1920px-wide-desktop', width: 1920, height: 1080 },
] as const;

async function waitForAppReady(page: Page) {
  await page.waitForFunction(() => (window as unknown as { __minaAppMounted?: boolean }).__minaAppMounted === true, {
    timeout: 20000,
  });
  await expect(page.getByTestId('no_scroll_home_viewport')).toBeVisible({ timeout: 15000 });
}

test.describe('GE-0035 Global Premium Adaptive Shell — Deterministic Real-Browser Verification', () => {
  test.use({ serviceWorkers: 'block' });

  test('UX-001/UX-002/UX-003/UX-005: Mobile 390x600 & 390x844 render 8 favorites with 2-page RTL pager, permanent PriorityAction & >=48px targets', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 600 });
    await page.goto('/', { waitUntil: 'networkidle' });
    await waitForAppReady(page);

    // 1. 8-module cap & permanent PriorityAction on short 390x600 viewport (UX-001 & UX-005)
    const homeRoot = page.getByTestId('no_scroll_home_viewport');
    await expect(homeRoot).toHaveAttribute('data-home-cap-services', '8');
    await expect(homeRoot).toHaveAttribute('data-priority-always-visible', 'true');
    await expect(page.getByTestId('dashboard_priority_action')).toBeVisible();

    // 2. Mobile 2-page RTL pager: 4 + 4 tiles, page indicator & prev/next >= 48px
    await expect(page.getByTestId('favorites_rtl_pager')).toBeVisible();
    await expect(page.getByTestId('favorites_mobile_page_1')).toBeVisible();
    await expect(page.getByTestId('favorites_mobile_page_2')).toBeAttached();
    await expect(page.getByTestId('favorites_page_indicator')).toContainText('۱ از ۲');

    const tileCount = await page
      .locator('[data-testid="favorites_rtl_pager"] button[data-testid^="dashboard_tile_"]')
      .count();
    expect(tileCount).toBe(8);

    // Next page button transitions indicator to page 2
    const nextBtn = page.getByTestId('favorites_page_next');
    const prevBtn = page.getByTestId('favorites_page_prev');
    await expect(nextBtn).toBeVisible();
    await expect(prevBtn).toBeVisible();
    await nextBtn.click();
    await expect(page.getByTestId('favorites_page_indicator')).toContainText('۲ از ۲');
    await prevBtn.click();
    await expect(page.getByTestId('favorites_page_indicator')).toContainText('۱ از ۲');

    // 3. Unrounded >= 48px touch targets on primary Home controls (UX-003/UX-010)
    for (const testId of [
      'home_open_all_services_btn',
      'favorites_customize_btn',
      'favorites_page_next',
      'favorites_page_prev',
    ]) {
      const box = await page.getByTestId(testId).evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { w: r.width, h: r.height };
      });
      // UI-004: Documented 0.001px numerical tolerance for Blink/WebKit subpixel layout float precision
      expect(box.w + 0.001).toBeGreaterThanOrEqual(48);
      expect(box.h + 0.001).toBeGreaterThanOrEqual(48);
    }

    // 4. FloatingDock outer pill MUST NOT clip focus rings via overflow-hidden (UX-011)
    const dockPillOverflow = await page
      .getByTestId('qbank_primary_pill_bar')
      .evaluate((el) => getComputedStyle(el).overflow);
    expect(dockPillOverflow).not.toBe('hidden');
  });

  test('UX-009: Non-drag reorder in CustomizeServicesPage persists across reload with >=48px controls', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/', { waitUntil: 'networkidle' });
    await waitForAppReady(page);

    await page.getByTestId('favorites_customize_btn').click();
    await expect(page.getByTestId('customize_services_page')).toBeVisible({ timeout: 10000 });

    // Verify >=48px Save & Reset buttons and Move Down control on first selected item
    for (const id of [
      'customize_services_save_btn',
      'customize_services_reset_btn',
      'customizer_move_down_patients',
    ]) {
      const rect = await page.getByTestId(id).evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { w: r.width, h: r.height };
      });
      // UI-004: Documented 0.001px numerical tolerance for Blink/WebKit subpixel layout float precision
      expect(rect.w + 0.001).toBeGreaterThanOrEqual(48);
      expect(rect.h + 0.001).toBeGreaterThanOrEqual(48);
    }

    // Move first item ('patients') down via non-drag button and verify persistence
    await page.getByTestId('customizer_move_down_patients').click();
    await page.getByTestId('customize_services_save_btn').click();
    await waitForAppReady(page);

    const savedOrder = await page.evaluate(() => {
      const raw = localStorage.getItem('minadental_home_selected_services_v3');
      return raw ? (JSON.parse(raw) as string[]) : [];
    });
    expect(savedOrder[0]).toBe('appointments');
    expect(savedOrder[1]).toBe('patients');

    // Reload and verify persisted order remains active
    await page.reload({ waitUntil: 'networkidle' });
    await waitForAppReady(page);
    const reloadedOrder = await page.evaluate(() => {
      const raw = localStorage.getItem('minadental_home_selected_services_v3');
      return raw ? (JSON.parse(raw) as string[]) : [];
    });
    expect(reloadedOrder[0]).toBe('appointments');
    expect(reloadedOrder[1]).toBe('patients');
  });

  test('UX-004/UX-007/UX-008/UX-012: Desktop 1440px expandable sidebar, breadcrumbs, honest unauthenticated identity, Reduced Transparency & High Contrast', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/', { waitUntil: 'networkidle' });
    await waitForAppReady(page);

    // 1. Desktop shows all 8 favorites in grid without pager
    const desktopTileCount = await page
      .locator('[data-testid="favorites_desktop_grid"] button[data-testid^="dashboard_tile_"]')
      .count();
    expect(desktopTileCount).toBe(8);

    // 2. Honest unauthenticated identity — ZERO hardcoded 'دکتر مهدی امیری' (UX-008 + UI-020)
    await expect(page.getByTestId('sidebar_user_display_name')).toHaveText('کاربر احرازنشده');
    await expect(page.getByTestId('topbar_user_identity_badge')).toHaveCount(0);
    await expect(page.getByTestId('topbar_clinic_title')).toHaveText('مینادنتال');
    await expect(page.getByTestId('topbar_user_avatar_button')).toHaveAttribute(
      'aria-label',
      'حساب کاربری: کاربر احرازنشده'
    );
    const bodyText = await page.locator('body').innerText();
    expect(bodyText).not.toContain('دکتر مهدی امیری');

    // 3. Expandable Desktop Sidebar toggle collapses & restores cleanly (UX-012)
    const sidebar = page.getByTestId('adaptive_desktop_sidebar');
    const expandBtn = page.getByTestId('sidebar_expand_toggle');
    const brandHomeBtn = page.getByTestId('sidebar_brand_home_btn');

    await expect(sidebar).toHaveAttribute('data-sidebar-collapsed', 'false');
    await expect
      .poll(async () => sidebar.evaluate((el) => el.getBoundingClientRect().width))
      .toBeGreaterThanOrEqual(240);

    // Cycle 1: Collapse and verify settled width + vertical non-overlapping header controls
    await expandBtn.click();
    await expect(sidebar).toHaveAttribute('data-sidebar-collapsed', 'true');
    await expect
      .poll(async () => sidebar.evaluate((el) => el.getBoundingClientRect().width))
      .toBeLessThanOrEqual(96);

    const collapsedHeaderRects = await page.evaluate(() => {
      const brand = document
        .querySelector('[data-testid="sidebar_brand_home_btn"]')!
        .getBoundingClientRect();
      const toggle = document
        .querySelector('[data-testid="sidebar_expand_toggle"]')!
        .getBoundingClientRect();
      return {
        brand: { top: brand.top, bottom: brand.bottom, left: brand.left, right: brand.right, w: brand.width, h: brand.height },
        toggle: { top: toggle.top, bottom: toggle.bottom, left: toggle.left, right: toggle.right, w: toggle.width, h: toggle.height },
      };
    });
    // UI-004: Documented 0.001px numerical tolerance for Blink/WebKit subpixel layout float precision
    expect(collapsedHeaderRects.brand.w + 0.001).toBeGreaterThanOrEqual(48);
    expect(collapsedHeaderRects.brand.h + 0.001).toBeGreaterThanOrEqual(48);
    expect(collapsedHeaderRects.toggle.w + 0.001).toBeGreaterThanOrEqual(48);
    expect(collapsedHeaderRects.toggle.h + 0.001).toBeGreaterThanOrEqual(48);
    expect(
      collapsedHeaderRects.brand.bottom <= collapsedHeaderRects.toggle.top + 0.5 ||
        collapsedHeaderRects.toggle.bottom <= collapsedHeaderRects.brand.top + 0.5,
      `Collapsed sidebar brand/mascot and expand toggle must stack without vertical collision: ${JSON.stringify(collapsedHeaderRects)}`
    ).toBe(true);

    // Cycle 1: Expand back and verify settled width
    await expandBtn.click();
    await expect(sidebar).toHaveAttribute('data-sidebar-collapsed', 'false');
    await expect
      .poll(async () => sidebar.evaluate((el) => el.getBoundingClientRect().width))
      .toBeGreaterThanOrEqual(240);

    // Cycle 2: Repeated toggle stability check
    await expandBtn.click();
    await expect(sidebar).toHaveAttribute('data-sidebar-collapsed', 'true');
    await expect
      .poll(async () => sidebar.evaluate((el) => el.getBoundingClientRect().width))
      .toBeLessThanOrEqual(96);
    await expandBtn.click();
    await expect(sidebar).toHaveAttribute('data-sidebar-collapsed', 'false');
    await expect
      .poll(async () => sidebar.evaluate((el) => el.getBoundingClientRect().width))
      .toBeGreaterThanOrEqual(240);
    await expect(brandHomeBtn).toBeVisible();

    // 4. Desktop Breadcrumbs appear on deep routes and navigate back (UX-012)
    await page.getByTestId('favorites_customize_btn').click();
    await expect(page.getByTestId('customize_services_page')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('shell_breadcrumbs')).toBeVisible();
    await expect(page.getByTestId('breadcrumb_link_home')).toBeVisible();
    await expect(page.getByTestId('breadcrumb_link_services')).toBeVisible();
    await expect(page.getByTestId('breadcrumb_current_customize_services')).toContainText('چیدمان صفحه اصلی');

    // Navigate via breadcrumb to All Services
    await page.getByTestId('breadcrumb_link_services').click();
    await expect(page.getByTestId('all_services_screen')).toBeVisible({ timeout: 10000 });

    // 5. Reduced Transparency, High Contrast, Reduced Motion & Dark Mode CTA contrast >= 4.5:1 via real Settings UI (UX-004/UX-007)
    await page.getByTestId('topbar_global_search_button').click();
    await expect(page.getByTestId('qbank_all_folders_menu')).toBeVisible();
    await page.getByRole('button', { name: 'تنظیمات کلینیک' }).click();
    await expect(page.getByTestId('appearance_transparency_reduce')).toBeVisible({ timeout: 10000 });

    await page.getByTestId('appearance_transparency_reduce').click();
    await page.getByTestId('appearance_contrast_more').click();
    await page.getByTestId('appearance_motion_reduce').click();

    const attrs = await page.evaluate(() => ({
      reduceTransparency: document.documentElement.getAttribute('data-reduce-transparency'),
      highContrast: document.documentElement.getAttribute('data-high-contrast'),
      reduceMotion: document.documentElement.getAttribute('data-reduce-motion'),
    }));
    expect(attrs.reduceTransparency).toBe('true');
    expect(attrs.highContrast).toBe('true');
    expect(attrs.reduceMotion).toBe('true');

    // Sidebar toggle remains crisp & functional under Reduced Motion
    await expandBtn.click();
    await expect(sidebar).toHaveAttribute('data-sidebar-collapsed', 'true');
    await expect
      .poll(async () => sidebar.evaluate((el) => el.getBoundingClientRect().width))
      .toBeLessThanOrEqual(96);
    await expandBtn.click();
    await expect(sidebar).toHaveAttribute('data-sidebar-collapsed', 'false');
    await expect
      .poll(async () => sidebar.evaluate((el) => el.getBoundingClientRect().width))
      .toBeGreaterThanOrEqual(240);

    // Verify Dark Mode semantic CTA contrast (--md-on-primary / --md-on-critical) >= 4.5:1
    await page.getByTestId('appearance_contrast_standard').click();
    await page.getByTestId('appearance_theme_dark').click();
    await brandHomeBtn.click();
    await waitForAppReady(page);

    const ctaContrast = await page.evaluate(() => {
      const parseRgb = (cssColor: string): [number, number, number] => {
        const m = cssColor.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
        if (!m) return [0, 0, 0];
        return [Number(m[1]), Number(m[2]), Number(m[3])];
      };
      const luminance = ([r, g, b]: [number, number, number]) => {
        const ch = [r, g, b].map((v) => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
      };
      const cta = document.querySelector('[data-testid="dashboard_priority_cta"]') as HTMLElement;
      const cs = getComputedStyle(cta);
      const l1 = luminance(parseRgb(cs.color));
      const l2 = luminance(parseRgb(cs.backgroundColor));
      const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      return {
        theme: document.documentElement.getAttribute('data-theme'),
        fg: cs.color,
        bg: cs.backgroundColor,
        ratio,
      };
    });
    expect(ctaContrast.theme).toBe('dark');
    expect(ctaContrast.ratio).toBeGreaterThanOrEqual(4.5);
  });

  test('9-Viewport Matrix (320px..1920px): Zero horizontal overflow & permanent PriorityAction across all breakpoints', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    let crashedAtViewport: string | null = null;
    let activeViewport = 'init';
    page.on('pageerror', (err) => pageErrors.push(`[${activeViewport}] ${String(err)}`));
    page.on('crash', () => {
      crashedAtViewport = activeViewport;
    });

    const viewportTelemetry: Array<{
      name: string;
      overflowX: number;
      domNodes: number;
      usedJsHeapMb: number | null;
    }> = [];

    for (const vp of MATRIX_VIEWPORTS) {
      activeViewport = vp.name;
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await waitForAppReady(page);

      const snapshot = await page.evaluate(() => {
        const perfMem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
        return {
          overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          domNodes: document.getElementsByTagName('*').length,
          usedJsHeapMb: perfMem ? Math.round((perfMem.usedJSHeapSize / (1024 * 1024)) * 10) / 10 : null,
        };
      });
      viewportTelemetry.push({ name: vp.name, ...snapshot });

      expect(
        crashedAtViewport,
        `Browser page crashed at viewport ${crashedAtViewport}; telemetry=${JSON.stringify(viewportTelemetry)}`
      ).toBeNull();
      expect(snapshot.overflowX, `Horizontal overflow at ${vp.name}`).toBeLessThanOrEqual(1);
      await expect(page.getByTestId('dashboard_priority_action')).toBeVisible();
    }

    expect(viewportTelemetry.length).toBe(9);
    expect(pageErrors, `Page errors during 9-viewport matrix: ${pageErrors.join(' | ')}`).toEqual([]);
  });
});
