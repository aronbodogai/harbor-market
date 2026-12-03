import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { render } from '../scripts/render-nfr.mjs';

const root = new URL('../', import.meta.url);
const baseline = readFileSync(new URL('nfr/BASELINE.md', root), 'utf8');
const profile = () => JSON.parse(readFileSync(new URL('game.profile.json', root), 'utf8'));

test('renders the committed profile with no leftover placeholders or directives', () => {
  const out = render(baseline, profile());
  assert.doesNotMatch(out, /\{\{|<!-- if|<!-- endif/);
  assert.match(out, /NFR-CAP-5 \| Game length cap/);
});

test('profile values fill placeholders', () => {
  const p = profile();
  p.players.max = 6;
  assert.match(render(baseline, p), /with 6 seats/);
});

test('conditions drop sections the game does not need', () => {
  const p = profile();
  p.mcp = false;
  p.tv.enabled = false;
  const out = render(baseline, p);
  assert.match(out, /NFR-MCP-1/, 'local MCP stays: playtests need it');
  assert.match(out, /\| NFR-MCP-7 \| Local only/);
  assert.doesNotMatch(out, /NFR-MCP-8/);
  assert.doesNotMatch(out, /Pair a TV/);
});

test('an override replaces cells, marks the row and is listed with its reason', () => {
  const p = profile();
  p.nfrOverrides = { 'NFR-PERF-1': { target: 'p95 ≤ 100 ms', reason: 'GAME_RULES §Timing: reflex rounds' } };
  const out = render(baseline, p);
  assert.match(out, /\| NFR-PERF-1 † \| Action round trip[^|]*\| p95 ≤ 100 ms \|/);
  assert.match(out, /\| NFR-PERF-1 \| Changed \| GAME_RULES §Timing: reflex rounds \|/);
});

test('drop removes the row', () => {
  const p = profile();
  p.nfrOverrides = { 'NFR-UX-7': { drop: true, reason: 'GAME_RULES §Platform' } };
  assert.doesNotMatch(render(baseline, p), /\| NFR-UX-7 †? \| Favicon/);
});

test('overrides need a reason and a real ID', () => {
  const p = profile();
  p.nfrOverrides = { 'NFR-PERF-1': { target: 'x' } };
  assert.throws(() => render(baseline, p), /reason/);
  p.nfrOverrides = { 'NFR-NOPE-1': { target: 'x', reason: 'r' } };
  assert.throws(() => render(baseline, p), /not in the rendered baseline/);
  p.mcp = false;
  p.nfrOverrides = { 'NFR-MCP-8': { target: 'x', reason: 'r' } };
  assert.throws(() => render(baseline, p), /removed by a profile condition/);
});

test('additions get their own section and cannot shadow baseline IDs', () => {
  const p = profile();
  p.nfrAdditions = [{ id: 'NFR-GAME-1', requirement: 'Hold fairness', target: 'Hold measured on server ±10 ms', check: 'Alarm test', reason: 'GAME_RULES §Bidding' }];
  assert.match(render(baseline, p), /## Game-specific requirements[\s\S]*\| NFR-GAME-1 \| Hold fairness/);
  p.nfrAdditions[0].id = 'NFR-PERF-1';
  assert.throws(() => render(baseline, p), /already exists/);
});

test('missing profile keys fail loudly', () => {
  const p = profile();
  delete p.players;
  assert.throws(() => render(baseline, p), /players\./);
});
