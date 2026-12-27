import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { initProject, approveCurrentGate, getStatus } from '../lib/project-core.mjs';
import { briefing, criticalInterview, projectBrief } from '../test/fixtures/briefing-example.mjs';

// This helper creates its own disposable directory; it never accepts a project path.
const root = mkdtempSync(resolve(tmpdir(), 'mawa-setup-example-'));
execFileSync('git', ['init', '-q'], { cwd: root });
execFileSync('git', ['config', 'user.name', 'MAWA Fixture'], { cwd: root });
execFileSync('git', ['config', 'user.email', 'fixture@example.invalid'], { cwd: root });
initProject(root, { name: 'EXEMPLO FICTÍCIO — teste de setup', language: 'pt-BR', rawContent: briefing() });
approveCurrentGate(root, 'TESTE: aprovação simulada do briefing inicial.');
writeFileSync(resolve(root, 'docs/mawa/interviews/critical-briefing.md'), criticalInterview());
writeFileSync(resolve(root, 'docs/mawa/analysis/project-brief.md'), projectBrief());
approveCurrentGate(root, 'TESTE: entrevista e aprovação simuladas.');
if (getStatus(root).currentStage !== 'setup') throw new Error('Fixture did not reach setup.');
console.log(`\nProjeto fictício criado: ${root}\nEtapa atual: setup\n\nPróximos passos:\n  cd ${root}\n  node ${resolve(import.meta.dirname, '../bin/mawa.mjs')} setup\n\nAs aprovações anteriores são simuladas. Use este diretório somente para testes.`);
