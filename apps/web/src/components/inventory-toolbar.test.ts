import { describe, expect, it } from 'vitest';
import type {
  InventoryBatch,
  InventoryItem,
  SmartHomeDevice,
  StorageLocation,
} from '@family/contracts';
import { filterInventoryItems } from './inventory-toolbar';
import { filterSmartHomeWhitelist } from './smart-home-devices';

const LOCATIONS: StorageLocation[] = [
  {
    id: 'loc-fridge',
    parentId: null,
    kind: 'container',
    name: '冰箱冷藏',
    pathLabel: '厨房 / 冰箱冷藏',
    depth: 1,
    icon: null,
    sortOrder: 0,
    mapShape: null,
    note: null,
    imageUrl: null,
    systemKey: null,
    archivedAt: null,
    itemCount: 1,
    createdAt: '2027-01-01T00:00:00.000Z',
    updatedAt: '2027-01-01T00:00:00.000Z',
  },
];

const ITEMS: InventoryItem[] = [
  {
    id: 'item-milk',
    householdId: 'hh-1',
    ingredientId: null,
    name: '鲜牛奶',
    category: '饮料',
    quantity: '2',
    unit: '盒',
    lowStockThreshold: '1',
    restockQuantity: '4',
    defaultLocationId: 'loc-fridge',
    createdAt: '2027-01-01T00:00:00.000Z',
    updatedAt: '2027-01-01T00:00:00.000Z',
  },
  {
    id: 'item-salt',
    householdId: 'hh-1',
    ingredientId: null,
    name: '海盐',
    category: '调料',
    quantity: '0',
    unit: '袋',
    lowStockThreshold: '1',
    restockQuantity: '2',
    defaultLocationId: null,
    createdAt: '2027-01-01T00:00:00.000Z',
    updatedAt: '2027-01-01T00:00:00.000Z',
  },
];

const BATCHES: InventoryBatch[] = [
  {
    id: 'batch-1',
    householdId: 'hh-1',
    inventoryItemId: 'item-milk',
    inventoryItem: ITEMS[0]!,
    quantity: '2',
    receivedOn: '2027-01-01',
    productionDate: null,
    expiresOn: '2027-01-04',
    openedOn: null,
    locationId: 'loc-fridge',
    locationUpdatedAt: null,
    status: 'expiring',
    daysRemaining: 2,
    version: 1,
    createdAt: '2027-01-01T00:00:00.000Z',
    updatedAt: '2027-01-01T00:00:00.000Z',
  } as unknown as InventoryBatch,
];

describe('filterInventoryItems', () => {
  it('filters by low stock, expiring status, category, and storage location name', () => {
    expect(
      filterInventoryItems({
        items: ITEMS,
        categoryFilter: '全部',
        statusFilter: 'low',
        query: '',
        locations: LOCATIONS,
        activeBatches: BATCHES,
      }).map((i) => i.id),
    ).toEqual(['item-salt']);

    expect(
      filterInventoryItems({
        items: ITEMS,
        categoryFilter: '全部',
        statusFilter: 'expiring',
        query: '',
        locations: LOCATIONS,
        activeBatches: BATCHES,
      }).map((i) => i.id),
    ).toEqual(['item-milk']);

    expect(
      filterInventoryItems({
        items: ITEMS,
        categoryFilter: '全部',
        statusFilter: 'all',
        query: '冰箱冷藏',
        locations: LOCATIONS,
        activeBatches: BATCHES,
      }).map((i) => i.id),
    ).toEqual(['item-milk']);
  });
});

describe('filterSmartHomeWhitelist', () => {
  const devices: SmartHomeDevice[] = [
    {
      id: 'dev-1',
      haDeviceId: 'ha-1',
      primaryEntityId: 'light.living_main',
      primaryDomain: 'light',
      displayName: '客厅吸顶灯',
      area: '客厅',
      icon: 'light',
      controllable: true,
      minRole: 'member',
      featuredEntityIds: [],
      hiddenEntityIds: [],
      pinnedToToday: false,
      legacy: false,
      sortOrder: 0,
      createdAt: '2027-01-01T00:00:00.000Z',
      updatedAt: '2027-01-01T00:00:00.000Z',
    },
    {
      id: 'dev-2',
      haDeviceId: 'ha-2',
      primaryEntityId: 'light.study_desk',
      primaryDomain: 'light',
      displayName: '书房台灯',
      area: '书房',
      icon: 'light',
      controllable: true,
      minRole: 'admin',
      featuredEntityIds: [],
      hiddenEntityIds: [],
      pinnedToToday: false,
      legacy: false,
      sortOrder: 1,
      createdAt: '2027-01-01T00:00:00.000Z',
      updatedAt: '2027-01-01T00:00:00.000Z',
    },
  ];

  it('filters by area and query while keeping focused device visible', () => {
    expect(filterSmartHomeWhitelist(devices, '', '书房').map((d) => d.id)).toEqual(['dev-2']);
    expect(filterSmartHomeWhitelist(devices, 'living_main', '全部').map((d) => d.id)).toEqual(['dev-1']);
    expect(filterSmartHomeWhitelist(devices, '', '书房', 'dev-1').map((d) => d.id)).toEqual(['dev-1', 'dev-2']);
  });
});
