import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { doctorProject, inspectNuxtDaredashApp, listStackTemplates, loadStackTemplate, verifySetupRoute } from '../lib/stack-core.mjs';

const templateRoot = resolve(import.meta.dirname, '..', 'templates', 'stacks', 'nuxt-daredash');

function fixture(name) { return resolve(templateRoot, 'fixtures', name); }

test('lists and loads the certified Nuxt + DareDash stack contract', () => {
  const stacks = listStackTemplates();
  assert.ok(stacks.some((stack) => stack.id === 'nuxt-daredash'));
  const stack = loadStackTemplate('nuxt-daredash');
  assert.equal(stack.packageManager, 'pnpm');
  assert.equal(stack.profile.id, 'corporate-default');
  assert.deepEqual(stack.uiLibrary.instructions.precedence, ['AGENTS.md', 'SKILL.md', 'llms.txt']);
  assert.equal(stack.versionPolicy.nuxt, '4.6.4');
  assert.equal(stack.uiLibrary.distribution.tag, 'v0.0.54-beta');
  assert.match(stack.uiLibrary.distribution.specifier, /328e7ef5fff7536043e2235d463f291b2ba3fced/);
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

test('existing-valid fixture stays aligned with the certified version policy', () => {
  const stack = loadStackTemplate('nuxt-daredash');
  const fixturePackage = JSON.parse(readFileSync(resolve(fixture('existing-valid'), 'package.json'), 'utf8'));
  assert.equal(fixturePackage.dependencies.nuxt, stack.versionPolicy.nuxt);
  assert.equal(fixturePackage.dependencies.pinia, stack.versionPolicy.pinia);
  assert.equal(fixturePackage.dependencies['@pinia/nuxt'], stack.versionPolicy.piniaNuxt);
  assert.equal(fixturePackage.dependencies['@vueuse/nuxt'], stack.versionPolicy.vueuseNuxt);
  assert.equal(fixturePackage.dependencies['@pisandelli/daredash'], stack.uiLibrary.distribution.specifier);
  assert.equal(fixturePackage.devDependencies['@nuxt/eslint'], stack.versionPolicy.nuxtEslint);
  assert.equal(fixturePackage.devDependencies.eslint, stack.versionPolicy.eslint);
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
