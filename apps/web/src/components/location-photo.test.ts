import { describe, expect, it } from 'vitest';
import type { StorageLocation } from '@family/contracts';
import { canHaveLocationPhoto } from './location-photo';

function makeLocation(overrides: Partial<StorageLocation>): StorageLocation {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    parentId: '00000000-0000-4000-8000-000000000000',
    kind: 'container',
    name: '电视柜',
    icon: null,
    sortOrder: 0,
    note: null,
    imageUrl: null,
    mapShape: null,
    systemKey: null,
    archivedAt: null,
    depth: 2,
    pathLabel: '客厅 / 电视柜',
    itemCount: 0,
    createdAt: '2026-12-27T00:00:00.000Z',
    updatedAt: '2026-12-27T00:00:00.000Z',
    ...overrides,
  };
}

describe('canHaveLocationPhoto', () => {
  it('allows containers, zones, and slots while rejecting rooms and system nodes', () => {
    expect(canHaveLocationPhoto(makeLocation({ kind: 'container' }))).toBe(true);
    expect(canHaveLocationPhoto(makeLocation({ kind: 'zone' }))).toBe(true);
    expect(canHaveLocationPhoto(makeLocation({ kind: 'slot', depth: 3 }))).toBe(true);
    expect(canHaveLocationPhoto(makeLocation({ kind: 'room', parentId: null, depth: 1 }))).toBe(false);
    expect(canHaveLocationPhoto(makeLocation({ kind: 'room', parentId: null, depth: 1, systemKey: 'unsorted' }))).toBe(false);
  });
});
