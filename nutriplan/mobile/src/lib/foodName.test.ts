import assert from 'node:assert/strict';
import { test } from 'node:test';
import { friendlyFoodName } from './foodName.ts';

test('a category with only a descriptor after it is the food itself', () => {
  // "Fish, NFS" once showed as just "NFS" in Ask's review; it now says USDA didn't know which fish.
  assert.equal(friendlyFoodName('Fish, NFS'), 'Fish (unspecified)');
  assert.equal(friendlyFoodName('Chicken, NFS'), 'Chicken (unspecified)');
  assert.match(friendlyFoodName('Fish, raw'), /^Fish\b/);
  assert.match(friendlyFoodName('Fish, cooked'), /^Fish\b/);
});

test('a category followed by a food still drops the category', () => {
  assert.equal(friendlyFoodName('Nuts, almonds'), 'Almonds');
  assert.match(friendlyFoodName('Fish, salmon, Atlantic, farmed, raw'), /^Salmon\b/);
});
