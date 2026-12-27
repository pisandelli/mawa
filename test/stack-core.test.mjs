import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { doctorProject, inspectNuxtDaredashApp, listStackTemplates, loadStackTemplate, resolveRecipeCommand, verifySetupRoute } from '../lib/stack-core.mjs';

const templateRoot = resolve(import.meta.dirname, '..', 'templates', 'stacks', 'nuxt-daredash');

function fixture(name) { return resolve(templateRoot, 'fixtures', name); }

test('lists and loads the certified Nuxt + DareDash stack contract', () => {
  const stacks = listStackTemplates();
  assert.ok(stacks.some((stack) => stack.id === 'nuxt-daredash'));
  const stack = loadStackTemplate('nuxt-daredash');
  assert.equal(stack.packageManager, 'pnpm');
  assert.equal(stack.profile.id, 'corporate-default');
  assert.deepEqual(stack.uiLibrary.instructions.precedence, ['AGENTS.md', 'SKILL.md', 'llms.txt']);
  assert.match(stack.catalog.packages.nuxt.version, /^\d+\.\d+\.\d+/);
  assert.match(stack.catalog.packages['@pisandelli/daredash'].commit, /^[a-f0-9]{40}$/);
});

test('doctor classifies the Nuxt stack fixtures without changing them', () => {
  for (const name of ['new-nuxt', 'existing-valid', 'nuxt-config-conflict']) {
    const expected = JSON.parse(readFileSync(resolve(fixture(name), 'expected-doctor.json'), 'utf8'));
    const report = inspectNuxtDaredashApp(fixture(name));
    assert.equal(report.projectKind, expected.projectKind, name);
    assert.equal(report.baseline, expected.baseline, name);
    assert.equal(report.config.status, expected.configuration, name);
  }
});

test('doctor derives missing baseline packages from the catalog recipes', () => {
  const report = inspectNuxtDaredashApp(fixture('existing-valid'), loadStackTemplate('nuxt-daredash'), { templateLanguage: 'pug' });
  assert.ok(report.missingPackages.includes('typescript'));
  assert.ok(report.missingPackages.includes('pug'));
});

test('existing-valid fixture covers packages present in the catalog', () => {
  const stack = loadStackTemplate('nuxt-daredash');
  const fixturePackage = JSON.parse(readFileSync(resolve(fixture('existing-valid'), 'package.json'), 'utf8'));
  for (const name of Object.keys({ ...fixturePackage.dependencies, ...fixturePackage.devDependencies })) assert.ok(stack.catalog.packages[name], name);
});

test('recipe references resolve to the catalog and reject missing or invalid versions', () => {
  const catalog = loadStackTemplate('nuxt-daredash').catalog;
  const command = { executable: 'pnpm', arguments: [{ package: 'nuxt' }, { tool: 'nuxt-scaffolder' }, { allowBuild: '@pisandelli/daredash' }, { package: '@pisandelli/daredash' }] };
  const resolved = resolveRecipeCommand(command, catalog).arguments;
  assert.equal(resolved[0], `nuxt@${catalog.packages.nuxt.version}`);
  assert.equal(resolved[1], `nuxt@${catalog.tools['nuxt-scaffolder'].version}`);
  assert.ok(resolved[2].includes(catalog.packages['@pisandelli/daredash'].commit));
  assert.ok(resolved[3].includes(catalog.packages['@pisandelli/daredash'].commit));
  assert.throws(() => resolveRecipeCommand({ executable: 'pnpm', arguments: [{ package: 'missing' }] }, catalog), /missing catalog package/);
  assert.throws(() => resolveRecipeCommand(command, { ...catalog, packages: { ...catalog.packages, nuxt: { version: '^4.0.0' } } }), /Invalid catalog definition/);
  assert.deepEqual(resolveRecipeCommand({ executable: 'pnpm', arguments: ['add', '-E', 'nuxt@4.6.4'] }, null).arguments, ['add', '-E', 'nuxt@4.6.4']);
});

test('doctor only runs at the setup stage and never writes a report', () => {
  const root = mkdtempSync(resolve(tmpdir(), 'mawa-doctor-'));
  try {
    mkdirSync(resolve(root, '.mawa'), { recursive: true });
    writeFileSync(resolve(root, '.mawa/manifest.json'), JSON.stringify({
      schemaVersion: 1,
      project: { name: 'Doctor Test' },
      language: { interaction: 'pt-BR', documentation: 'pt-BR', code: 'en' },
    }));
    writeFileSync(resolve(root, '.mawa/state.json'), JSON.stringify({
      schemaVersion: 1, currentStage: 'setup', completedStages: ['init', 'raw-briefing', 'briefing'], gates: { briefing: 'approved' },
    }));
    const report = doctorProject(root);
    assert.equal(report.projectKind, 'new');
    assert.equal(report.baseline, 'missing');
    assert.equal(report.config.status, 'not-created');
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('rejects a foreign HTTP 200 on an occupied port', { skip: process.platform !== 'linux' }, async () => {
  const root = mkdtempSync(resolve(tmpdir(), 'mawa-route-collision-'));
  const foreign = createServer((_req, res) => res.end('foreign server'));
  let child;
  try {
    mkdirSync(resolve(root, '.mawa/setup'), { recursive: true });
    writeFileSync(resolve(root, '.mawa/manifest.json'), JSON.stringify({ schemaVersion: 1 }));
    writeFileSync(resolve(root, '.mawa/state.json'), JSON.stringify({ schemaVersion: 1, currentStage: 'setup-apply' }));
    writeFileSync(resolve(root, '.mawa/setup/selection.json'), JSON.stringify({ appRoot: '.' }));
    writeFileSync(resolve(root, '.mawa/setup/validation-execution.json'), JSON.stringify({ results: [{ id: 'typecheck', exitCode: 0 }, { id: 'lint', exitCode: 0 }] }));
    await new Promise((resolveListen, reject) => { foreign.once('error', reject); foreign.listen(0, '127.0.0.1', resolveListen); });
    const port = foreign.address().port;
    await assert.rejects(verifySetupRoute(root, { confirmed: true, port, attempts: 3, intervalMs: 50, serverFactory: () => { child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 5000)'], { detached: true, stdio: 'ignore' }); return child; } }), /owned Nuxt server/);
    const evidence = JSON.parse(readFileSync(resolve(root, '.mawa/setup/route-verification.json'), 'utf8'));
    assert.equal(evidence.ownedServer, false);
    assert.notEqual(evidence.status, 200);
  } finally {
    child?.kill('SIGTERM');
    await new Promise((resolveClose) => foreign.close(resolveClose));
    rmSync(root, { recursive: true, force: true });
  }
});
