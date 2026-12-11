import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

test('capture workflow switches to v2 only after explicit opt-in', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'atlas-capture-workflow-'));
  const argsFile = join(directory, 'args');

  try {
    const curl = join(directory, 'curl');
    await writeFile(curl, '#!/bin/sh\nprintf "%s\\n" "$@" > "$CAPTURE_ARGS"\n');
    await chmod(curl, 0o755);
    const run = (version: string) =>
      spawnSync('bash', ['.github/scripts/capture-prices.sh'], {
        encoding: 'utf8',
        env: {
          ...process.env,
          PATH: `${directory}:${process.env.PATH ?? ''}`,
          ATLAS_ORIGIN: 'https://atlas.example',
          ATLAS_CAPTURE_BASIC_TOKEN: 'fixture-token',
          ATLAS_CAPTURE_API_VERSION: version,
          CAPTURE_ARGS: argsFile,
        },
      });

    const legacy = run('');
    assert.equal(legacy.status, 0, legacy.stderr);
    const legacyArgs = await readFile(argsFile, 'utf8');
    assert.match(legacyArgs, /https:\/\/atlas\.example\/api\/jobs\/capture/);
    assert.doesNotMatch(legacyArgs, /--data/);

    const v2 = run('v2');
    assert.equal(v2.status, 0, v2.stderr);
    const v2Args = await readFile(argsFile, 'utf8');
    assert.match(v2Args, /https:\/\/atlas\.example\/api\/v2\/jobs\/capture/);
    assert.match(v2Args, /"error3rdMsg":null/);

    const invalid = run('v3');
    assert.notEqual(invalid.status, 0);
    assert.match(invalid.stderr, /ATLAS_CAPTURE_API_VERSION/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
