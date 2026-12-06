import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  isValidTelegramUsernameInput,
  normalizeTelegramUsername,
  resolveTelegramSupport,
} from './lib/config';
import { verifyCategoryVotingRulesContracts } from './firestore.rules.test';

describe('Custom Telegram support handle resolution', () => {
  it('normalizes @username, bare username, and t.me links cleanly', () => {
    assert.equal(normalizeTelegramUsername('@VoteComHelp'), 'VoteComHelp');
    assert.equal(normalizeTelegramUsername('vote_team_2026'), 'vote_team_2026');
    assert.equal(normalizeTelegramUsername('https://t.me/VoteComHelp/'), 'VoteComHelp');
    assert.equal(normalizeTelegramUsername('t.me/VoteComHelp?start=help'), 'VoteComHelp');
  });

  it('rejects malformed handles and dangerous URL schemes', () => {
    assert.equal(normalizeTelegramUsername('abc'), '');
    assert.equal(normalizeTelegramUsername('javascript:alert(1)'), '');
    assert.equal(normalizeTelegramUsername('user@gmail.com'), '');
    assert.equal(isValidTelegramUsernameInput(''), true);
    assert.equal(isValidTelegramUsernameInput('abc'), false);
    assert.equal(isValidTelegramUsernameInput('@VoteComSupport'), true);
  });

  it('builds safe https://t.me URLs and never falls back to Gmail', () => {
    const custom = resolveTelegramSupport('@my_vote_support');
    assert.deepEqual(custom, {
      username: 'my_vote_support',
      handle: '@my_vote_support',
      url: 'https://t.me/my_vote_support',
    });

    const fallback = resolveTelegramSupport('');
    assert.ok(fallback.handle.startsWith('@'));
    assert.ok(fallback.url.startsWith('https://t.me/'));
    assert.equal(fallback.handle.includes('@gmail.com'), false);
  });

  it('verifies Firestore rules contracts including system_settings Telegram rules', () => {
    const rulesSource = fs.readFileSync('./firestore.rules', 'utf8');
    const result = verifyCategoryVotingRulesContracts(rulesSource);
    assert.equal(result.passed, true);
  });
});
