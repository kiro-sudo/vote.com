import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { getDictionary } from './lib/i18n';

describe('User Guide 6-step WebP photo configuration', () => {
  it('uses only the 6 compressed WebP step photos in both English and Myanmar', () => {
    for (const lang of ['en', 'my'] as const) {
      const dict = getDictionary(lang);
      const guide = dict.userGuide;

      assert.ok(guide.bannerTitle.length > 0);
      assert.ok(guide.bannerDescription.length > 0);
      assert.ok(guide.bannerLink.length > 0);
      assert.ok(guide.pageTitle.length > 0);

      assert.equal('pageSubtitle' in guide, false);
      assert.equal('sections' in guide, false);
      assert.equal('ctaTitle' in guide, false);
      assert.equal('ctaBody' in guide, false);

      assert.equal(guide.photos.length, 6);
      guide.photos.forEach((photo, index) => {
        const expectedStep = index + 1;
        assert.equal(photo.step, expectedStep);
        assert.equal(photo.imageSrc, `/assets/user-guide/step-${expectedStep}.webp`);
      });
    }
  });

  it('stores valid compressed WebP assets for steps 1-6 and removes old assets', () => {
    const guideDir = path.join(process.cwd(), 'public', 'assets', 'user-guide');
    const files = fs.readdirSync(guideDir).sort();

    assert.deepEqual(files, [
      'step-1.webp',
      'step-2.webp',
      'step-3.webp',
      'step-4.webp',
      'step-5.webp',
      'step-6.webp',
    ]);

    for (const file of files) {
      const buf = fs.readFileSync(path.join(guideDir, file));
      assert.ok(buf.length > 10_000, `${file} should be a non-empty WebP file`);
      assert.equal(buf.subarray(0, 4).toString('ascii'), 'RIFF');
      assert.equal(buf.subarray(8, 12).toString('ascii'), 'WEBP');
    }
  });
});
