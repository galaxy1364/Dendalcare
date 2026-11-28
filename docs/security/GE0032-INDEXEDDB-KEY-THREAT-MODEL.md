# GE-0032 — Formal Threat Model: IndexedDB Clinical Draft Vault & Key Storage

- **Component:** `src/services/security/clinicalDraftVault.ts` (`MinaDentalClinicalDraftVault_v1__<projectRef>`)
- **Cryptographic Primitive:** WebCrypto `AES-GCM` (256-bit symmetric key, 96-bit CSPRNG IV per save, 128-bit authentication tag)
- **Key Storage Mechanism:** Non-extractable `CryptoKey` (`extractable = false`, usages `['encrypt', 'decrypt']`) persisted via structured clone in IndexedDB object store `draft_keys`, separate from `draft_ciphertexts`
- **Additional Authenticated Data (AAD):** `v1|<projectRef>|<tenantId>|<branchId>|<userId>|<patientId>|<formKey>|<authEpoch>[|<opaqueSessionId>]`
- **Bounded Lifetime:** 15-minute default TTL (`DEFAULT_PROTECTED_DRAFT_TTL_MS = 900_000`)

---

## 1. Security Properties & Threats Mitigated (What This Design PROTECTS Against)

| Threat Scenario | Protection Mechanism | Verified Evidence |
|---|---|---|
| **Plaintext PHI exposure in Web Storage / URLs / Cookies** | Clinical drafts never touch `localStorage`, `sessionStorage`, `document.cookie`, or query strings. Ciphertext only is written to IndexedDB `draft_ciphertexts`. | `P0-GE0032 #18` scans serialized `draft_ciphertexts` & `draft_keys` for zero plaintext tokens. |
| **Raw key exfiltration via JS API (`exportKey`)** | Key is generated with `extractable = false`. Browser WebCrypto engine enforces that neither `crypto.subtle.exportKey('raw', key)` nor `exportKey('jwk', key)` can reveal key bytes. | `P0-GE0032 #18` asserts both `exportKey('raw')` and `exportKey('jwk')` reject. |
| **Cross-Patient / Cross-Branch / Cross-User / Cross-Tenant Replay** | Every encryption binds AAD to `(projectRef, tenantId, branchId, userId, patientId, formKey, epoch, opaqueSessionId)`. Copying ciphertext to another patient, branch, or session fails GCM tag authentication. | `P0-GE0032 #18` & `P0-GE0034 #20` verify cross-patient and cross-session AAD return `null`. |
| **Ciphertext Tampering / Corruption** | 128-bit GCM authentication tag detects any bit-flip in ciphertext, IV, or AAD and purges corrupted drafts fail-closed. | `P0-GE0032 #18` verifies bit-flipped ciphertext returns `null`. |
| **Post-Logout / Post-Expiry / User-Switch Access** | `purgeAllProtectedClinicalDrafts()` synchronously increments `purgeEpochCounter`, aborts any in-flight async save across every `await` boundary (including synchronous pre-await fencing), rotates `cachedEpoch`, clears RAM, and wipes both `draft_keys` and `draft_ciphertexts` (cryptographic erasure). | `P0-GE0031 #16` (in-flight race) + `P0-GE0032 #18` (post-logout erasure: `keyCount=0, ciphertextCount=0`). |
| **False Durability on IndexedDB Failure** | Real `idbPut` / `tx.onerror` / `tx.onabort` failures return `false` and emit `minadental-draft-vault-error` instead of pretending the draft was saved. | `P0-GE0031 #16` verifies failed `put` emits `INDEXEDDB_CIPHER_PUT_FAILED` and returns `false`. |
| **Incomplete / Failed Logout Purge & Residual Data Recovery Across Browser Reopen (GE-0033)** | `purgeAllProtectedClinicalDrafts()` returns a real `Promise<boolean>`, attempts key-delete + key-tombstone + `deleteDatabase()` fallback, verifies `0` residual keys and `0` residual ciphertexts via `idbCount`, records `INDEXEDDB_PURGE_FAILED` if anything remains, and sets a non-PHI pending-purge sentinel. On reopen, `loadProtectedClinicalDraft()` / `saveProtectedClinicalDraft()` fail closed (`PURGE_INCOMPLETE_RECOVERY_BLOCKED`) and automatically retry deferred purge until stores are verified empty. | `P0-GE0033 #19` verifies `purgeAllProtectedClinicalDrafts() === false`, zero PHI in sentinel, blocked recovery before/after reopen, and deferred purge cleanup. |
| **Simultaneous IndexedDB + LocalStorage Failure & Total Storage Failure Across Reopen (GE-0034)** | When IndexedDB purge AND `localStorage` fail simultaneously (e.g. `QuotaExceededError` / disabled storage), the vault writes a zero-PHI pending-purge fence across backup persistent channels (`document.cookie` `SameSite=Strict`, Web `CacheStorage`, `sessionStorage`) plus an IndexedDB revoked key tombstone. If ALL persistent fence channels fail simultaneously, the vault emits `PURGE_SENTINEL_STORAGE_FAILED`, AND cryptographic `opaqueSessionId` binding in `StoredEncryptedDraftRecord` + AES-GCM AAD mathematically guarantees fail-closed rejection & auto-purge upon reopen into an unauthenticated state or new login session. | `P0-GE0034 #20` (dual IDB+LocalStorage failure via cookie fence + total IDB/LS/SS/Cookie apocalypse via `sessionId` AAD binding) + Playwright E2E `ge0029-stabilization.spec.ts` Test #8 (Chromium & WebKit). |
| **Multi-Tab Revocation Race (GE-0034)** | `purgeAllProtectedClinicalDrafts()` immediately broadcasts `VAULT_PURGE_START`, `VAULT_PURGE_FAILED`, and `VAULT_PURGE_COMPLETE` over `BroadcastChannel` (`minadental-clinical-draft-vault-v1__<projectRef>`) plus `window` `storage` event fallback. Sibling tabs immediately bump `purgeEpochCounter`, clear RAM/key handles, wipe `FormEngine` volatile drafts (`minadental-draft-vault-purged`), and set `purgeIncompleteBlocked = true` on purge failure without requiring a reload. | `P0-GE0034 #20` + real 3-tab Playwright E2E `ge0029-stabilization.spec.ts` Test #8 (Tab 1 author -> Tab 2 dual-failure sign-out -> Tab 1 immediate revocation -> Tab 3 reopen zero recovery & deferred purge). |

---

## 2. Explicit Residual Threats (What IndexedDB Non-Extractable Keys DO NOT Protect Against)

To avoid security theater, the following threats are **OUT OF SCOPE** of client-side IndexedDB key storage alone and require compensating platform/application controls:

1. **Active Same-Origin XSS During an Open Authenticated Session:**
   - Although an XSS script **cannot** call `exportKey()` to steal the raw AES key bytes, an attacker executing JavaScript in the same origin *while the user is signed in and the key is present in IndexedDB* **can** read the `CryptoKey` handle from `draft_keys` and invoke `crypto.subtle.decrypt(...)` on `draft_ciphertexts` (or read form inputs directly from the live DOM/React state).
   - **Compensating Controls:**
     - Strict React escaping (zero `dangerouslySetInnerHTML` on clinical/user inputs).
     - Content Security Policy (CSP) restricting script origins and blocking inline eval.
     - Short 15-minute draft TTL + immediate purge on submit, logout, user switch, branch switch, or session expiry.
2. **Physical / OS-Level Compromise of an Unlocked Device While Session Is Active:**
   - An attacker with full OS-level access to an unlocked user profile (or browser debugger attached to the live tab) before logout/expiry can access the browser profile's IndexedDB database and OS-wrapped key storage.
   - **Compensating Controls:**
     - Automatic session timeout & cryptographic erasure (`purgeAuthenticatedDraftsIfSessionExpired()`).
     - Clinic operational policy: OS screen lock, per-staff OS accounts or mandatory sign-out between shared-workstation shifts.
3. **Browser Incognito / Storage Quota Eviction:**
   - Browsers may evict IndexedDB under storage pressure or private-browsing rules; the vault fails honestly (emits `DraftVaultFailureInfo`) rather than falling back to plaintext `localStorage`.

---

## 3. Architectural Boundary Summary

- **Authoritative System of Record:** Server-side PostgreSQL (Supabase) protected by `FORCE ROW LEVEL SECURITY` and transactional RPCs — **never** the browser draft vault.
- **Role of `clinicalDraftVault`:** Short-lived (<= 15 min) encrypted crash/disconnect recovery buffer for unsaved clinical forms, scoped strictly to the active authenticated session and cryptographically erased upon session termination.
