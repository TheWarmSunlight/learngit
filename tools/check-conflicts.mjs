import { readFile } from 'node:fs/promises';

const files = process.argv.slice(2);
// Git's default markers have seven characters and may be followed by a label.
const marker = /^(?:<{7}|={7}|>{7})(?:[ \t]|$)/;

if (files.length === 0) {
  console.error('Usage: node tools/check-conflicts.mjs <file...>');
  process.exitCode = 2;
} else {
  let status = 0;
  for (const file of files) {
    let content;
    try {
      content = await readFile(file, 'utf8');
    } catch (error) {
      console.error(`${file}: ${error.message}`);
      status = 2;
      continue;
    }

    const lines = content.replace(/^\uFEFF/, '').split(/\r?\n/);
    for (const [index, line] of lines.entries()) {
      if (marker.test(line)) {
        console.log(`${file}:${index + 1}`);
        status = Math.max(status, 1);
      }
    }
  }
  process.exitCode = status;
}
