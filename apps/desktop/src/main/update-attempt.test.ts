import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { createUpdateAttemptTracker } from './update-attempt';

it('preserves the pending attempt across tracker instances until it is cleared', () => {
  const directory = mkdtempSync(join(tmpdir(), 'yk-attempt-'));
  try {
    const attempt = { id: randomUUID(), target: '0.1.11' };
    createUpdateAttemptTracker(directory).save(attempt);
    const restarted = createUpdateAttemptTracker(directory);
    expect(restarted.read()).toEqual(attempt);
    restarted.clear();
    expect(createUpdateAttemptTracker(directory).read()).toBeNull();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

it('ignores malformed attempt data and can save a new attempt', () => {
  const directory = mkdtempSync(join(tmpdir(), 'yk-attempt-'));
  try {
    writeFileSync(join(directory, 'pending-attempt.json'), '{');
    const tracker = createUpdateAttemptTracker(directory);
    expect(tracker.read()).toBeNull();
    const attempt = { id: randomUUID(), target: '0.1.11' };
    tracker.save(attempt);
    expect(tracker.read()).toEqual(attempt);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
