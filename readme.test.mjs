// The start commands exist once, on the front page; the invites of Remote Unlimited copy them from there.
// Run: node --test readme.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const front = read('./README.md');
const MARKS = {
  windows: '\n### Windows\n', mac: '\n### macOS\n', linux: '\n### Linux\n',
  'windows-docker': '<b>Docker on Windows</b>', 'mac-docker': '<b>Docker on macOS</b>', 'linux-docker': '<b>Docker on Linux</b>',
};
const closing = read('./SECURITY.md').match(/```sh\n(iptables[\s\S]*?)\n```/)[1].split(' &&\n');

for (const [id, mark] of Object.entries(MARKS)) {
  test(`the ${id} command`, () => {
    const [, lang, command] = front.split(mark)[1].match(/```(powershell|sh)\n([\s\S]*?)\n```/);
    assert.equal(lang, id.startsWith('windows') ? 'powershell' : 'sh');
    assert.equal(command.split('rctswarm_YOUR_INVITE').length, 2, 'one place for the invite');
    for (const line of closing) assert.ok(command.includes(line), `the same as in SECURITY.md: ${line}`);
    for (const must of ['RCT_STOP_WITH_WINDOW=1', '127.0.0.1:4191:4191', 'Your code:', '/api/host-stats']) assert.ok(command.includes(must), must);
    assert.doesNotMatch(command, /[^\x20-\x7e\n]|[ \t]$/m, 'plain characters, no space at the end of a line');
    if (lang === 'sh') for (const sh of ['bash', 'zsh']) {
      const r = spawnSync(sh, ['-n'], { input: command, encoding: 'utf8' });
      if (!r.error) assert.equal(r.status, 0, r.stderr);
    }
  });
}

test('nothing starts the node by itself: no restart policy in any start command', () => {
  for (const file of ['README.md', 'windows/README.md', 'mac/README.md', 'linux/README.md', 'docker/README.md', 'docker/docker-compose.yml']) {
    assert.doesNotMatch(read(`./${file}`), /--restart|^\s*restart:/m, file);
  }
});
