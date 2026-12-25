// The front page repeats each platform's start command. This keeps the copies identical.
// Run: node --test readme.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const startCommand = (text) =>
  [...text.matchAll(/```(?:powershell|sh|bash)\n([\s\S]*?)\n```/g)]
    .map((m) => m[1])
    .find((c) => c.includes('ghcr.io/sebthedoc/rct-node:latest'));

const front = read('./README.md');
for (const [heading, dir] of [['Windows', 'windows'], ['macOS', 'mac'], ['Linux', 'linux'], ['Docker (any system)', 'docker']]) {
  test(`the front page shows the ${heading} command from ${dir}/README.md`, () => {
    const section = front.split(`\n### ${heading}\n`)[1]?.split(/\n##+ /)[0];
    assert.ok(section, `README.md has no "### ${heading}" section`);
    const expected = startCommand(read(`./${dir}/README.md`));
    assert.ok(expected, `${dir}/README.md has no start command`);
    assert.equal(startCommand(section), expected);
  });
}

test('nothing starts the node by itself: no restart policy in any start command', () => {
  for (const file of ['README.md', 'windows/README.md', 'mac/README.md', 'linux/README.md', 'docker/README.md', 'docker/docker-compose.yml']) {
    assert.doesNotMatch(read(`./${file}`), /--restart|^\s*restart:/m, file);
  }
});
