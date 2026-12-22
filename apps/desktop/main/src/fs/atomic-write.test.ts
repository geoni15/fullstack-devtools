import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ERROR_CODES } from '@bdt/protocol';
import { saveTextFile } from './atomic-write';
import { createRootScope, type RootScope } from './root-guard';

let baseDir = '';
let scope: RootScope;
let target = '';

beforeEach(() => {
  baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bdt-atomic-'));
  target = path.join(baseDir, 'app.ts');
  fs.writeFileSync(target, 'original', 'utf8');
  scope = createRootScope(baseDir);
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(baseDir, { recursive: true, force: true });
});

describe('saveTextFile', () => {
  it('rechaza un cambio externo ocurrido mientras se escribe el temporal', async () => {
    const baseMtimeMs = fs.statSync(target).mtimeMs;
    const originalWriteFile = fs.promises.writeFile.bind(fs.promises);
    vi.spyOn(fs.promises, 'writeFile').mockImplementationOnce(async (file, data, options) => {
      await originalWriteFile(file, data, options);
      fs.writeFileSync(target, 'cambio externo', 'utf8');
      const stamp = new Date(baseMtimeMs + 5_000);
      fs.utimesSync(target, stamp, stamp);
    });

    await expect(saveTextFile(scope, 'app.ts', 'edición local', baseMtimeMs)).rejects.toMatchObject(
      {
        code: ERROR_CODES.FILE_CONFLICT,
      },
    );
    expect(fs.readFileSync(target, 'utf8')).toBe('cambio externo');
    expect(fs.readdirSync(baseDir)).toEqual(['app.ts']);
  });
});
