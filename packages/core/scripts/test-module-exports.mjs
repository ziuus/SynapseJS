import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const core = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = resolve(core, '../..');
const npmCli = process.env.npm_execpath;
assert(npmCli, 'Run with npm run test:package-exports after the locked core workspace installation');
const scratch = mkdtempSync(join(tmpdir(), 'synapsejs-module-exports-'));
const readJson = file => JSON.parse(readFileSync(file, 'utf8'));
const writeJson = (file, value) => writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
const npm = (args, cwd) => execFileSync(process.execPath, [npmCli, ...args], {
  cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'],
});

try {
  // Build and pack the actual dual-format distribution, then install into
  // an independent consumer. Reuse only exact locked dependencies from the
  // installed workspace (no online registry resolution or package publish).
  npm(['run', 'build'], core);
  const [packed] = JSON.parse(npm(['pack', '--offline', '--ignore-scripts', '--json', '--pack-destination', scratch], core));
  const archive = join(scratch, packed.filename);
  const archiveBytes = readFileSync(archive);
  const lock = readJson(join(root, 'package-lock.json'));
  const coreLock = lock.packages['packages/core'];
  const dependencies = {
    '@synapsenodes/core': 'file:' + packed.filename,
    react: lock.packages['node_modules/react'].version,
    'react-dom': lock.packages['node_modules/react-dom'].version,
    '@types/react': lock.packages['node_modules/@types/react'].version,
  };
  const fixture = { name: 'synapsejs-module-exports-fixture', version: '0.0.0', private: true, type: 'module', dependencies };
  const packages = { '': { name: fixture.name, version: fixture.version, dependencies } };
  for (const [key, value] of Object.entries(lock.packages)) {
    if (value.link || !existsSync(join(root, key))) continue;
    if (key.startsWith('node_modules/') && key !== 'node_modules/@synapsenodes/core') packages[key] = value;
    else if (key.startsWith('packages/core/node_modules/')) {
      packages[key.replace('packages/core/', 'node_modules/@synapsenodes/core/')] = value;
    }
  }
  packages['node_modules/@synapsenodes/core'] = {
    version: coreLock.version,
    resolved: 'file:' + packed.filename,
    integrity: 'sha512-' + createHash('sha512').update(archiveBytes).digest('base64'),
    dependencies: coreLock.dependencies,
    peerDependencies: coreLock.peerDependencies,
  };
  writeJson(join(scratch, 'package.json'), fixture);
  writeJson(join(scratch, 'package-lock.json'), { name: fixture.name, version: fixture.version, lockfileVersion: 3, requires: true, packages });
  npm(['ci', '--offline', '--ignore-scripts', '--no-audit', '--no-fund'], scratch);

  writeFileSync(join(scratch, 'consumer.mts'), `
import { SYNAPSE_TOOL_NAMES, type CoreMessage } from '@synapsenodes/core';
import { useSynapseDOM, useSynapseSignals } from '@synapsenodes/core/client';
const message: CoreMessage = {role: 'user', content: 'fictional'};
if (!SYNAPSE_TOOL_NAMES.length || message.content !== 'fictional' ||
    typeof useSynapseDOM !== 'function' || typeof useSynapseSignals !== 'function') throw Error('ESM named exports missing');
`);
  writeFileSync(join(scratch, 'consumer.cts'), `
import core = require('@synapsenodes/core');
import client = require('@synapsenodes/core/client');
import { SYNAPSE_TOOL_NAMES as namedTools } from '@synapsenodes/core';
import { useSynapseSignals as namedHook } from '@synapsenodes/core/client';
const message: core.CoreMessage = {role: 'user', content: 'fictional'};
if (!core.SYNAPSE_TOOL_NAMES.length || message.content !== 'fictional' ||
    typeof client.useSynapseDOM !== 'function' || namedTools !== core.SYNAPSE_TOOL_NAMES || namedHook !== client.useSynapseSignals) throw Error('CJS exports missing');
`);
  writeFileSync(join(scratch, 'invalid-default-core.mts'), "import core from '@synapsenodes/core'; void core;\n");
  writeFileSync(join(scratch, 'invalid-default-client.mts'), "import client from '@synapsenodes/core/client'; void client;\n");
  const tsc = join(root, 'node_modules/typescript/bin/tsc');
  const compile = files => spawnSync(process.execPath, [tsc, '--strict', '--target', 'ES2022', '--module', 'NodeNext',
    '--moduleResolution', 'NodeNext', '--skipLibCheck', 'false', ...files], {
    cwd: scratch, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
  });
  for (const [extension, declarationExtension, runtimeExtension] of [['mts', 'd.mts', 'mjs'], ['cts', 'd.ts', 'cjs']]) {
    const result = compile(['--traceResolution', 'consumer.' + extension]);
    assert.equal(result.status, 0, result.stdout.slice(-4000) + result.stderr);
    // Each subpath must resolve its declaration in the same module format.
    for (const [specifier, file] of [['@synapsenodes/core', 'index'], ['@synapsenodes/core/client', 'client']]) {
      assert(result.stdout.split('\n').some(line => line.includes(`Module name '${specifier}' was successfully resolved to`) &&
        line.includes(`/dist/${file}.${declarationExtension}'`)), `${extension} ${specifier}: wrong declaration format`);
    }
    // Import/export presence only. No hooks, Agent, tools, or providers called.
    execFileSync(process.execPath, ['consumer.' + runtimeExtension], { cwd: scratch, stdio: 'inherit' });
  }
  const invalid = compile(['--noEmit', 'invalid-default-core.mts', 'invalid-default-client.mts']);
  assert.notEqual(invalid.status, 0, 'ESM default imports must be rejected before runtime');
  for (const file of ['invalid-default-core.mts', 'invalid-default-client.mts']) {
    assert(invalid.stdout.split('\n').some(line => line.startsWith(file) && line.includes('has no default export')), invalid.stdout + invalid.stderr);
  }
  console.log(`Independent ESM/CJS runtime, strict matching declarations, and both ESM default-import refusals passed; archive ${archiveBytes.length} bytes SHA256 ${createHash('sha256').update(archiveBytes).digest('hex')}`);
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
