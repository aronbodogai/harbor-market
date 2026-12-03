import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../', import.meta.url);
const profile = JSON.parse(readFileSync(new URL('game.profile.json', root), 'utf8'));
const manifest = readFileSync(new URL('NARRATION.md', root), 'utf8');
if (profile.narration) {
  for (const language of profile.languages.required) {
    test(language + ' has one locally bundled audio clip per caption', () => {
      const catalog = JSON.parse(readFileSync(new URL('src/shared/i18n/' + language + '.json', root), 'utf8'));
      const scenes = Object.keys(catalog.ex);
      assert.deepEqual(scenes, scenes.map((_, index) => 's' + (index + 1)));
      assert.ok(scenes.length);
      const audioDirectory = new URL('public/narration/' + language + '/', root);
      assert.deepEqual(readdirSync(audioDirectory).sort(), scenes.map(scene => scene + '.mp3').sort());
      for (const scene of scenes) {
        const clip = readFileSync(new URL(scene + '.mp3', audioDirectory));
        assert.ok(clip.length > 1000 && clip.length <= 250_000, scene + ' clip size');
        assert.equal(clip.subarray(0, 3).toString('ascii'), 'ID3', scene + ' is an MP3');
        const line = '- \u0060ex.' + scene + '\u0060 · **' + catalog.tutorialTitles[scene] + '** · ' + catalog.ex[scene];
        assert.ok(manifest.includes(line), language + ' narration manifest matches ' + scene);
      }
    });
  }
}
