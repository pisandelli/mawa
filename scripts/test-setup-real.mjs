import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { approveCurrentGate, auditProject } from '../lib/project-core.mjs';
import { createSetupPlan, executeSetupScaffold, applyNuxtConfigPatch, executeSetupDependencies, executeSetupValidations, verifySetupRoute } from '../lib/stack-core.mjs';

// Test only: creates its own temporary project and simulates the human approvals.
const fixture = execFileSync(process.execPath, [resolve(import.meta.dirname, 'create-setup-test.mjs')], { encoding: 'utf8' });
const root = /^Projeto fictício criado: (.+)$/m.exec(fixture)?.[1];
if (!root) throw new Error('Fixture did not report its project directory.');
console.log(`Projeto temporário: ${root}`);
try {
  console.log('Preparando e aprovando plano de teste...');
  createSetupPlan(root, { appRoot: 'web', templateLanguage: 'pug' });
  approveCurrentGate(root, 'TESTE: aprovação simulada do plano.');
  console.log('Executando scaffold...');
  executeSetupScaffold(root, { confirmed: true });
  console.log('Aplicando patch...');
  applyNuxtConfigPatch(root, { confirmed: true });
  console.log('Instalando dependências...');
  executeSetupDependencies(root, { confirmed: true });
  console.log('Executando typecheck e lint...');
  executeSetupValidations(root, { confirmed: true });
  console.log('Verificando servidor e rota...');
  await verifySetupRoute(root, { confirmed: true });
  const result = approveCurrentGate(root, 'TESTE: aprovação simulada do setup.');
  const issues = auditProject(root);
  if (issues.length) throw new Error(`Audit failed: ${issues.join('; ')}`);
  const dirty = execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' });
  if (dirty.trim()) throw new Error(`Unexpected uncommitted files:\n${dirty}`);
  console.log(`Setup validado; etapa: ${result.currentStage}; commit: ${result.commit}`);
} catch (error) {
  console.error(`Teste falhou em ${root}: ${error.message}`);
  process.exitCode = 1;
}
