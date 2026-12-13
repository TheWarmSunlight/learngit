import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../tools/check-conflicts.mjs', import.meta.url));

async function makeTempDir(t) {
  const dir = await mkdtemp(join(tmpdir(), 'check-conflicts-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

function run(...files) {
  const result = spawnSync(process.execPath, [script, ...files], { encoding: 'utf8' });
  if (result.error) throw result.error;
  assert.equal(result.signal, null);
  return result;
}

test('exits 0 for empty files, inline markers, indentation, and short runs', async (t) => {
  const dir = await makeTempDir(t);
  const empty = join(dir, 'empty');
  const clean = join(dir, 'clean.txt');
  await writeFile(empty, '');
  await writeFile(clean, 'text <<<<<<<\n =======\n\t>>>>>>>\n<<<<<<\n======\n>>>>>>');

  const result = run(empty, clean);
  assert.equal(result.status, 0);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, '');
});

test('requires a complete seven-character marker, not a heading or a longer rule', async (t) => {
  const dir = await makeTempDir(t);
  const file = join(dir, 'notes.txt');
  await writeFile(file, '========\r\n=======标题\n<<<<<<<name\n>>>>>>>>\n>>>>>>>text\n');

  const result = run(file);
  assert.equal(result.status, 0);
  assert.equal(result.stdout, '');
});

test('recognizes markers on the first line of UTF-8 files with a BOM', async (t) => {
  const dir = await makeTempDir(t);
  const file = join(dir, 'with-bom.txt');
  await writeFile(file, '\uFEFF<<<<<<< HEAD\r\nnext line');

  const result = run(file);
  assert.equal(result.status, 1);
  assert.equal(result.stdout.trimEnd(), `${file}:1`);
});

test('reports all marker lines across files and preserves the original bytes', async (t) => {
  const dir = await makeTempDir(t);
  const first = join(dir, '冲突 文件.txt');
  const second = join(dir, 'second.txt');
  const crlf = Buffer.from('<<<<<<< HEAD\r\n甲\r\n=======\r\n乙\r\n>>>>>>> 分支');
  const lf = Buffer.from('\ntext <<<<<<<\n<<<<<<<\n=======\n>>>>>>>\n');
  await writeFile(first, crlf);
  await writeFile(second, lf);

  const result = run(first, second);
  assert.equal(result.status, 1);
  assert.equal(result.stderr, '');
  assert.deepEqual(result.stdout.trimEnd().split(/\r?\n/), [
    `${first}:1`, `${first}:3`, `${first}:5`,
    `${second}:3`, `${second}:4`, `${second}:5`,
  ]);
  assert.deepEqual(await readFile(first), crlf);
  assert.deepEqual(await readFile(second), lf);
});

test('exits 2 and prints usage when called without files', () => {
  const result = run();
  assert.equal(result.status, 2);
  assert.match(result.stderr, /usage/i);
});

test('read errors take priority and scanning continues in either argument order', async (t) => {
  const dir = await makeTempDir(t);
  const missing = join(dir, 'missing.txt');
  const marked = join(dir, 'marked.txt');
  await writeFile(marked, 'text\n=======');

  for (const files of [[missing], [missing, marked], [marked, missing]]) {
    const result = run(...files);
    assert.equal(result.status, 2);
    assert.ok(result.stderr.includes(missing));
    assert.equal(result.stdout.trimEnd(), files.includes(marked) ? `${marked}:2` : '');
  }
});
