import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

describe('Full uncropped candidate photo display across public and admin views', () => {
  it('never crops candidate photos with object-cover in PublicVotingApp or CandidateManager', () => {
    const publicApp = fs.readFileSync('./components/PublicVotingApp.tsx', 'utf8');
    const candidateMgr = fs.readFileSync('./components/admin/CandidateManager.tsx', 'utf8');
    const storageSvc = fs.readFileSync('./lib/storage-service.ts', 'utf8');

    assert.equal(publicApp.includes('object-cover'), false);
    assert.equal(candidateMgr.includes('object-cover'), false);

    // Every candidate SafeImage call should use object-contain
    const publicCandidateMatches = publicApp.match(/kind="candidate"[\s\S]{0,160}?className="([^"]+)"/g) ?? [];
    assert.equal(publicCandidateMatches.length, 4);
    for (const block of publicCandidateMatches) {
      assert.ok(block.includes('object-contain'), `Expected object-contain in: ${block}`);
    }

    const adminCandidateMatches = candidateMgr.match(/kind="candidate"[\s\S]{0,160}?className="([^"]+)"/g) ?? [];
    assert.equal(adminCandidateMatches.length, 2);
    for (const block of adminCandidateMatches) {
      assert.ok(block.includes('object-contain'), `Expected object-contain in: ${block}`);
    }

    // Upload compression must scale proportionally without fixed-aspect cropping
    assert.ok(storageSvc.includes('Math.min(1, maxDim / Math.max(img.width, img.height))'));
  });
});
