const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = process.cwd();
const manifestPath = path.join(ROOT, 'docs', 'architecture', 'MODULE_MANIFEST.json');
const catalogPath = path.join(ROOT, 'docs', 'architecture', 'MODULE_CAPABILITY_CATALOG.md');
const routeRegistryPath = path.join(ROOT, 'src', 'app', 'navigation', 'routeRegistry.ts');
const urlRouterPath = path.join(ROOT, 'src', 'navigation', 'urlRouter.ts');

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const catalog = fs.readFileSync(catalogPath, 'utf8');
const routeRegistrySrc = fs.readFileSync(routeRegistryPath, 'utf8');
const urlRouterSrc = fs.readFileSync(urlRouterPath, 'utf8');

test('1. Manifest metadata, version & honest non-runtime proof disclaimer exist', () => {
  assert.equal(manifest.checkpoint, 'GE-0036F.02');
  assert.equal(manifest.routesCount, 19);
  assert.equal(manifest.boundedAreasCount, 20);
  assert.match(manifest.statusNote, /NOT live database/i);
});

test('2. Manifest declares exactly 19 unique routes and 20 unique bounded areas', () => {
  assert.equal(manifest.allRegisteredRoutes.length, 19);
  assert.equal(new Set(manifest.allRegisteredRoutes).size, 19);
  assert.equal(manifest.boundedAreas.length, 20);
  assert.equal(new Set(manifest.boundedAreas.map((a) => a.id)).size, 20);
});

test('3. Every route in allRegisteredRoutes is claimed by exactly one bounded area', () => {
  const claimed = [];
  for (const area of manifest.boundedAreas) {
    for (const r of area.routes) claimed.push(r);
  }
  assert.equal(claimed.length, 19);
  assert.equal(new Set(claimed).size, 19);
  for (const r of manifest.allRegisteredRoutes) {
    assert.ok(claimed.includes(r), `Missing bounded area owner for route ${r}`);
  }
});

test('4. Every route in manifest matches src/app/navigation/routeRegistry.ts and src/navigation/urlRouter.ts', () => {
  for (const r of manifest.allRegisteredRoutes) {
    assert.ok(routeRegistrySrc.includes(`routeId: '${r}'`), `routeRegistry.ts missing route ${r}`);
    assert.ok(urlRouterSrc.includes(`'${r}'`), `urlRouter.ts missing route ${r}`);
  }
});

test('5. Proposed table ownership has zero duplicate owners across bounded areas', () => {
  const tableOwners = new Map();
  for (const area of manifest.boundedAreas) {
    for (const tbl of area.proposedOwns) {
      assert.ok(!tableOwners.has(tbl), `Table ${tbl} owned by both ${tableOwners.get(tbl)} and ${area.id}`);
      tableOwners.set(tbl, area.id);
    }
  }
  assert.ok(tableOwners.size >= 18);
});

test('6. Read contracts reference only valid bounded area IDs', () => {
  const validIds = new Set(manifest.boundedAreas.map((a) => a.id));
  for (const area of manifest.boundedAreas) {
    for (const dep of area.readContracts) {
      assert.ok(validIds.has(dep), `Area ${area.id} references unknown readContract ${dep}`);
    }
  }
});

test('7. Non-planned anchors & declared publicContracts exist on disk', () => {
  for (const area of manifest.boundedAreas) {
    if (area.evidence !== 'planned') {
      assert.ok(fs.existsSync(path.join(ROOT, area.anchor)), `Missing anchor ${area.anchor}`);
    }
    for (const contractPath of area.publicContracts) {
      assert.ok(fs.existsSync(path.join(ROOT, contractPath)), `Missing contract ${contractPath}`);
    }
  }
});

test('8. Appointments V1/V2 pilot anchors & shared port exist with default v1', () => {
  const appt = manifest.boundedAreas.find((a) => a.id === 'appointments');
  assert.ok(appt && appt.uiPilot);
  assert.equal(appt.uiPilot.defaultVersion, 'v1');
  assert.ok(fs.existsSync(path.join(ROOT, appt.uiPilot.v1Anchor)));
  assert.ok(fs.existsSync(path.join(ROOT, appt.uiPilot.v2Anchor)));
  assert.ok(fs.existsSync(path.join(ROOT, appt.uiPilot.sharedPort)));
});

test('9. Prepared atomic SQL migrations exist on disk and are explicitly marked NOT applied live', () => {
  assert.ok(manifest.migrationInventory.length >= 2);
  for (const mig of manifest.migrationInventory) {
    assert.equal(mig.status, 'PREPARED_NOT_APPLIED_LIVE');
    assert.ok(fs.existsSync(path.join(ROOT, mig.file)), `Missing SQL migration ${mig.file}`);
  }
});

test('10. Catalog markdown documents all 20 bounded areas and all MOD-001..MOD-010 findings', () => {
  for (const area of manifest.boundedAreas) {
    assert.ok(catalog.includes(`\`${area.id}\``), `Catalog missing bounded area ${area.id}`);
  }
  for (let i = 1; i <= 10; i++) {
    const id = `MOD-${String(i).padStart(3, '0')}`;
    assert.ok(catalog.includes(id), `Catalog missing finding ${id}`);
    assert.ok(manifest.auditFindingsDisposition[id], `Manifest missing disposition for ${id}`);
  }
});

test('11. Catalog & manifest explicitly preserve existing 408 baseline and prohibit live DB writes', () => {
  assert.equal(manifest.publishedBaselineRelease.build, 408);
  assert.match(catalog, /NOT applied live/i);
  assert.match(catalog, /PROPOSED/i);
});
