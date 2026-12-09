import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildStackingPlan } from '../lib/stacking-plan.ts';
import type { Unit } from '@realadvisor/sites-sdk/types';

const unit = (over: Partial<Unit> & { id: string }): Unit => ({
  status: 'available',
  floor: 0,
  rooms: 3.5,
  living_surface: 95,
  price: 1_200_000,
  price_on_request: false,
  ...over,
} as Unit);

describe('buildStackingPlan', () => {
  it('stacks floors top-down and computes proportional m² weights', () => {
    const plan = buildStackingPlan(
      [
        unit({ id: 'g1', name: 'Lot A01', floor: 0, living_surface: 60 }),
        unit({ id: 'p1', name: 'Attique', floor: 3, floor_label: 'Attique', living_surface: 180 }),
        unit({ id: 'f1', name: 'Lot A11', floor: 1, living_surface: 90 }),
      ],
      { locale: 'fr-CH' },
    );

    assert.equal(plan.wings.length, 1);
    assert.deepEqual(
      plan.wings[0].floors.map((f) => f.floor),
      [3, 1, 0],
    );
    assert.equal(plan.wings[0].floors[0].label, 'Attique');
    assert.equal(plan.wings[0].floors[2].label, 'Rez');
    const attique = plan.wings[0].floors[0].units[0];
    const ground = plan.wings[0].floors[2].units[0];
    assert.ok(attique.areaWeight > ground.areaWeight, 'larger unit gets wider block weight');
    assert.ok(attique.areaWeight <= 2.4 && ground.areaWeight >= 0.7);
  });

  it('strictly suppresses prices on reserved, sold, and price_on_request units', () => {
    const plan = buildStackingPlan(
      [
        unit({ id: 'avail', status: 'available', price: 1_450_000 }),
        unit({ id: 'res', status: 'reserved', price: 1_300_000 }),
        unit({ id: 'sold', status: 'sold', price: 1_100_000 }),
        unit({ id: 'por', status: 'available', price: 2_000_000, price_on_request: true }),
      ],
      { locale: 'fr-CH' },
    );

    const byId = new Map(plan.wings[0].floors[0].units.map((u) => [u.id, u]));
    assert.equal(byId.get('avail')?.priceValue, 1_450_000);
    assert.equal(byId.get('res')?.priceValue, null);
    assert.equal(byId.get('sold')?.priceValue, null);
    assert.equal(byId.get('por')?.priceValue, null);
    assert.deepEqual(plan.counts, { total: 4, available: 2, reserved: 1, sold: 1 });
  });

  it('groups multi-wing buildings when building hints exist', () => {
    const plan = buildStackingPlan(
      [
        unit({ id: 'a1', name: 'Bâtiment A - 101', floor: 1 }),
        unit({ id: 'b1', name: 'Bâtiment B - 101', floor: 1 }),
        unit({ id: 'm1', name: 'Lot 01', floor: 0 }),
      ],
      { locale: 'fr-CH' },
    );
    assert.equal(plan.hasMultipleWings, true);
    assert.equal(plan.wings[0].wing, 'Bâtiment principal');
    assert.equal(plan.wings.length, 3);
  });
});
