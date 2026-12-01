import { createServer } from 'vite';

const server = await createServer({
  server: { middlewareMode: true, watch: null, hmr: false },
  appType: 'custom',
  logLevel: 'silent',
});

let exitCode = 0;

try {
  const v4Mod = await server.ssrLoadModule('/tests/v4-production.test.ts');
  const v5Mod = await server.ssrLoadModule('/tests/v5-reliability.test.ts');
  const v7Mod = await server.ssrLoadModule('/tests/v7-update-engine.test.ts');
  const v8Mod = await server.ssrLoadModule('/tests/v8-release-assurance.test.ts');
  const v9Mod = await server.ssrLoadModule('/tests/v9-resilient-boot.test.ts');
  const v10Mod = await server.ssrLoadModule('/tests/v10-architecture.test.ts');
  const v11Mod = await server.ssrLoadModule('/tests/v11-supabase-foundation.test.ts');
  const v12Mod = await server.ssrLoadModule('/tests/v12-membership-auth.test.ts');
  const uxMod = await server.ssrLoadModule('/tests/global-ux-audit.test.ts');
  const v13Mod = await server.ssrLoadModule('/tests/v13-universal-platform.test.ts');
  const v14Mod = await server.ssrLoadModule('/tests/v14-clinical-workflow-integrity.test.ts');
  const v15Mod = await server.ssrLoadModule('/tests/v15-clinical-record-patient-safety.test.ts');
  const v16Mod = await server.ssrLoadModule('/tests/v16-financial-intelligence.test.ts');
  const ge0002Mod = await server.ssrLoadModule('/tests/ge0002-p0-recovery.test.ts');
  const ge0003Mod = await server.ssrLoadModule('/tests/ge0003-intelligent-shell.test.ts');
  const ge0004Mod = await server.ssrLoadModule('/tests/ge0004-adaptive-foundation.test.ts');
  const ge0005Mod = await server.ssrLoadModule('/tests/ge0005-mandatory-acceptance.test.ts');
  const ge0006Mod = await server.ssrLoadModule('/tests/ge0006-release-recovery.test.ts');
  const ge0007Mod = await server.ssrLoadModule('/tests/ge0007-universal-install.test.ts');
  const ge0008Mod = await server.ssrLoadModule('/tests/ge0008-edge-mascot-release.test.ts');
  const p0Mod = await server.ssrLoadModule('/tests/p0-architecture-accessibility.test.ts');
  const ge0035Mod = await server.ssrLoadModule('/tests/ge0035-adaptive-shell.test.ts');
  const ge0036eMod = await server.ssrLoadModule('/tests/ge0036e-integrity-and-hygiene.test.ts');
  const ge0036f01Mod = await server.ssrLoadModule('/tests/ge0036f01-safety-and-contracts.test.ts');
  const ge0036f02Mod = await server.ssrLoadModule('/tests/ge0036f02-boundary-and-pilot.test.ts');
  const ge0036f03Mod = await server.ssrLoadModule('/tests/ge0036f03-navigation-race-and-phi.test.ts');
  const p0Inc004Mod = await server.ssrLoadModule('/tests/p0-incident004-runtime-capability-and-purge.test.ts');
  const ge0036f04Mod = await server.ssrLoadModule('/tests/ge0036f04-governance-and-modular-closure.test.ts');

  const v4Results = await v4Mod.runAllV4ProductionTests();
  const v5Results = await v5Mod.runAllV5ReliabilityTests();
  const v7Results = await v7Mod.runAllV7UpdateEngineTests();
  const v8Results = await v8Mod.runAllV8ReleaseAssuranceTests();
  const v9Results = await v9Mod.runAllV9ResilientBootTests();
  const v10Results = await v10Mod.runAllV10ArchitectureTests();
  const v11ModResults = await v11Mod.runAllV11SupabaseFoundationTests();
  const v12ModResults = await v12Mod.runAllV12MembershipAuthTests();
  const uxResults = await uxMod.runAllGlobalUxAuditTests();
  const v13Results = await v13Mod.runAllV13UniversalPlatformTests();
  const v14Results = await v14Mod.runAllV14ClinicalWorkflowIntegrityTests();
  const v15Results = await v15Mod.runAllV15ClinicalRecordPatientSafetyTests();
  const v16Results = await v16Mod.runAllV16FinancialIntelligenceTests();
  const ge0002Results = await ge0002Mod.runAllGe0002P0RecoveryTests();
  const ge0003Results = await ge0003Mod.runAllGe0003IntelligentShellTests();
  const ge0004Results = await ge0004Mod.runAllGe0004AdaptiveFoundationTests();
  const ge0005Results = await ge0005Mod.runAllGe0005MandatoryAcceptanceTests();
  const ge0006Results = await ge0006Mod.runAllGe0006ReleaseRecoveryTests();
  const ge0007Results = await ge0007Mod.runAllGe0007UniversalInstallTests();
  const ge0008Results = await ge0008Mod.runAllGe0008EdgeMascotReleaseTests();
  const p0Results = await p0Mod.runAllP0ArchitectureAccessibilityTests();
  const ge0035Results = await ge0035Mod.runAllGe0035AdaptiveShellTests();
  const ge0036eResults = await ge0036eMod.runAllGe0036eIntegrityAndHygieneTests();
  const ge0036f01Results = await ge0036f01Mod.runAllGe0036f01SafetyAndContractTests();
  const ge0036f02Results = await ge0036f02Mod.runAllGe0036f02BoundaryAndPilotTests();
  const ge0036f03Results = await ge0036f03Mod.runAllGe0036f03NavigationAndPrePushTests();
  const p0Inc004Results = await p0Inc004Mod.runAllP0Incident004Tests();
  const ge0036f04Results = await ge0036f04Mod.runAllGe0036f04GovernanceAndModularTests();
  const allResults = [
    ...v4Results,
    ...v5Results,
    ...v7Results,
    ...v8Results,
    ...v9Results,
    ...v10Results,
    ...v11ModResults,
    ...v12ModResults,
    ...uxResults,
    ...v13Results,
    ...v14Results,
    ...v15Results,
    ...v16Results,
    ...ge0002Results,
    ...ge0003Results,
    ...ge0004Results,
    ...ge0005Results,
    ...ge0006Results,
    ...ge0007Results,
    ...ge0008Results,
    ...p0Results,
    ...ge0035Results,
    ...ge0036eResults,
    ...ge0036f01Results,
    ...ge0036f02Results,
    ...ge0036f03Results,
    ...p0Inc004Results,
    ...ge0036f04Results,
  ];

  let passed = 0;
  let failed = 0;

  for (const r of allResults) {
    if (r.passed) {
      passed += 1;
      console.log(`✔ ${r.name}`);
    } else {
      failed += 1;
      console.error(`✖ ${r.name}\n  ${r.error}`);
    }
  }

  console.log(
    `\nProduction-Import Tests (V4..V16 + GE-0002..GE-0008 + P0): ${passed} passed, ${failed} failed (total ${allResults.length})`
  );
  if (failed > 0) {
    exitCode = 1;
  }
} finally {
  await server.close();
}

process.exit(exitCode);
