import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { basename, dirname, relative, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const sourceRoot = resolve(import.meta.dirname, '..');
const packageInfo = JSON.parse(readFileSync(resolve(sourceRoot, 'package.json'), 'utf8'));
export const ENGINE_VERSION = packageInfo.version;
export const RAW_STAGE = 'raw-briefing';
const rawHeadings = {
  'pt-BR': ['# Raw Briefing', '## Problema', '## Pessoas envolvidas', '## Resultado desejado', '## Contexto, restrições e referências'],
  en: ['# Raw Briefing', '## Problem', '## People involved', '## Desired outcome', '## Context, constraints, and references'],
};
const briefingHeadings = {
  'pt-BR': [
    '# Project Brief', '## Nome do projeto', '## Elevator pitch', '## Problema e métrica de sucesso',
    '## Usuários e papéis', '## Escopo e prioridades', '## Não-escopo explícito',
    '## Regras de negócio e exceções', '## UX, acessibilidade e canais',
    '## Dados, ownership e integrações', '## Autenticação, autorização e privacidade',
    '## Restrições operacionais', '## Hipóteses, perguntas abertas e riscos',
    '## Critérios de aceite', '## Readiness para discovery',
  ],
  en: [
    '# Project Brief', '## Project name', '## Elevator pitch', '## Problem and success metric',
    '## Users and roles', '## Scope and priorities', '## Explicit non-goals',
    '## Business rules and exceptions', '## UX, accessibility, and channels',
    '## Data, ownership, and integrations', '## Authentication, authorization, and privacy',
    '## Operational constraints', '## Assumptions, open questions, and risks',
    '## Acceptance criteria', '## Discovery readiness',
  ],
};
const coverageTopics = {
  'pt-BR': [
    'Problema e métrica de sucesso', 'Usuários e papéis', 'Escopo e não-escopo', 'Regras e exceções',
    'Dados e ownership', 'Autorização e privacidade', 'Integrações e dependências',
    'UX, acessibilidade e canais', 'Restrições operacionais', 'Riscos e critérios de aceite',
  ],
  en: [
    'Problem and success metric', 'Users and roles', 'Scope and non-goals', 'Rules and exceptions',
    'Data and ownership', 'Authorization and privacy', 'Integrations and dependencies',
    'UX, accessibility, and channels', 'Operational constraints', 'Risks and acceptance criteria',
  ],
};

export class MawaError extends Error {
  constructor(message, code = 'MAWA_ERROR', details = []) {
    super(message); this.code = code; this.details = details;
  }
}

const now = () => new Date().toISOString();
const mpath = (root, ...parts) => resolve(root, '.mawa', ...parts);
const dpath = (root, ...parts) => resolve(root, 'docs', 'mawa', ...parts);
const rel = (root, path) => relative(root, path).replaceAll('\\', '/');
const hash = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const write = (path, value) => {
  mkdirSync(dirname(path), { recursive: true });
  const temporary = path + '.tmp';
  writeFileSync(temporary, value);
  renameSync(temporary, path);
};
const writeJson = (path, value) => write(path, JSON.stringify(value, null, 2) + '\n');
const template = (name, language) => {
  const locale = language === 'en' ? 'en' : 'pt-BR';
  return readFileSync(resolve(sourceRoot, 'templates', 'core', `${name}.${locale}.md`), 'utf8');
};
const git = (root, args) => spawnSync('git', args, { cwd: root, encoding: 'utf8' });
const gitOk = (root, args) => git(root, args).status === 0;
const manifestPath = (root) => mpath(root, 'manifest.json');
const statePath = (root) => mpath(root, 'state.json');

function requireGit(root, initializeGit) {
  if (!gitOk(root, ['rev-parse', '--is-inside-work-tree'])) {
    if (!initializeGit) throw new MawaError('Git is required for an auditable MAWA project. Initialize Git and run mawa init again.', 'GIT_REQUIRED');
    const result = git(root, ['init']);
    if (result.status !== 0) throw new MawaError(`Could not initialize Git: ${result.stderr.trim()}`, 'GIT_INIT_FAILED');
  }
  const name = git(root, ['config', 'user.name']).stdout.trim();
  const email = git(root, ['config', 'user.email']).stdout.trim();
  if (!name || !email) throw new MawaError('Git author identity is missing. Configure user.name and user.email before using MAWA approvals.', 'GIT_IDENTITY_REQUIRED');
}

function ensureNoInitializationConflict(root) {
  if (existsSync(manifestPath(root))) throw new MawaError('MAWA is already initialized in this project. Run mawa status instead.', 'ALREADY_INITIALIZED');
  if (existsSync(mpath(root))) throw new MawaError('.mawa already exists. Move or review it before initializing MAWA.', 'OPERATIONAL_CONFLICT');
  if (existsSync(dpath(root))) throw new MawaError('docs/mawa already exists. Move or review it before initializing MAWA.', 'DOCUMENTATION_CONFLICT');
}

function appendEvent(root, type, data = {}) {
  const path = mpath(root, 'audit', 'events.jsonl');
  mkdirSync(dirname(path), { recursive: true });
  appendFileSync(path, JSON.stringify({ at: now(), type, ...data }) + '\n');
}

function writeProjectStatus(root, manifest, state) {
  const portuguese = manifest.language.documentation !== 'en';
  const handoff = handoffPath(root, state.currentStage);
  const next = state.currentStage === RAW_STAGE
    ? portuguese ? 'Complete e revise `docs/mawa/intake/raw-briefing.md`, depois execute `mawa approve`.' : 'Complete and review `docs/mawa/intake/raw-briefing.md`, then run `mawa approve`.'
    : state.currentStage === 'briefing'
      ? portuguese ? 'Execute `mawa context` e inicie a entrevista crítica do briefing.' : 'Run `mawa context` and begin the critical briefing interview.'
      : state.currentStage === 'setup'
        ? state.gates.setupPlan === 'pending'
          ? portuguese ? 'Revise `docs/mawa/setup/setup-plan.md` e execute `mawa approve` quando concordar com o plano.' : 'Review `docs/mawa/setup/setup-plan.md` and run `mawa approve` when you agree with the plan.'
          : portuguese ? 'Execute `mawa setup` para gerar um diagnóstico e plano de setup revisável.' : 'Run `mawa setup` to generate a diagnostic and reviewable setup plan.'
        : state.currentStage === 'setup-apply'
          ? portuguese ? 'Execute `mawa setup apply` e revise as evidências; depois execute `mawa approve`.' : 'Run `mawa setup apply` and review the evidence; then run `mawa approve`.'
        : portuguese ? 'Execute `mawa next` para ver as instruções da etapa atual.' : 'Run `mawa next` for the current stage instructions.';
  const labels = portuguese
    ? { title: 'Status do projeto MAWA', project: 'Projeto', stage: 'Etapa atual', next: 'Próxima ação', handoff: 'Handoff para o agente', audit: 'Auditoria', auditText: 'Execute `mawa audit` antes de declarar uma etapa concluída.' }
    : { title: 'MAWA Project Status', project: 'Project', stage: 'Current stage', next: 'Next action', handoff: 'Agent handoff', audit: 'Audit', auditText: 'Run `mawa audit` before declaring a stage complete.' };
  const handoffText = existsSync(handoff)
    ? portuguese ? `Leia \`${rel(root, handoff)}\` antes de delegar esta etapa a um agente.` : `Read \`${rel(root, handoff)}\` before delegating this stage to an agent.`
    : portuguese ? 'Nenhum handoff foi gerado para esta etapa.' : 'No handoff has been generated for this stage.';
  write(dpath(root, 'project-status.md'), `# ${labels.title}\n\n## ${labels.project}\n\n${manifest.project.name}\n\n## ${labels.stage}\n\n${state.currentStage}\n\n## ${labels.next}\n\n${next}\n\n## ${labels.handoff}\n\n${handoffText}\n\n## ${labels.audit}\n\n${labels.auditText}\n`);
}

function agentEntry(language) {
  return language === 'en'
    ? '# MAWA Project\n\nRun `mawa status` and `mawa context` before material work. Respect human gates. Read `docs/mawa/agent-contract.md`.\n'
    : '# Projeto MAWA\n\nExecute `mawa status` e `mawa context` antes de trabalho material. Respeite os gates humanos. Leia `docs/mawa/agent-contract.md`.\n';
}

function snapshotCore(root, language) {
  for (const name of ['raw-briefing', 'critical-briefing', 'project-brief', 'agent-contract', 'operating-playbook']) {
    write(mpath(root, 'snapshots', 'templates', `${name}.md`), template(name, language));
  }
  for (const name of ['manifest.schema.json', 'decision.schema.json', 'stack-template.schema.json', 'dependency-catalog.schema.json']) {
    write(mpath(root, 'snapshots', 'schemas', name), readFileSync(resolve(sourceRoot, 'schemas', name), 'utf8'));
  }
}

function commitPaths(root, paths, message) {
  const staged = git(root, ['diff', '--cached', '--quiet', '--', ...paths]);
  if (staged.status === 1) throw new MawaError('MAWA will not commit while its target files already contain staged changes. Review or unstage them first.', 'STAGED_CONFLICT');
  if (staged.status !== 0) throw new MawaError(`Could not inspect staged changes: ${staged.stderr.trim()}`, 'GIT_PREFLIGHT_FAILED');
  const add = git(root, ['add', '--', ...paths]);
  if (add.status !== 0) throw new MawaError(`Could not stage MAWA evidence: ${add.stderr.trim()}`, 'GIT_STAGE_FAILED');
  const commit = git(root, ['commit', '--only', '-m', message, '--', ...paths]);
  if (commit.status !== 0) {
    git(root, ['restore', '--staged', '--', ...paths]);
    throw new MawaError(`Could not create the MAWA audit commit: ${(commit.stderr || commit.stdout).trim()}`, 'GIT_COMMIT_FAILED');
  }
  return git(root, ['rev-parse', 'HEAD']).stdout.trim();
}

function commitDeletedPaths(root, paths, message) {
  const staged = git(root, ['diff', '--cached', '--quiet', '--', ...paths]);
  if (staged.status === 1) throw new MawaError('MAWA will not abort while its target files already contain staged changes. Review or unstage them first.', 'STAGED_CONFLICT');
  if (staged.status !== 0) throw new MawaError(`Could not inspect staged changes: ${staged.stderr.trim()}`, 'GIT_PREFLIGHT_FAILED');
  const add = git(root, ['add', '-u', '--', ...paths]);
  if (add.status !== 0) throw new MawaError(`Could not stage MAWA removal: ${add.stderr.trim()}`, 'GIT_STAGE_FAILED');
  const commit = git(root, ['commit', '--only', '-m', message, '--', ...paths]);
  if (commit.status !== 0) {
    git(root, ['restore', '--staged', '--', ...paths]);
    throw new MawaError(`Could not create the MAWA abort commit: ${(commit.stderr || commit.stdout).trim()}`, 'GIT_COMMIT_FAILED');
  }
  return git(root, ['rev-parse', 'HEAD']).stdout.trim();
}

function restore(path, previous) {
  if (previous === null) rmSync(path, { force: true });
  else write(path, previous);
}

function evidence(root, paths) {
  return paths.map((path) => ({ path: rel(root, path), sha256: hash(path) }));
}

function contentOrNull(path) { return existsSync(path) ? readFileSync(path, 'utf8') : null; }

function capture(paths) {
  return new Map(paths.map((path) => [path, contentOrNull(path)]));
}

function restoreAll(previous) {
  for (const [path, content] of previous) restore(path, content);
}

function hasPlaceholder(content) {
  return /^\s*\[[^\]]+\]\s*$/m.test(content);
}

function sectionContent(content, heading, nextHeading) {
  const start = content.indexOf(heading);
  if (start < 0) return null;
  const end = nextHeading ? content.indexOf(nextHeading, start + heading.length) : content.length;
  return content.slice(start + heading.length, end < 0 ? content.length : end).trim();
}

function criticalInterviewPath(root) { return dpath(root, 'interviews', 'critical-briefing.md'); }
function projectBriefPath(root) { return dpath(root, 'analysis', 'project-brief.md'); }
function setupPlanPath(root) { return dpath(root, 'setup', 'setup-plan.md'); }
function setupDoctorPath(root) { return dpath(root, 'setup', 'doctor-report.md'); }
function setupSelectionPath(root) { return mpath(root, 'setup', 'selection.json'); }
function handoffPath(root, stage) { return dpath(root, 'handoffs', `${stage}-agent.md`); }

function handoffContent(manifest, stage) {
  const portuguese = manifest.language.documentation !== 'en';
  const content = {
    [RAW_STAGE]: portuguese
      ? `# Handoff para o agente MAWA — Raw Briefing

## Objetivo atual

Ajude a pessoa a registrar o contexto inicial sem transformar ideias incompletas em decisões inventadas.

## Leia primeiro

- \`docs/mawa/intake/raw-briefing.md\`
- \`docs/mawa/agent-contract.md\`

## Comportamento obrigatório

1. Preserve fatos, dúvidas e referências fornecidos pela pessoa.
2. Não gere Project Brief, specs, setup, layout ou código.
3. Se houver uma lacuna material, faça uma pergunta curta e registre a resposta no Raw Briefing.
4. Oriente a aprovação somente quando o Raw Briefing representar o ponto de partida real.
`
      : `# MAWA agent handoff — Raw Briefing

## Current objective

Help the person capture initial context without turning incomplete ideas into invented decisions.

## Read first

- \`docs/mawa/intake/raw-briefing.md\`
- \`docs/mawa/agent-contract.md\`

## Required behavior

1. Preserve facts, uncertainties, and references supplied by the person.
2. Do not generate a Project Brief, specs, setup, layout, or code.
3. When a material gap exists, ask one short question and record the answer in the Raw Briefing.
4. Suggest approval only when the Raw Briefing represents the real starting point.
`,
    briefing: portuguese
      ? `# Handoff para o agente MAWA — Entrevista crítica

## Objetivo atual

Transformar o Raw Briefing em entendimento confiável para discovery, sem assumir detalhes materiais.

## Leia primeiro

- \`docs/mawa/intake/raw-briefing.md\`
- \`docs/mawa/interviews/critical-briefing.md\`
- \`docs/mawa/analysis/project-brief.md\`
- \`docs/mawa/agent-contract.md\`

## Comportamento obrigatório

1. Faça **uma pergunta bloqueante por vez**.
2. Registre pergunta, resposta humana, challenge, decisão e estado no ledger.
3. Cubra todos os temas da matriz com evidência; diferencie resolvido, adiado e não aplicável.
4. Atualize o Project Brief apenas com evidência da entrevista.
5. Não inicie discovery, stack, arquitetura, specs, layout ou código.

## Conclusão da etapa

Quando não houver bloqueios abertos, peça revisão humana dos dois documentos. A pessoa, não o agente, executa \`mawa approve\`.

## Primeira resposta esperada

Apresente brevemente o que entendeu do Raw Briefing e faça a pergunta bloqueante mais importante que falta responder.
`
      : `# MAWA agent handoff — Critical interview

## Current objective

Turn the Raw Briefing into reliable discovery input without assuming material details.

## Read first

- \`docs/mawa/intake/raw-briefing.md\`
- \`docs/mawa/interviews/critical-briefing.md\`
- \`docs/mawa/analysis/project-brief.md\`
- \`docs/mawa/agent-contract.md\`

## Required behavior

1. Ask **one blocking question at a time**.
2. Record the human answer, challenge, decision, and status in the ledger.
3. Cover every matrix topic with evidence; distinguish resolved, deferred, and not applicable.
4. Update the Project Brief only from interview evidence.
5. Do not start discovery, stack selection, architecture, specs, layout, or code.

## Stage completion

When no blockers remain, ask for human review of both documents. The person, not the agent, runs \`mawa approve\`.

## Expected first response

Briefly state what you understood from the Raw Briefing and ask the most important unanswered blocking question.
`,
    setup: portuguese
      ? `# Handoff para o agente MAWA — Plano de setup

## Objetivo atual

Criar ou revisar um plano de setup verificável para a stack selecionada.

## Comportamento obrigatório

1. Execute \`mawa doctor\` apenas para inspeção, quando necessário.
2. Conduza a pessoa pelo \`mawa setup\`; confirme diretório da aplicação, linguagem de template e opções de UI.
3. Não instale pacotes, não crie scaffold e não altere \`nuxt.config.ts\`.
4. Após o plano existir, explique receitas, versões, fonte da UI, conflitos e evidências de validação.
5. A pessoa revisa e executa \`mawa approve\` para congelar o plano.
`
      : `# MAWA agent handoff — Setup plan

## Current objective

Create or review a verifiable setup plan for the selected stack.

## Required behavior

1. Run \`mawa doctor\` only for inspection when needed.
2. Guide the person through \`mawa setup\`; confirm app directory, template language, and UI options.
3. Do not install packages, scaffold an app, or modify \`nuxt.config.ts\`.
4. Once the plan exists, explain recipes, versions, UI source, conflicts, and validation evidence.
5. The person reviews and runs \`mawa approve\` to freeze the plan.
`,
    'setup-apply': portuguese
      ? `# Handoff para o agente MAWA — Setup aprovado

## Estado atual

O plano de setup foi aprovado e congelado. Execute as receitas aprovadas usando \`mawa setup apply\`.

## Regra obrigatória

Não execute manualmente receitas, instalações ou patches como se tivessem sido aplicados pelo MAWA. Revise as evidências e peça aprovação humana do setup.
`
      : `# MAWA agent handoff — Approved setup

## Current state

The setup plan is approved and frozen. Execute approved recipes using \`mawa setup apply\`.

## Required rule

Do not manually run recipes, installations, or patches as if MAWA had applied them. Review evidence and request human setup approval.
`,
  };
  return content[stage] || (portuguese ? '# Handoff MAWA\n\nConsulte `mawa status` e `mawa context` antes de agir.\n' : '# MAWA handoff\n\nRun `mawa status` and `mawa context` before acting.\n');
}

function createAgentHandoff(root, manifest, stage) {
  const path = handoffPath(root, stage);
  write(path, handoffContent(manifest, stage));
  return path;
}

function initializationAgentsAction(root) {
  const events = mpath(root, 'audit', 'events.jsonl');
  if (!existsSync(events)) return 'preserved';
  for (const line of readFileSync(events, 'utf8').trim().split('\n')) {
    try {
      const event = JSON.parse(line);
      if (event.type === 'initialized') return event.agentsAction || 'preserved';
    } catch { /* audit validation reports malformed events separately */ }
  }
  return 'preserved';
}

function abortAgentsPath(root, manifest) {
  const agents = resolve(root, 'AGENTS.md');
  const action = initializationAgentsAction(root);
  if (action === 'preserved') return { path: agents, action, change: null };
  const content = existsSync(agents) ? readFileSync(agents, 'utf8') : null;
  const entry = agentEntry(manifest.language.documentation);
  if (action === 'created') {
    if (content !== entry) throw new MawaError('AGENTS.md changed after MAWA created it. Refusing to remove a file that may contain your work.', 'ABORT_AGENTS_CONFLICT');
    return { path: agents, action, change: 'delete' };
  }
  const suffix = `\n<!-- MAWA -->\n${entry}`;
  if (!content?.endsWith(suffix)) throw new MawaError('The MAWA pointer in AGENTS.md changed after initialization. Refusing to remove surrounding instructions.', 'ABORT_AGENTS_CONFLICT');
  return { path: agents, action, change: 'trim', content: content.slice(0, -suffix.length) };
}

function createBriefingArtifacts(root, language) {
  const interview = criticalInterviewPath(root);
  const brief = projectBriefPath(root);
  if (!existsSync(interview)) write(interview, template('critical-briefing', language));
  if (!existsSync(brief)) write(brief, template('project-brief', language));
}

export function isGitRepository(root) { return gitOk(resolve(root), ['rev-parse', '--is-inside-work-tree']); }

export function initProject(rootDirectory, options = {}) {
  const root = resolve(rootDirectory);
  mkdirSync(root, { recursive: true });
  ensureNoInitializationConflict(root);
  requireGit(root, options.initializeGit === true);
  const language = options.language === 'en' ? 'en' : 'pt-BR';
  const projectName = options.name?.trim() || basename(root);
  if (options.rawContent !== undefined && !options.rawContent.trim()) throw new MawaError('The raw briefing cannot be empty.', 'RAW_EMPTY');
  const raw = options.rawContent === undefined ? template('raw-briefing', language) : options.rawContent.trim();
  const manifest = {
    schemaVersion: 1,
    engine: { name: 'MAWA', version: ENGINE_VERSION },
    createdAt: now(),
    project: { name: projectName, root: '.', documentationRoot: 'docs/mawa' },
    language: { interaction: language, documentation: language, code: 'en' },
    stack: null,
    workflowPreference: null,
  };
  const state = {
    schemaVersion: 1,
    currentStage: RAW_STAGE,
    completedStages: ['init'],
    gates: { init: 'approved', rawBriefing: 'pending' },
  };
  const agents = resolve(root, 'AGENTS.md');
  const previousAgents = existsSync(agents) ? readFileSync(agents, 'utf8') : null;
  let agentsAction = 'preserved';
  try {
    writeJson(manifestPath(root), manifest);
    writeJson(statePath(root), state);
    snapshotCore(root, language);
    write(dpath(root, 'intake', 'raw-briefing.md'), raw + (raw.endsWith('\n') ? '' : '\n'));
    write(dpath(root, 'README.md'), language === 'en'
      ? '# MAWA Project Documentation\n\nStart with `intake/raw-briefing.md`. Run `mawa next` for guided instructions.\n'
      : '# Documentação do projeto MAWA\n\nComece por `intake/raw-briefing.md`. Execute `mawa next` para receber instruções guiadas.\n');
    write(dpath(root, 'decision-log.md'), language === 'en'
      ? '# MAWA Decision Log\n\nStructured decisions are stored in `.mawa/decisions/`.\n'
      : '# Registro de decisões MAWA\n\nAs decisões estruturadas ficam em `.mawa/decisions/`.\n');
    write(dpath(root, 'agent-contract.md'), template('agent-contract', language));
    write(dpath(root, 'operating-playbook.md'), template('operating-playbook', language));
    createAgentHandoff(root, manifest, RAW_STAGE);
    if (previousAgents === null) { write(agents, agentEntry(language)); agentsAction = 'created'; }
    else if (options.appendAgents === true && !previousAgents.includes('docs/mawa/agent-contract.md')) {
      appendFileSync(agents, '\n<!-- MAWA -->\n' + agentEntry(language)); agentsAction = 'appended';
    }
    writeProjectStatus(root, manifest, state);
    appendEvent(root, 'initialized', { engineVersion: ENGINE_VERSION, language, agentsAction });
    const tracked = ['.mawa', 'docs/mawa'];
    if (agentsAction !== 'preserved') tracked.push('AGENTS.md');
    // The manifest state and Raw Briefing are expected to evolve after initialization.
    // Initialization approves the MAWA contract, not their first mutable contents.
    const initializationEvidence = evidence(root, [dpath(root, 'agent-contract.md'), dpath(root, 'operating-playbook.md')]);
    const decisionPath = mpath(root, 'decisions', 'initialization.json');
    writeJson(decisionPath, {
      schemaVersion: 1, id: 'initialization', gate: 'init', decision: 'approved', approvedAt: now(),
      fromStage: 'initializing', toStage: RAW_STAGE, evidence: initializationEvidence, commitRequired: true,
    });
    const commit = commitPaths(root, tracked, 'mawa: initialize project');
    return { manifest, state, agentsAction, commit };
  } catch (error) {
    rmSync(mpath(root), { recursive: true, force: true });
    rmSync(dpath(root), { recursive: true, force: true });
    if (previousAgents === null) rmSync(agents, { force: true });
    else if (agentsAction === 'appended') write(agents, previousAgents);
    throw error;
  }
}

export function loadProject(rootDirectory) {
  const root = resolve(rootDirectory);
  if (!existsSync(manifestPath(root)) || !existsSync(statePath(root))) throw new MawaError('This directory is not initialized. Run mawa init first.', 'NOT_INITIALIZED');
  const manifest = readJson(manifestPath(root));
  const state = readJson(statePath(root));
  if (manifest.schemaVersion !== 1 || state.schemaVersion !== 1) throw new MawaError('Unsupported MAWA manifest or state schema.', 'SCHEMA_UNSUPPORTED');
  return { root, manifest, state };
}

export function abortInitialization(rootDirectory) {
  const { root, manifest, state } = loadProject(rootDirectory);
  const onlyInitializationCompleted = state.completedStages.length === 1 && state.completedStages[0] === 'init';
  if (state.currentStage !== RAW_STAGE || state.gates.rawBriefing !== 'pending' || !onlyInitializationCompleted) {
    throw new MawaError('A inicialização só pode ser abortada antes da aprovação do Raw Briefing. Depois disso, preserve os registros e use um processo de recuperação explícito.', 'ABORT_NOT_AVAILABLE');
  }
  const decisionDirectory = mpath(root, 'decisions');
  const decisions = existsSync(decisionDirectory) ? readdirSync(decisionDirectory).filter((name) => name.endsWith('.json')) : [];
  if (decisions.length !== 1 || decisions[0] !== 'initialization.json') {
    throw new MawaError('A inicialização não pode ser abortada porque existem decisões além do registro inicial.', 'ABORT_NOT_AVAILABLE');
  }
  requireGit(root, false);

  const agents = abortAgentsPath(root, manifest);
  const originalAgents = contentOrNull(agents.path);
  const backup = mkdtempSync(resolve(tmpdir(), 'mawa-abort-'));
  const operational = mpath(root);
  const documentation = dpath(root);
  const targets = ['.mawa', 'docs/mawa'];
  if (agents.change) targets.push('AGENTS.md');

  try {
    cpSync(operational, resolve(backup, 'operational'), { recursive: true });
    cpSync(documentation, resolve(backup, 'documentation'), { recursive: true });
    rmSync(operational, { recursive: true, force: true });
    rmSync(documentation, { recursive: true, force: true });
    if (agents.change === 'delete') rmSync(agents.path, { force: true });
    if (agents.change === 'trim') write(agents.path, agents.content);
    const commit = commitDeletedPaths(root, targets, 'mawa: abort initialization');
    return { commit, agentsAction: agents.action };
  } catch (error) {
    rmSync(operational, { recursive: true, force: true });
    rmSync(documentation, { recursive: true, force: true });
    if (existsSync(resolve(backup, 'operational'))) cpSync(resolve(backup, 'operational'), operational, { recursive: true });
    if (existsSync(resolve(backup, 'documentation'))) cpSync(resolve(backup, 'documentation'), documentation, { recursive: true });
    restore(agents.path, originalAgents);
    throw error;
  } finally {
    rmSync(backup, { recursive: true, force: true });
  }
}

export function refreshProjectStatus(rootDirectory) {
  const { root, manifest, state } = loadProject(rootDirectory);
  writeProjectStatus(root, manifest, state);
}

export function recordProjectEvent(rootDirectory, type, data = {}) {
  const { root } = loadProject(rootDirectory);
  appendEvent(root, type, data);
}

export function rawBriefingPath(rootDirectory) { return dpath(resolve(rootDirectory), 'intake', 'raw-briefing.md'); }

export function replaceRawBriefing(rootDirectory, content) {
  const { root, state } = loadProject(rootDirectory);
  if (state.currentStage !== RAW_STAGE) throw new MawaError('The raw briefing can only be replaced while the current stage is raw-briefing.', 'WRONG_STAGE');
  if (!content?.trim()) throw new MawaError('The raw briefing cannot be empty.', 'RAW_EMPTY');
  write(rawBriefingPath(root), content.trim() + '\n');
  appendEvent(root, 'raw-briefing-updated', { source: 'intake' });
  return rawBriefingPath(root);
}

export function validateRawBriefing(rootDirectory) {
  const { root, manifest, state } = loadProject(rootDirectory);
  const path = rawBriefingPath(root);
  const errors = [];
  if (state.currentStage !== RAW_STAGE) errors.push('Raw briefing approval is not the current gate.');
  if (!existsSync(path)) return ['Missing raw briefing: docs/mawa/intake/raw-briefing.md'];
  const content = readFileSync(path, 'utf8');
  const headings = rawHeadings[manifest.language.documentation] || rawHeadings['pt-BR'];
  for (let index = 0; index < headings.length; index += 1) {
    const heading = headings[index];
    if (!content.includes(heading)) { errors.push(`Missing required section: ${heading}`); continue; }
    if (index > 0) {
      const next = headings[index + 1];
      const section = content.slice(content.indexOf(heading) + heading.length, next ? content.indexOf(next) : undefined).trim();
      if (section.length < 8) errors.push(`Section needs more detail: ${heading}`);
      if (/^\[[^\]]+\]$/m.test(section)) errors.push(`Replace the placeholder in: ${heading}`);
    }
  }
  return errors;
}

export function getBriefingProgress(rootDirectory) {
  const { root, manifest, state } = loadProject(rootDirectory);
  const language = manifest.language.documentation === 'en' ? 'en' : 'pt-BR';
  const interviewPath = criticalInterviewPath(root);
  const interview = existsSync(interviewPath) ? readFileSync(interviewPath, 'utf8') : '';
  const statuses = ['resolved', 'deferred', 'not-applicable'];
  const coverage = coverageTopics[language].map((topic) => {
    const escaped = topic.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const row = new RegExp(`^\\|\\s*${escaped}\\s*\\|\\s*([^|]+?)\\s*\\|\\s*([^|]*?)\\s*\\|\\s*$`, 'mi').exec(interview);
    const status = row?.[1]?.trim().toLowerCase() || 'pending';
    const evidence = row?.[2]?.trim() || '';
    return { topic, status, evidence, complete: statuses.includes(status) && evidence.length >= 8 && !hasPlaceholder(evidence) };
  });
  const questions = [...interview.matchAll(/^###\s+(Q-\d+)\s*$/gmi)].map((match, index, matches) => {
    const start = match.index + match[0].length;
    const end = matches[index + 1]?.index ?? interview.length;
    const block = interview.slice(start, end);
    const classification = /-\s*Classifica(?:ç|c)ão:\s*(.+)$/mi.exec(block)?.[1]?.trim().toLowerCase() || '';
    const status = /-\s*Estado:\s*(.+)$/mi.exec(block)?.[1]?.trim().toLowerCase()
      || /-\s*Status:\s*(.+)$/mi.exec(block)?.[1]?.trim().toLowerCase() || '';
    return { id: match[1], classification, status };
  });
  const unresolvedTopics = coverage.filter((item) => !item.complete).map((item) => item.topic);
  const openBlockingQuestions = questions.filter((item) => item.classification === 'blocking' && item.status === 'open').map((item) => item.id);
  return {
    stage: state.currentStage,
    coverage,
    unresolvedTopics,
    questions,
    openBlockingQuestions,
    readyForApproval: state.currentStage === 'briefing' && validateCriticalBriefing(root).length === 0,
    approvalErrors: state.currentStage === 'briefing' ? validateCriticalBriefing(root) : [],
  };
}

export function validateCriticalBriefing(rootDirectory) {
  const { root, manifest, state } = loadProject(rootDirectory);
  const errors = [];
  if (state.currentStage !== 'briefing') errors.push('Critical briefing approval is not the current gate.');
  const interviewPath = criticalInterviewPath(root);
  const briefPath = projectBriefPath(root);
  if (!existsSync(interviewPath)) errors.push('Missing critical interview: docs/mawa/interviews/critical-briefing.md');
  if (!existsSync(briefPath)) errors.push('Missing project brief: docs/mawa/analysis/project-brief.md');
  if (!existsSync(interviewPath) || !existsSync(briefPath)) return errors;

  const language = manifest.language.documentation === 'en' ? 'en' : 'pt-BR';
  const interview = readFileSync(interviewPath, 'utf8');
  const brief = readFileSync(briefPath, 'utf8');
  if (hasPlaceholder(interview)) errors.push('Replace placeholders in the critical interview.');
  if (hasPlaceholder(brief)) errors.push('Replace placeholders in the project brief.');

  const statuses = '(?:resolved|deferred|not-applicable)';
  for (const topic of coverageTopics[language]) {
    const escaped = topic.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const row = new RegExp(`^\\|\\s*${escaped}\\s*\\|\\s*(${statuses})\\s*\\|\\s*([^|]+?)\\s*\\|\\s*$`, 'mi').exec(interview);
    if (!row) errors.push(`Coverage is unresolved or lacks evidence: ${topic}`);
    else if (row[2].trim().length < 8 || hasPlaceholder(row[2])) errors.push(`Coverage evidence needs more detail: ${topic}`);
  }

  const fields = language === 'en'
    ? { classification: 'Classification', question: 'Question', answer: 'Answer', challenge: 'Challenge', decision: 'Decision', status: 'Status' }
    : { classification: 'Classificação', question: 'Pergunta', answer: 'Resposta', challenge: 'Contraponto', decision: 'Decisão', status: 'Estado' };
  const questions = interview.split(/^###\s+Q-\d+\s*$/mi).slice(1);
  if (!questions.length) errors.push('Record at least one critical interview question and decision.');
  let blockingQuestions = 0;
  let openBlockingQuestions = 0;
  for (const [index, block] of questions.entries()) {
    const values = {};
    for (const [key, label] of Object.entries(fields)) {
      const match = new RegExp(`^-\\s*${label}:\\s*(.+)$`, 'mi').exec(block);
      if (!match || match[1].trim().length < 8 || hasPlaceholder(match?.[1] || '')) errors.push(`Question Q-${index + 1} needs a complete ${label}.`);
      values[key] = match?.[1]?.trim().toLowerCase() || '';
    }
    if (values.classification === 'blocking') blockingQuestions += 1;
    if (values.classification === 'blocking' && values.status === 'open') openBlockingQuestions += 1;
    if (!['resolved', 'deferred'].includes(values.status)) errors.push(`Question Q-${index + 1} must be resolved or explicitly deferred.`);
  }
  if (!blockingQuestions) errors.push('The interview must contain at least one blocking question.');
  if (openBlockingQuestions > 1) errors.push('Only one blocking question may be open at a time.');
  if (openBlockingQuestions) errors.push('Resolve or explicitly defer the open blocking question before approval.');

  const readinessHeading = language === 'en' ? '## Readiness decision' : '## Decisão de readiness';
  const readiness = sectionContent(interview, readinessHeading);
  if (!readiness || readiness.length < 24 || hasPlaceholder(readiness)) errors.push('The interview readiness decision needs more detail.');

  const headings = briefingHeadings[language];
  for (let index = 0; index < headings.length; index += 1) {
    const heading = headings[index];
    if (!brief.includes(heading)) { errors.push(`Missing required project brief section: ${heading}`); continue; }
    if (index > 0) {
      const section = sectionContent(brief, heading, headings[index + 1]);
      if (!section || section.length < 16 || hasPlaceholder(section)) errors.push(`Project brief section needs more detail: ${heading}`);
    }
  }
  return errors;
}

function approveRawBriefing(root, manifest, state, comment) {
  const errors = validateRawBriefing(root);
  if (errors.length) throw new MawaError('Approval blocked.\n' + errors.map((item) => `- ${item}`).join('\n'), 'APPROVAL_BLOCKED', errors);
  requireGit(root, false);
  const stateFile = statePath(root);
  const statusFile = dpath(root, 'project-status.md');
  const eventsFile = mpath(root, 'audit', 'events.jsonl');
  const interviewFile = criticalInterviewPath(root);
  const briefFile = projectBriefPath(root);
  const briefingHandoff = handoffPath(root, 'briefing');
  const before = capture([stateFile, statusFile, eventsFile, interviewFile, briefFile, briefingHandoff]);
  const nextState = structuredClone(state);
  nextState.currentStage = 'briefing';
  nextState.completedStages.push(RAW_STAGE);
  nextState.gates.rawBriefing = 'approved';
  nextState.gates.briefing = 'pending';
  const evidenceFiles = [rawBriefingPath(root)];
  const id = `${now().replaceAll(':', '-').replaceAll('.', '-')}-raw-briefing`;
  const decisionFile = mpath(root, 'decisions', `${id}.json`);
  writeJson(decisionFile, {
    schemaVersion: 1, id, gate: RAW_STAGE, decision: 'approved', approvedAt: now(), comment,
    fromStage: RAW_STAGE, toStage: 'briefing', evidence: evidence(root, evidenceFiles), commitRequired: true,
  });
  try {
    createBriefingArtifacts(root, manifest.language.documentation);
    createAgentHandoff(root, manifest, 'briefing');
    writeJson(stateFile, nextState);
    writeProjectStatus(root, manifest, nextState);
    appendEvent(root, 'gate-approved', { gate: RAW_STAGE, decision: rel(root, decisionFile) });
    const commit = commitPaths(root, ['.mawa', 'docs/mawa'], 'mawa: approve raw-briefing');
    return { decision: rel(root, decisionFile), commit, currentStage: nextState.currentStage };
  } catch (error) {
    restoreAll(before);
    rmSync(decisionFile, { force: true });
    throw error;
  }
}

function approveCriticalBriefing(root, manifest, state, comment) {
  const errors = validateCriticalBriefing(root);
  if (errors.length) throw new MawaError('Approval blocked.\n' + errors.map((item) => `- ${item}`).join('\n'), 'APPROVAL_BLOCKED', errors);
  requireGit(root, false);
  const stateFile = statePath(root);
  const statusFile = dpath(root, 'project-status.md');
  const eventsFile = mpath(root, 'audit', 'events.jsonl');
  const setupHandoff = handoffPath(root, 'setup');
  const before = capture([stateFile, statusFile, eventsFile, setupHandoff]);
  const nextState = structuredClone(state);
  nextState.currentStage = 'setup';
  nextState.completedStages.push('briefing');
  nextState.gates.briefing = 'approved';
  const evidenceFiles = [criticalInterviewPath(root), projectBriefPath(root)];
  const id = `${now().replaceAll(':', '-').replaceAll('.', '-')}-briefing`;
  const decisionFile = mpath(root, 'decisions', `${id}.json`);
  writeJson(decisionFile, {
    schemaVersion: 1, id, gate: 'briefing', decision: 'approved', approvedAt: now(), comment,
    fromStage: 'briefing', toStage: 'setup', evidence: evidence(root, evidenceFiles), commitRequired: true,
  });
  try {
    createAgentHandoff(root, manifest, 'setup');
    writeJson(stateFile, nextState);
    writeProjectStatus(root, manifest, nextState);
    appendEvent(root, 'gate-approved', { gate: 'briefing', decision: rel(root, decisionFile) });
    const commit = commitPaths(root, ['.mawa', 'docs/mawa'], 'mawa: approve briefing');
    return { decision: rel(root, decisionFile), commit, currentStage: nextState.currentStage };
  } catch (error) {
    restoreAll(before);
    rmSync(decisionFile, { force: true });
    throw error;
  }
}

export function validateSetupPlan(rootDirectory) {
  const { root, manifest, state } = loadProject(rootDirectory);
  const errors = [];
  if (state.currentStage !== 'setup') errors.push('Setup plan approval is not the current gate.');
  const plan = setupPlanPath(root);
  const doctor = setupDoctorPath(root);
  const selectionFile = setupSelectionPath(root);
  for (const [label, path] of [['setup plan', plan], ['doctor report', doctor], ['stack selection', selectionFile]]) {
    if (!existsSync(path)) errors.push(`Missing ${label}: ${rel(root, path)}`);
  }
  if (errors.length) return errors;
  const planContent = readFileSync(plan, 'utf8');
  const required = manifest.language.documentation === 'en'
    ? ['# Setup Plan', '## Doctor report', '## Selected stack', '## Planned recipes', '## Patch policy', '## Validation evidence', '## Human approval']
    : ['# Plano de setup', '## Diagnóstico', '## Stack selecionada', '## Receitas planejadas', '## Política de patch', '## Evidências de validação', '## Aprovação humana'];
  for (const heading of required) if (!planContent.includes(heading)) errors.push(`Missing required setup plan section: ${heading}`);
  if (hasPlaceholder(planContent)) errors.push('Replace placeholders in the setup plan.');
  let selection;
  try { selection = readJson(selectionFile); } catch { errors.push('Stack selection is not valid JSON.'); return errors; }
  for (const key of ['stack', 'appRoot', 'templateLanguage', 'snapshot']) if (!selection[key]) errors.push(`Stack selection is missing ${key}.`);
  if (!['html', 'pug'].includes(selection.templateLanguage)) errors.push('Stack selection has an unsupported template language.');
  if (selection.doctor?.projectKind === 'conflict' || selection.doctor?.configStatus === 'conflict') errors.push('Setup plan is blocked by a configuration conflict reported by mawa doctor.');
  if (selection.snapshot?.template && !existsSync(resolve(root, selection.snapshot.template))) errors.push('Missing frozen stack template snapshot.');
  if (selection.snapshot?.profile && !existsSync(resolve(root, selection.snapshot.profile))) errors.push('Missing frozen corporate profile snapshot.');
  for (const [path, expected] of Object.entries(selection.snapshot?.fileHashes || {})) {
    const target = resolve(root, path);
    const relPath = relative(root, target);
    if (relPath.startsWith('..') || relPath.startsWith('/') || !existsSync(target) || hash(target) !== expected) errors.push(`Frozen setup artifact changed since planning: ${path}`);
  }
  return errors;
}

function approveSetupPlan(root, manifest, state, comment) {
  const errors = validateSetupPlan(root);
  if (errors.length) throw new MawaError('Approval blocked.\n' + errors.map((item) => `- ${item}`).join('\n'), 'APPROVAL_BLOCKED', errors);
  requireGit(root, false);
  const stateFile = statePath(root);
  const manifestFile = manifestPath(root);
  const statusFile = dpath(root, 'project-status.md');
  const eventsFile = mpath(root, 'audit', 'events.jsonl');
  const setupApplyHandoff = handoffPath(root, 'setup-apply');
  const before = capture([stateFile, manifestFile, statusFile, eventsFile, setupApplyHandoff]);
  const selection = readJson(setupSelectionPath(root));
  const nextState = structuredClone(state);
  nextState.currentStage = 'setup-apply';
  nextState.completedStages.push('setup-plan');
  nextState.gates.setupPlan = 'approved';
  const nextManifest = structuredClone(manifest);
  nextManifest.stack = {
    id: selection.stack.id,
    version: selection.stack.version,
    profile: selection.profile,
    appRoot: selection.appRoot,
    templateLanguage: selection.templateLanguage,
    ui: selection.ui,
    snapshot: selection.snapshot,
  };
  const snapshotTemplate = resolve(root, selection.snapshot.template);
  const evidenceFiles = [setupPlanPath(root), setupDoctorPath(root), setupSelectionPath(root), snapshotTemplate, resolve(root, selection.snapshot.profile)];
  const frozenTemplate = readJson(snapshotTemplate);
  for (const name of [...(frozenTemplate.recipes || []), ...(frozenTemplate.dependencyCatalog ? [frozenTemplate.dependencyCatalog] : [])]) {
    const file = resolve(dirname(snapshotTemplate), name);
    const relPath = relative(dirname(snapshotTemplate), file);
    if (relPath.startsWith('..') || relPath.startsWith('/') || !existsSync(file)) throw new MawaError(`Invalid frozen setup artifact: ${name}`, 'INVALID_SETUP_SELECTION');
    evidenceFiles.push(file);
  }
  const id = `${now().replaceAll(':', '-').replaceAll('.', '-')}-setup-plan`;
  const decisionFile = mpath(root, 'decisions', `${id}.json`);
  writeJson(decisionFile, {
    schemaVersion: 1, id, gate: 'setup-plan', decision: 'approved', approvedAt: now(), comment,
    fromStage: 'setup', toStage: 'setup-apply', evidence: evidence(root, evidenceFiles), commitRequired: true,
  });
  try {
    createAgentHandoff(root, nextManifest, 'setup-apply');
    writeJson(manifestFile, nextManifest);
    writeJson(stateFile, nextState);
    writeProjectStatus(root, nextManifest, nextState);
    appendEvent(root, 'gate-approved', { gate: 'setup-plan', decision: rel(root, decisionFile) });
    const commit = commitPaths(root, ['.mawa', 'docs/mawa'], 'mawa: approve setup-plan');
    return { decision: rel(root, decisionFile), commit, currentStage: nextState.currentStage };
  } catch (error) {
    restoreAll(before);
    rmSync(decisionFile, { force: true });
    throw error;
  }
}

export function approveCurrentGate(rootDirectory, comment = null) {
  const { root, manifest, state } = loadProject(rootDirectory);
  if (state.currentStage === RAW_STAGE) return approveRawBriefing(root, manifest, state, comment);
  if (state.currentStage === 'briefing') return approveCriticalBriefing(root, manifest, state, comment);
  if (state.currentStage === 'setup') return approveSetupPlan(root, manifest, state, comment);
  if (state.currentStage === 'setup-apply') return approveSetupCompleted(root, manifest, state, comment);
  throw new MawaError(`No approval handler exists yet for ${state.currentStage}.`, 'UNSUPPORTED_GATE');
}

export function validateSetupCompleted(rootDirectory) {
  const { root, state } = loadProject(rootDirectory);
  const errors = [];
  if (state.currentStage !== 'setup-apply' || state.gates.setupPlan !== 'approved') return ['Setup plan is not approved or setup is not active.'];
  const read = (name) => {
    const path = mpath(root, 'setup', name);
    try { return readJson(path); } catch { errors.push(`Missing or invalid setup evidence: ${rel(root, path)}`); return null; }
  };
  const selection = read('selection.json');
  const patch = read('nuxt-config-application.json');
  const dependencies = read('dependencies-execution.json');
  const validation = read('validation-execution.json');
  const route = read('route-verification.json');
  if (selection?.doctor?.projectKind === 'new') {
    const scaffold = read('scaffold-execution.json');
    if (scaffold && scaffold.exitCode !== 0) errors.push('Scaffold did not succeed.');
  }
  if (patch && !['proposed', 'already-compliant'].includes(patch.status)) errors.push('Nuxt configuration patch was not applied.');
  const expectedCount = selection?.templateLanguage === 'pug' ? 4 : 3;
  if (dependencies && (!Array.isArray(dependencies.results) || dependencies.results.length !== expectedCount || dependencies.results.some((item) => item.exitCode !== 0))) errors.push('Dependency installation is incomplete or failed.');
  if (validation && (!Array.isArray(validation.results) || !['typecheck', 'lint'].every((id) => validation.results.some((item) => item.id === id && item.exitCode === 0)) || validation.results.some((item) => item.exitCode !== 0))) errors.push('Setup validation is incomplete or failed.');
  if (route && (route.status !== 200 || route.failure || route.ownedServer !== true)) errors.push('Route verification is unsuccessful or does not establish the identity of the server.');
  if (selection?.appRoot) {
    const app = resolve(root, selection.appRoot);
    const relativeApp = relative(root, app);
    if (relativeApp.startsWith('..') || relativeApp.startsWith('/')) errors.push('Application root escapes the project.');
    else {
      const config = resolve(app, 'nuxt.config.ts');
      if (!existsSync(config) || (patch?.status === 'proposed' && hash(config) !== patch.appliedSha256)) errors.push('Nuxt configuration is missing or changed after patch application.');
      for (const file of ['package.json', 'pnpm-lock.yaml', 'app/pages/index.vue']) if (!existsSync(resolve(app, file))) errors.push(`Missing setup artifact: ${rel(root, resolve(app, file))}`);
    }
  }
  return errors;
}

function approveSetupCompleted(root, manifest, state, comment) {
  const errors = validateSetupCompleted(root);
  if (errors.length) throw new MawaError('Approval blocked.\n' + errors.map((item) => `- ${item}`).join('\n'), 'APPROVAL_BLOCKED', errors);
  requireGit(root, false);
  const files = [statePath(root), dpath(root, 'project-status.md'), mpath(root, 'audit', 'events.jsonl'), handoffPath(root, 'discovery')];
  const before = capture(files);
  const selection = readJson(setupSelectionPath(root));
  const app = resolve(root, selection.appRoot);
  const appArtifacts = ['package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'nuxt.config.ts', 'tsconfig.json', 'eslint.config.mjs', '.gitignore', 'README.md', 'public/favicon.ico', 'public/robots.txt', 'app/app.vue', 'app/pages/index.vue'].map((name) => resolve(app, name)).filter(existsSync);
  const names = ['nuxt-config-application.json', 'dependencies-execution.json', 'validation-execution.json', 'route-verification.json'];
  if (selection.doctor?.projectKind === 'new') names.push('scaffold-execution.json');
  const id = `${now().replaceAll(':', '-').replaceAll('.', '-')}-setup`;
  const decisionFile = mpath(root, 'decisions', `${id}.json`);
  const nextState = structuredClone(state);
  nextState.currentStage = 'discovery';
  nextState.completedStages.push('setup');
  nextState.gates.setup = 'approved';
  try {
    writeJson(decisionFile, { schemaVersion: 1, id, gate: 'setup', decision: 'approved', approvedAt: now(), comment, fromStage: 'setup-apply', toStage: 'discovery', evidence: evidence(root, [...names.map((name) => mpath(root, 'setup', name)), ...appArtifacts]), commitRequired: true });
    createAgentHandoff(root, manifest, 'discovery');
    writeJson(statePath(root), nextState);
    writeProjectStatus(root, manifest, nextState);
    appendEvent(root, 'gate-approved', { gate: 'setup', decision: rel(root, decisionFile) });
    const commit = commitPaths(root, ['.mawa', 'docs/mawa', ...appArtifacts.map((path) => rel(root, path))], 'mawa: approve setup');
    return { decision: rel(root, decisionFile), commit, currentStage: 'discovery' };
  } catch (error) { restoreAll(before); rmSync(decisionFile, { force: true }); throw error; }
}

export function getStatus(rootDirectory) {
  const { root, manifest, state } = loadProject(rootDirectory);
  return {
    project: manifest.project.name,
    currentStage: state.currentStage,
    nextApproval: state.currentStage === RAW_STAGE
      ? 'raw-briefing'
      : state.currentStage === 'briefing'
        ? 'briefing'
        : state.currentStage === 'setup' && state.gates.setupPlan === 'pending'
          ? 'setup-plan'
          : state.currentStage === 'setup-apply' ? 'setup' : null,
    audit: auditProject(root).length ? 'issues-found' : 'intact',
    statusDocument: rel(root, dpath(root, 'project-status.md')),
  };
}

export function getAgentHandoff(rootDirectory) {
  const { root, manifest, state } = loadProject(rootDirectory);
  const path = handoffPath(root, state.currentStage);
  return {
    stage: state.currentStage,
    path: rel(root, path),
    content: existsSync(path) ? readFileSync(path, 'utf8') : handoffContent(manifest, state.currentStage),
  };
}

export function getNext(rootDirectory) {
  const { root, manifest, state } = loadProject(rootDirectory);
  const portuguese = manifest.language.interaction !== 'en';
  if (state.currentStage === RAW_STAGE) return {
    stage: RAW_STAGE,
    artifact: rel(root, rawBriefingPath(root)),
    instructions: portuguese
      ? ['Complete ou revise o raw briefing.', 'Não crie uma especificação ainda.', 'Execute mawa approve quando o briefing representar corretamente o ponto de partida atual.']
      : ['Complete or review the raw briefing.', 'Do not create a specification yet.', 'Run mawa approve when the briefing accurately represents the current starting point.'],
  };
  if (state.currentStage === 'briefing') return {
    stage: 'briefing', artifact: 'docs/mawa/handoffs/briefing-agent.md',
    instructions: portuguese
      ? ['Execute mawa context e leia apenas os artefatos indicados.', 'Conduza uma pergunta bloqueante por vez; registre resposta, challenge e decisão no ledger.', 'Preencha o project brief somente com evidência da entrevista. Revise os dois artefatos e execute mawa approve para o gate humano.']
      : ['Run mawa context and read only the indicated artifacts.', 'Conduct one blocking question at a time; record the answer, challenge, and decision in the ledger.', 'Populate the project brief only with interview evidence. Review both artifacts and run mawa approve for the human gate.'],
  };
  if (state.currentStage === 'setup') return {
    stage: 'setup', artifact: null,
    instructions: portuguese
      ? state.gates.setupPlan === 'pending'
        ? ['Revise o diagnóstico e `docs/mawa/setup/setup-plan.md`.', 'Verifique as receitas, versões, fonte do DareDash e a política de patch.', 'Execute mawa approve somente após aprovar explicitamente o plano.']
        : ['Execute mawa setup. O assistente perguntará diretório da aplicação, linguagem de template e opções DareDash.', 'Revise o plano gerado antes de qualquer instalação ou patch.', 'Não altere a aplicação por conta própria antes da aprovação do plano.']
      : state.gates.setupPlan === 'pending'
        ? ['Review the diagnostic and `docs/mawa/setup/setup-plan.md`.', 'Check recipes, versions, DareDash source, and patch policy.', 'Run mawa approve only after explicitly approving the plan.']
        : ['Run mawa setup. The guide will ask for app directory, template language, and DareDash options.', 'Review the generated plan before any install or patch.', 'Do not modify the application independently before plan approval.'],
  };
  if (state.currentStage === 'setup-apply') return {
    stage: 'setup-apply', artifact: 'docs/mawa/setup/setup-plan.md',
    instructions: portuguese
      ? ['O plano foi aprovado e congelado.', 'Execute mawa setup apply, revise as evidências e aprove o setup com mawa approve.']
      : ['The plan is approved and frozen.', 'Run mawa setup apply, review the evidence, and approve setup with mawa approve.'],
  };
  return { stage: state.currentStage, artifact: null, instructions: [portuguese ? 'Ainda não há instruções guiadas para esta etapa.' : 'No guided instructions exist for this stage yet.'] };
}

export function getContext(rootDirectory) {
  const { root, manifest, state } = loadProject(rootDirectory);
  return {
    stage: state.currentStage,
    language: manifest.language,
    requiredReferences: state.currentStage === RAW_STAGE
      ? ['docs/mawa/handoffs/raw-briefing-agent.md', 'docs/mawa/intake/raw-briefing.md', 'docs/mawa/agent-contract.md', 'docs/mawa/operating-playbook.md']
      : state.currentStage === 'briefing'
        ? ['docs/mawa/handoffs/briefing-agent.md', 'docs/mawa/intake/raw-briefing.md', 'docs/mawa/interviews/critical-briefing.md', 'docs/mawa/analysis/project-brief.md', 'docs/mawa/agent-contract.md', 'docs/mawa/operating-playbook.md']
        : state.currentStage === 'setup' || state.currentStage === 'setup-apply'
          ? [`docs/mawa/handoffs/${state.currentStage}-agent.md`, 'docs/mawa/analysis/project-brief.md', 'docs/mawa/setup/doctor-report.md', 'docs/mawa/setup/setup-plan.md', 'docs/mawa/agent-contract.md']
        : ['docs/mawa/agent-contract.md', 'docs/mawa/operating-playbook.md'],
    blockedActions: state.currentStage === RAW_STAGE
      ? [manifest.language.interaction === 'en' ? 'Do not generate the project brief before raw-briefing approval.' : 'Não gere o project brief antes da aprovação do raw briefing.']
      : state.currentStage === 'briefing'
        ? [manifest.language.interaction === 'en' ? 'Do not start discovery, stack selection, architecture, specifications, layout, or code. Ask one blocking question at a time.' : 'Não inicie discovery, escolha de stack, arquitetura, especificações, layout ou código. Faça uma pergunta bloqueante por vez.']
        : state.currentStage === 'setup' || state.currentStage === 'setup-apply'
          ? [manifest.language.interaction === 'en' ? 'Do not install dependencies, patch configuration, scaffold an app, or start discovery before the relevant human gate.' : 'Não instale dependências, aplique patches de configuração, crie o app ou inicie discovery antes do gate humano correspondente.']
        : [],
    behavioralContract: state.currentStage === 'briefing'
      ? {
          objective: manifest.language.interaction === 'en' ? 'Resolve material uncertainty before discovery.' : 'Resolver incertezas materiais antes do discovery.',
          coverage: coverageTopics[manifest.language.documentation === 'en' ? 'en' : 'pt-BR'],
          oneBlockingQuestionAtATime: true,
          sourceOfTruth: 'docs/mawa/interviews/critical-briefing.md',
        }
      : undefined,
    agentHandoff: rel(root, handoffPath(root, state.currentStage)),
    tokenBudget: state.currentStage === 'briefing' ? 1800 : state.currentStage.startsWith('setup') ? 1600 : 1200,
  };
}

export function auditProject(rootDirectory) {
  let project;
  try { project = loadProject(rootDirectory); } catch (error) { return [error.message]; }
  const { root, state } = project;
  const issues = [];
  const directory = mpath(root, 'decisions');
  if (!existsSync(directory)) issues.push('Missing .mawa/decisions directory.');
  else {
    const decisions = readdirSync(directory).filter((file) => file.endsWith('.json'));
    for (const file of decisions) {
      let decision;
      try { decision = readJson(resolve(directory, file)); } catch { issues.push(`Invalid decision: ${file}`); continue; }
      if (decision.commitRequired !== true) issues.push(`Decision does not require a commit: ${file}`);
      for (const item of decision.evidence || []) {
        const target = resolve(root, item.path);
        if (!existsSync(target)) issues.push(`Missing approved evidence: ${item.path}`);
        else if (hash(target) !== item.sha256) issues.push(`Approved evidence changed: ${item.path}`);
      }
      const decisionLog = git(root, ['log', '-1', '--format=%H', '--', rel(root, resolve(directory, file))]);
      if (decisionLog.status !== 0 || !decisionLog.stdout.trim()) issues.push(`Decision is not committed: ${file}`);
    }
  }
  if (state.gates.rawBriefing === 'approved' && !['briefing', 'setup', 'setup-apply', 'discovery'].includes(state.currentStage)) issues.push('State disagrees with raw briefing approval.');
  if (state.gates.briefing === 'approved' && !['setup', 'setup-apply', 'discovery'].includes(state.currentStage)) issues.push('State disagrees with critical briefing approval.');
  if (state.gates.setupPlan === 'approved' && !['setup-apply', 'discovery'].includes(state.currentStage)) issues.push('State disagrees with setup plan approval.');
  return issues;
}
