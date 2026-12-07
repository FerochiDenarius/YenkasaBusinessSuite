import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createUpdateReportQueue } from './update-report-queue';

describe('persistent update report queue', () => {
  let directory: string;
  const event = {
    attempt_id: randomUUID(), current_version: '0.1.10', target_version: '0.1.11',
    stage: 'download', event: 'installation_failed', error_code: 'NETWORK',
  };
  beforeEach(() => { directory = mkdtempSync(join(tmpdir(), 'yk-report-')); });
  afterEach(() => rmSync(directory, { recursive: true, force: true }));

  it('retains events and their IDs across queue recreation', () => {
    const queue = createUpdateReportQueue(directory);
    expect(queue.enqueue(event)).toBe(true);
    const original = queue.peek();
    expect(original).toHaveLength(1);
    expect(createUpdateReportQueue(directory).peek()).toEqual(original);
  });

  it('removes only acknowledged events including after recreation', () => {
    const queue = createUpdateReportQueue(directory);
    queue.enqueue(event);
    queue.enqueue(event);
    const [first, second] = queue.peek();
    expect(first.event_id).not.toBe(second.event_id);
    queue.acknowledge([first.event_id, randomUUID()]);
    expect(createUpdateReportQueue(directory).peek()).toEqual([second]);
    queue.acknowledge([first.event_id]);
    expect(queue.peek()).toEqual([second]);
  });

  it('does not persist extra sensitive fields', () => {
    const queue = createUpdateReportQueue(directory);
    const input = { ...event, detail: 'private-token-123', password: 'private-password' };
    expect(queue.enqueue(input)).toBe(true);
    const stored = readFileSync(join(directory, 'remote-events.json'), 'utf8');
    expect(stored).not.toContain('private');
    expect(Object.keys(queue.peek()[0]).sort()).toEqual([
      'event_id','attempt_id','current_version','target_version','stage','event','error_code','occurred_at',
    ].sort());
  });

  it.each([
    { stage: 'private-stage' }, { event: 'library_error' }, { error_code: 'private-token' },
    { current_version: 'invalid' }, { target_version: 'invalid' }, { attempt_id: 'invalid' },
  ])('rejects invalid metadata %j', patch => {
    const queue = createUpdateReportQueue(directory);
    expect(queue.enqueue({ ...event, ...patch })).toBe(false);
    expect(queue.peek()).toEqual([]);
  });

  it('limits batches to twenty events', () => {
    const queue = createUpdateReportQueue(directory);
    for (let i = 0; i < 21; i++) queue.enqueue(event);
    const batch = queue.peek();
    expect(batch).toHaveLength(20);
    queue.acknowledge(batch.map(row => row.event_id));
    expect(queue.peek()).toHaveLength(1);
  });

  it('filters expired records on reload', () => {
    const queue = createUpdateReportQueue(directory);
    queue.enqueue(event);
    const row = queue.peek()[0];
    writeFileSync(join(directory, 'remote-events.json'), JSON.stringify([
      { ...row, occurred_at: new Date(Date.now() - 90 * 86400000).toISOString() },
    ]));
    expect(queue.peek()).toEqual([]);
  });

  it('archives a corrupted queue and accepts new events', () => {
    const file = join(directory, 'remote-events.json');
    writeFileSync(file, '{broken');
    const queue = createUpdateReportQueue(directory);
    expect(queue.enqueue({ ...event, error_code: 'INVALID_METADATA' })).toBe(true);
    expect(readFileSync(file + '.corrupt', 'utf8')).toBe('{broken');
    expect(createUpdateReportQueue(directory).peek()).toMatchObject([{ error_code: 'INVALID_METADATA' }]);
  });
  it('keeps only the newest 500 events', () => {
    const file = join(directory, 'remote-events.json');
    const queue = createUpdateReportQueue(directory);
    queue.enqueue(event);
    const oldest = queue.peek()[0];
    const full = [oldest, ...Array.from({ length: 499 }, () => ({ ...oldest, event_id: randomUUID() }))];
    writeFileSync(file, JSON.stringify(full));
    queue.enqueue(event);
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    expect(saved).toHaveLength(500);
    expect(saved[0]).toEqual(full[1]);
  });
});
