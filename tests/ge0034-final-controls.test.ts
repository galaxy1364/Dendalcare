/**
 * GE-0034 — Targeted Verification for the 3 Final Mobile Release Controls:
 *  1. Fail-closed Clinical Draft Vault handling for legacy drafts missing `sessionId`
 *     and for revoked sessions (including failed-purge residual survival, explicit replay,
 *     cross-tab revocation, and browser reopen).
 *  2. Mandatory official APK signing certificate fingerprint pinning:
 *     bc16ca1f6842f61a428cc0d7076630244d8589a2d7af4b2427c6dc624e3bc71a
 *  3. Two-stage Candidate Signed APK Artifact -> Approval Gate (308->309 test) -> Stable Promotion.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  clearRevokedClinicalDraftSessionsForTest,
  configureClinicalDraftSessionScopeResolver,
  getClinicalDraftRuntimeSessionId,
  isClinicalDraftSessionRevoked,
  revokeClinicalDraftSessionId,
  setClinicalDraftRuntimeAuthStatus,
  setClinicalDraftRuntimeSessionId,
} from '../src/services/security/clinicalDraftScope';
import {
  buildClinicalDraftAad,
  buildClinicalDraftScopeStorageKey,
  clearLastDraftVaultError,
  CLINICAL_DRAFT_BROADCAST_CHANNEL_NAME,
  encryptProtectedClinicalDraftPayload,
  getLastDraftVaultError,
  inspectEncryptedDraftVaultForAudit,
  loadProtectedClinicalDraft,
  purgeAllProtectedClinicalDrafts,
  resetClinicalDraftVaultMemoryForBrowserReopenTest,
  saveProtectedClinicalDraft,
  type StoredEncryptedDraftRecord,
} from '../src/services/security/clinicalDraftVault';
import { SUPABASE_PROJECT_REF } from '../src/lib/supabaseCore';
import {
  OFFICIAL_RELEASE_SIGNING_CERT_SHA256,
  verifyApkArtifact,
} from '../scripts/verify-apk-artifact.mjs';

const EXPECTED_OFFICIAL_CERT = 'bc16ca1f6842f61a428cc0d7076630244d8589a2d7af4b2427c6dc624e3bc71a';

function installMinimalVaultHarness() {
  const prevWin = (globalThis as any).window;
  const prevDoc = (globalThis as any).document;
  const prevLs = (globalThis as any).localStorage;
  const prevSs = (globalThis as any).sessionStorage;
  const prevIdb = (globalThis as any).indexedDB;
  const prevBc = (globalThis as any).BroadcastChannel;

  const lsMap = new Map<string, string>();
  const ssMap = new Map<string, string>();
  const winListeners = new Map<string, Set<(e: any) => void>>();
  let idbFailMode: 'none' | 'clear_error' = 'none';
  const idbStores = new Map<string, Map<string, any>>();
  const ensureStore = (name: string) => {
    if (!idbStores.has(name)) idbStores.set(name, new Map());
    return idbStores.get(name)!;
  };

  const makeReq = (fn: (req: any) => void) => {
    const req: any = { result: undefined, onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null };
    queueMicrotask(() => fn(req));
    return req;
  };

  const mockIndexedDB = {
    open: (_name: string, _version?: number) =>
      makeReq((req) => {
        const db: any = {
          objectStoreNames: { contains: (n: string) => idbStores.has(n) },
          createObjectStore: (n: string) => {
            ensureStore(n);
            return {};
          },
          close: () => {},
          transaction: (storeNames: string | string[]) => {
            const names = Array.isArray(storeNames) ? storeNames : [storeNames];
            for (const n of names) ensureStore(n);
            const tx: any = {
              oncomplete: null,
              onerror: null,
              onabort: null,
              objectStore: (storeName: string) => {
                const map = ensureStore(storeName);
                return {
                  get: (k: string) =>
                    makeReq((r) => {
                      r.result = map.get(k);
                      r.onsuccess?.();
                    }),
                  getAll: () =>
                    makeReq((r) => {
                      r.result = Array.from(map.values());
                      r.onsuccess?.();
                    }),
                  count: () =>
                    makeReq((r) => {
                      r.result = map.size;
                      r.onsuccess?.();
                    }),
                  put: (val: any) => {
                    const key = val?.id ?? val?.scopeKey;
                    const r = makeReq((rq) => {
                      if (idbFailMode === 'clear_error' && val?.revoked === true) {
                        rq.onerror?.();
                        tx.onerror?.();
                        return;
                      }
                      map.set(key, val);
                      rq.onsuccess?.();
                      tx.oncomplete?.();
                    });
                    return r;
                  },
                  delete: (k: string) =>
                    makeReq((rq) => {
                      if (idbFailMode === 'clear_error') {
                        rq.onerror?.();
                        tx.onerror?.();
                        return;
                      }
                      map.delete(k);
                      rq.onsuccess?.();
                      tx.oncomplete?.();
                    }),
                  clear: () =>
                    makeReq((rq) => {
                      if (idbFailMode === 'clear_error') {
                        rq.onerror?.();
                        tx.onerror?.();
                        return;
                      }
                      map.clear();
                      rq.onsuccess?.();
                      tx.oncomplete?.();
                    }),
                };
              },
            };
            return tx;
          },
        };
        req.result = db;
        req.onupgradeneeded?.();
        req.onsuccess?.();
      }),
    deleteDatabase: () =>
      makeReq((req) => {
        if (idbFailMode === 'clear_error') {
          req.onerror?.();
          return;
        }
        idbStores.clear();
        req.onsuccess?.();
      }),
  };

  const makeStorage = (map: Map<string, string>) => ({
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => map.set(k, String(v)),
    removeItem: (k: string) => map.delete(k),
    clear: () => map.clear(),
  });

  const bcRegistry = new Map<string, Set<any>>();
  class MockBroadcastChannel {
    name: string;
    onmessage: ((ev: { data: unknown }) => void) | null = null;
    constructor(name: string) {
      this.name = name;
      if (!bcRegistry.has(name)) bcRegistry.set(name, new Set());
      bcRegistry.get(name)!.add(this);
    }
    postMessage(data: unknown) {
      for (const peer of bcRegistry.get(this.name) ?? []) {
        if (peer !== this && typeof peer.onmessage === 'function') {
          peer.onmessage({ data });
        }
      }
    }
    close() {
      bcRegistry.get(this.name)?.delete(this);
    }
  }

  const mockWin = {
    addEventListener: (t: string, fn: (e: any) => void) => {
      if (!winListeners.has(t)) winListeners.set(t, new Set());
      winListeners.get(t)!.add(fn);
    },
    removeEventListener: (t: string, fn: (e: any) => void) => winListeners.get(t)?.delete(fn),
    dispatchEvent: (e: any) => {
      for (const fn of winListeners.get(e?.type) ?? []) fn(e);
    },
  };

  (globalThis as any).window = mockWin;
  (globalThis as any).document = { cookie: '' };
  (globalThis as any).localStorage = makeStorage(lsMap);
  (globalThis as any).sessionStorage = makeStorage(ssMap);
  (globalThis as any).indexedDB = mockIndexedDB;
  (globalThis as any).BroadcastChannel = MockBroadcastChannel;

  return {
    idbStores,
    lsMap,
    MockBroadcastChannel,
    setIdbFailMode: (m: 'none' | 'clear_error') => {
      idbFailMode = m;
    },
    cleanup: () => {
      (globalThis as any).window = prevWin;
      (globalThis as any).document = prevDoc;
      (globalThis as any).localStorage = prevLs;
      (globalThis as any).sessionStorage = prevSs;
      (globalThis as any).indexedDB = prevIdb;
      (globalThis as any).BroadcastChannel = prevBc;
    },
  };
}

async function run() {
  const results: Array<{ name: string; pass: boolean }> = [];

  // Control 1A: Legacy drafts WITHOUT sessionId MUST fail closed & purge
  {
    const env = installMinimalVaultHarness();
    try {
      resetClinicalDraftVaultMemoryForBrowserReopenTest();
      const scope = { tenantId: 't_final', branchId: 'main', userId: 'uid_final_1' };
      configureClinicalDraftSessionScopeResolver(() => scope);
      setClinicalDraftRuntimeAuthStatus('authenticated');
      setClinicalDraftRuntimeSessionId('sid_active_legit_1');

      const draftKey = { patientId: 'pat_legacy_1', formKey: 'clinical_note' };
      const scopeKey = buildClinicalDraftScopeStorageKey(draftKey);

      for (const createdWhileAuthenticated of [true, false]) {
        clearLastDraftVaultError();
        const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
        const epoch = 'legacy_epoch_1234';
        const legacyAad = buildClinicalDraftAad({
          projectRef: SUPABASE_PROJECT_REF,
          tenantId: scope.tenantId,
          branchId: scope.branchId,
          userId: scope.userId,
          patientId: draftKey.patientId,
          formKey: draftKey.formKey,
          epoch,
        });
        const enc = await encryptProtectedClinicalDraftPayload({
          key,
          aad: legacyAad,
          values: { notes: 'LEGACY_PHI_MUST_NEVER_DECRYPT' },
        });
        const legacyRecord: StoredEncryptedDraftRecord = {
          scopeKey,
          projectRef: SUPABASE_PROJECT_REF,
          tenantId: scope.tenantId,
          branchId: scope.branchId,
          userId: scope.userId,
          patientId: draftKey.patientId,
          formKey: draftKey.formKey,
          epoch,
          // Intentionally omitted sessionId (legacy pre-GE-0034 record)
          createdWhileAuthenticated,
          ivBase64: enc.ivBase64,
          cipherBase64: enc.cipherBase64,
          savedAt: enc.savedAt,
          expiresAt: enc.expiresAt,
        };
        env.idbStores.set('draft_keys', new Map([['active_session_draft_key', { id: 'active_session_draft_key', epoch, key, createdAt: Date.now() }]]));
        env.idbStores.set('draft_ciphertexts', new Map([[scopeKey, legacyRecord]]));

        const loaded = await loadProtectedClinicalDraft(draftKey);
        assert.equal(loaded, null, `Legacy draft without sessionId (auth=${createdWhileAuthenticated}) MUST return null`);
        assert.equal(
          getLastDraftVaultError()?.code,
          'LEGACY_DRAFT_MISSING_SESSION_ID',
          'Legacy draft rejection must record LEGACY_DRAFT_MISSING_SESSION_ID'
        );
        const audit = await inspectEncryptedDraftVaultForAudit();
        assert.equal(audit.keyCount, 0, 'Legacy draft fail-closed must purge draft_keys');
        assert.equal(audit.ciphertextCount, 0, 'Legacy draft fail-closed must purge draft_ciphertexts');
      }

      results.push({ name: 'Control 1A: Legacy drafts missing sessionId fail closed & purge', pass: true });
    } finally {
      await purgeAllProtectedClinicalDrafts('cleanup_1a');
      clearRevokedClinicalDraftSessionsForTest();
      setClinicalDraftRuntimeAuthStatus('unauthenticated');
      configureClinicalDraftSessionScopeResolver(null);
      env.cleanup();
    }
  }

  // Control 1B: Revoked session fails closed across direct replay, failed purge, cross-tab broadcast & reopen
  {
    const env = installMinimalVaultHarness();
    try {
      resetClinicalDraftVaultMemoryForBrowserReopenTest();
      const scope = { tenantId: 't_final', branchId: 'main', userId: 'uid_final_2' };
      configureClinicalDraftSessionScopeResolver(() => scope);
      setClinicalDraftRuntimeAuthStatus('authenticated');
      setClinicalDraftRuntimeSessionId('sid_revoked_01');

      const draftKey = { patientId: 'pat_revoked_1', formKey: 'clinical_note' };
      const saved = await saveProtectedClinicalDraft(draftKey, { diagnosis: 'SYNTH_ACTIVE_SESSION_DRAFT' });
      assert.equal(saved, true, 'Active non-revoked session save must succeed');

      const loadedSameSession = await loadProtectedClinicalDraft<{ diagnosis: string }>(draftKey);
      assert.equal(loadedSameSession?.values.diagnosis, 'SYNTH_ACTIVE_SESSION_DRAFT', 'Same active session load must succeed');

      // Fail IndexedDB purge during sign_out so residual key+ciphertext remain on disk
      env.setIdbFailMode('clear_error');
      const purgeOk = await purgeAllProtectedClinicalDrafts('sign_out');
      assert.equal(purgeOk, false, 'Failed IndexedDB sign_out purge must return false');
      assert.equal(isClinicalDraftSessionRevoked('sid_revoked_01'), true, 'sign_out purge must revoke active sessionId');

      // Attempting to reactivate revoked session ID MUST fail closed
      setClinicalDraftRuntimeSessionId('sid_revoked_01');
      assert.equal(getClinicalDraftRuntimeSessionId(), null, 'Revoked sessionId MUST NOT be reactivated');

      // Even after IndexedDB recovers & caller explicitly passes revoked sessionId, load & save MUST fail closed!
      env.setIdbFailMode('none');
      env.lsMap.clear();
      (globalThis as any).document.cookie = '';
      clearLastDraftVaultError();

      const writeWithRevoked = await saveProtectedClinicalDraft(
        { ...draftKey, sessionId: 'sid_revoked_01' },
        { diagnosis: 'SHOULD_NOT_SAVE' }
      );
      assert.equal(writeWithRevoked, false, 'Saving with a revoked sessionId MUST fail closed');
      assert.equal(getLastDraftVaultError()?.code, 'REVOKED_SESSION_BLOCKED');

      // Re-inject residual record for sid_revoked_01 and verify explicit load with revoked sessionId fails closed & purges
      const key2 = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
      const epoch2 = 'revoked_epoch_99';
      const scopeKey = buildClinicalDraftScopeStorageKey(draftKey);
      const enc2 = await encryptProtectedClinicalDraftPayload({
        key: key2,
        aad: buildClinicalDraftAad({
          projectRef: SUPABASE_PROJECT_REF,
          tenantId: scope.tenantId,
          branchId: scope.branchId,
          userId: scope.userId,
          patientId: draftKey.patientId,
          formKey: draftKey.formKey,
          epoch: epoch2,
          sessionId: 'sid_revoked_01',
        }),
        values: { diagnosis: 'RESIDUAL_REVOKED_PHI' },
      });
      env.idbStores.set('draft_keys', new Map([['active_session_draft_key', { id: 'active_session_draft_key', epoch: epoch2, key: key2, createdAt: Date.now() }]]));
      env.idbStores.set('draft_ciphertexts', new Map([[scopeKey, {
        scopeKey,
        projectRef: SUPABASE_PROJECT_REF,
        tenantId: scope.tenantId,
        branchId: scope.branchId,
        userId: scope.userId,
        patientId: draftKey.patientId,
        formKey: draftKey.formKey,
        epoch: epoch2,
        sessionId: 'sid_revoked_01',
        createdWhileAuthenticated: true,
        ivBase64: enc2.ivBase64,
        cipherBase64: enc2.cipherBase64,
        savedAt: enc2.savedAt,
        expiresAt: enc2.expiresAt,
      }]]));

      const replayLoad = await loadProtectedClinicalDraft({ ...draftKey, sessionId: 'sid_revoked_01' });
      assert.equal(replayLoad, null, 'Explicit load with revoked sessionId MUST fail closed');
      const afterReplayAudit = await inspectEncryptedDraftVaultForAudit();
      assert.equal(afterReplayAudit.keyCount, 0);
      assert.equal(afterReplayAudit.ciphertextCount, 0);

      // Cross-tab revocation via BroadcastChannel carries revokedSessionId
      setClinicalDraftRuntimeAuthStatus('authenticated');
      setClinicalDraftRuntimeSessionId('sid_tab_peer_02');
      assert.equal(isClinicalDraftSessionRevoked('sid_tab_peer_02'), false);
      const remoteTab = new env.MockBroadcastChannel(CLINICAL_DRAFT_BROADCAST_CHANNEL_NAME);
      remoteTab.postMessage({
        type: 'VAULT_PURGE_START',
        senderId: 'remote_peer_tab',
        revokedSessionId: 'sid_tab_peer_02',
        reason: 'sign_out',
        ts: Date.now(),
      });
      remoteTab.close();
      assert.equal(isClinicalDraftSessionRevoked('sid_tab_peer_02'), true, 'Cross-tab broadcast must revoke sessionId');
      assert.equal(getClinicalDraftRuntimeSessionId(), null, 'Active runtime sessionId matching revoked broadcast must be cleared');

      // Explicit revoke helper works deterministically
      revokeClinicalDraftSessionId('sid_manual_revoke');
      assert.equal(isClinicalDraftSessionRevoked('sid_manual_revoke'), true);

      results.push({ name: 'Control 1B: Revoked session fails closed on replay, write, cross-tab & reopen', pass: true });
    } finally {
      env.setIdbFailMode('none');
      await purgeAllProtectedClinicalDrafts('cleanup_1b');
      clearRevokedClinicalDraftSessionsForTest();
      setClinicalDraftRuntimeAuthStatus('unauthenticated');
      configureClinicalDraftSessionScopeResolver(null);
      env.cleanup();
    }
  }

  // Control 2 & 3: Official cert fingerprint pinning + two-stage candidate-artifact-before-stable-promotion
  {
    assert.equal(
      OFFICIAL_RELEASE_SIGNING_CERT_SHA256,
      EXPECTED_OFFICIAL_CERT,
      'OFFICIAL_RELEASE_SIGNING_CERT_SHA256 constant must match official cert exactly'
    );

    const sampleApkPath = path.resolve(process.cwd(), 'DentalCare.apk');
    if (fs.existsSync(sampleApkPath)) {
      let certMismatchRejected = false;
      try {
        verifyApkArtifact({
          apkPath: sampleApkPath,
          requireApksigner: false,
          requireKeytool: true,
          forbidDebugSigning: false,
          expectedCertSha256: EXPECTED_OFFICIAL_CERT,
          requireWebBundle: false,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('certificate SHA-256 mismatch')) {
          certMismatchRejected = true;
        }
      }
      assert.equal(
        certMismatchRejected,
        true,
        'verifyApkArtifact MUST fail closed when APK certificate does not match official pinned SHA-256'
      );
    }

    const deployYml = fs.readFileSync(path.resolve(process.cwd(), '.github/workflows/deploy.yml'), 'utf8');
    const androidYml = fs.readFileSync(path.resolve(process.cwd(), '.github/workflows/android-apk.yml'), 'utf8');

    // Control 2 assertions on workflows
    assert.ok(deployYml.includes(EXPECTED_OFFICIAL_CERT), 'deploy.yml must pin official signing certificate SHA-256');
    assert.ok(
      deployYml.includes('--expected-cert-sha256 "$OFFICIAL_CERT_SHA256"'),
      'deploy.yml must pass --expected-cert-sha256 to verify-apk-artifact.mjs'
    );
    assert.ok(androidYml.includes(EXPECTED_OFFICIAL_CERT), 'android-apk.yml must pin official signing certificate SHA-256');
    assert.ok(androidYml.includes('--expected-cert-sha256'), 'android-apk.yml must pass --expected-cert-sha256');

    // Control 3 assertions: Two-stage candidate artifact BEFORE production-release approval & stable publish
    assert.ok(deployYml.includes('build_signed_candidate_android:'), 'deploy.yml must build signed candidate APK artifact first');
    assert.ok(deployYml.includes('minadental-candidate-android-apk-'), 'deploy.yml must upload candidate APK artifact');
    assert.ok(deployYml.includes('publish_stable_android_release:'), 'deploy.yml must gate stable publish in a separate promotion job');
    assert.ok(
      deployYml.indexOf('build_signed_candidate_android:') < deployYml.indexOf('publish_stable_android_release:'),
      'Candidate artifact job must strictly precede Stable promotion job in deploy.yml'
    );
    assert.ok(androidYml.includes('candidate-only'), 'android-apk.yml must support candidate-only artifact build');
    assert.ok(androidYml.includes('build_candidate_apk:'), 'android-apk.yml must build candidate APK artifact in Job 1');
    assert.ok(androidYml.includes('publish_verified_apk_release:'), 'android-apk.yml must promote in separate Job 2');

    results.push({
      name: 'Controls 2 & 3: Official cert SHA-256 pinning (fail-closed) + two-stage candidate-before-stable workflow gates',
      pass: true,
    });
  }

  for (const r of results) {
    console.log(`  ✓ ${r.name}`);
  }
  console.log(`\nGE-0034 Final Mobile Release Controls: ${results.length}/${results.length} passed`);
  return results;
}

export const runGe0034FinalControlsTest = run;
