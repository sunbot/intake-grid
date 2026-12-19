import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LAST, draftCommand, findRows, findTarget, historyCommand, parseAmount } from './followUp.ts';

test('amount corrections', () => {
  assert.deepEqual(draftCommand('Actually, make that one ounce.'), { kind: 'amount', target: LAST, amount: 1, unit: 'ounce' });
  assert.deepEqual(draftCommand('change the fish to 2 oz'), { kind: 'amount', target: 'fish', amount: 2, unit: 'oz' });
  assert.deepEqual(draftCommand('make it two'), { kind: 'amount', target: LAST, amount: 2, unit: null });
  assert.deepEqual(draftCommand('make the rice half a cup'), { kind: 'amount', target: 'rice', amount: 0.5, unit: 'cup' });
  assert.deepEqual(draftCommand('the apple was 1 1/2 cups'), { kind: 'amount', target: 'apple', amount: 1.5, unit: 'cups' });
  assert.deepEqual(draftCommand('make that two eggs'), { kind: 'amount', target: LAST, amount: 2, unit: 'eggs' });
  assert.deepEqual(draftCommand('no, make that 200g'), { kind: 'amount', target: LAST, amount: 200, unit: 'g' });
});

test('removing a food', () => {
  assert.deepEqual(draftCommand('Remove the apple.'), { kind: 'remove', target: 'apple' });
  assert.deepEqual(draftCommand('take out the fish please'), { kind: 'remove', target: 'fish' });
  assert.deepEqual(draftCommand('delete that'), { kind: 'remove', target: LAST });
  assert.deepEqual(draftCommand('remove the toast from the list'), { kind: 'remove', target: 'toast' });
  assert.deepEqual(draftCommand("I didn't have the apple"), { kind: 'remove', target: 'apple' });
});

test('meal and day corrections', () => {
  assert.deepEqual(draftCommand('That was for lunch.'), { kind: 'meal', meal: 'Lunch' });
  assert.deepEqual(draftCommand('make it dinner'), { kind: 'meal', meal: 'Dinner' });
  assert.deepEqual(draftCommand('it was a snack'), { kind: 'meal', meal: 'Snack' });
  assert.deepEqual(draftCommand('for breakfast'), { kind: 'meal', meal: 'Breakfast' });
  assert.deepEqual(draftCommand('Make that yesterday.'), { kind: 'day', offset: -1 });
  assert.deepEqual(draftCommand('that was the day before yesterday'), { kind: 'day', offset: -2 });
  assert.deepEqual(draftCommand('move it to today'), { kind: 'day', offset: 0 });
});

test('anything that is not a clear correction goes to Ask as usual', () => {
  for (const s of ['toast for lunch', 'and an apple', 'add two eggs', 'two eggs and toast', 'lunch', 'what should I eat',
    'remove', 'make a smoothie', 'plan salmon for friday dinner', 'chicken soup recipes']) {
    assert.equal(draftCommand(s), null, s);
  }
});

test('spoken amounts', () => {
  assert.equal(parseAmount('one'), 1);
  assert.equal(parseAmount('half'), 0.5);
  assert.equal(parseAmount('two and a half'), 2.5);
  assert.equal(parseAmount('3/4'), 0.75);
  assert.equal(parseAmount('lots'), null);
});

test('finding the rows a correction means', () => {
  const rows = [
    { key: 'f', names: ['Fish (unspecified)', 'half an ounce of fish'] },
    { key: 'a', names: ['Apple', 'an apple'] },
    { key: 'e', names: ['Egg', 'two eggs'] },
  ];
  assert.deepEqual(findRows('apple', rows, 'e'), ['a']);
  assert.deepEqual(findRows('the eggs', rows, null), ['e']);
  assert.deepEqual(findRows('fish', rows, null), ['f']);
  assert.deepEqual(findRows(LAST, rows, 'a'), ['a'], 'that = the newest row');
  assert.deepEqual(findRows(LAST, rows, null), ['e'], 'or the last row');
  assert.deepEqual(findRows('cookie', rows, null), [], 'not on the card');
});

test('history words are recognised before corrections; anything more specific is unclear', () => {
  for (const s of ['undo', 'Undo that.', 'scratch that', 'Oops, scratch that', 'undo the last change', 'cancel that', 'never mind'])
    assert.equal(historyCommand(s), 'undo', s);
  for (const s of ['redo', 'Redo that', 'put it back']) assert.equal(historyCommand(s), 'redo', s);
  for (const s of ['start over', 'Clear the conversation', 'start again']) assert.equal(historyCommand(s), 'reset', s);
  assert.equal(historyCommand('undo lunch'), 'unclear');
  for (const s of ['scratch the toast', 'remove the apple', 'make that one ounce', 'two eggs']) assert.equal(historyCommand(s), null, s);
});

test('multi-word food names in amount corrections; a food named after "of" beats "that"', () => {
  const amt = (target: string, amount: number, unit: string | null) => ({ kind: 'amount', target, amount, unit });
  assert.deepEqual(draftCommand('change the chicken thighs to 4 oz'), amt('chicken thighs', 4, 'oz'));
  assert.deepEqual(draftCommand('make that 3 oz of chicken thighs'), amt('chicken thighs', 3, 'oz'));
  assert.deepEqual(draftCommand('Actually, make the chicken thighs 4 ounces.'), amt('chicken thighs', 4, 'ounces'));
  assert.deepEqual(draftCommand('set the chicken thighs to four ounces'), amt('chicken thighs', 4, 'ounces'));
  assert.deepEqual(draftCommand('change chicken thighs to 4 oz'), amt('chicken thighs', 4, 'oz'));
  assert.deepEqual(draftCommand('the chicken thighs were 4 oz'), amt('chicken thighs', 4, 'oz'));
  assert.deepEqual(draftCommand('make it 2 cups of brown rice'), amt('brown rice', 2, 'cups'));
  assert.deepEqual(draftCommand('make the 2 eggs 3'), amt('2 eggs', 3, null), '"the" alone is not a name');
  // Unchanged: pronouns, one-word names and the existing phrasings.
  assert.deepEqual(draftCommand('change the chicken to 4 oz'), amt('chicken', 4, 'oz'));
  assert.deepEqual(draftCommand('make that one ounce'), amt(LAST, 1, 'ounce'));
  assert.deepEqual(draftCommand('make it two apples'), amt(LAST, 2, 'apples'));
  assert.equal(draftCommand('make that chicken thighs instead'), null, 'no amount: goes to Ask');
});

test('a row called exactly the name wins; otherwise every row that fits is returned for the caller to ask', () => {
  const rows = [
    { key: 't', names: ['Chicken, thigh, skinless, roasted', 'chicken thighs'] },
    { key: 'b', names: ['Chicken, breast, skinless, roasted', 'chicken breast'] },
    { key: 'g', names: ['Collards, boiled', 'collard greens'] },
  ];
  assert.deepEqual(findRows('chicken thighs', rows, 'g'), ['t'], 'named beats the newest row');
  assert.deepEqual(findRows('chicken', rows, 'g'), ['t', 'b'], 'ambiguous');
  const withPlain = [...rows, { key: 'c', names: ['Chicken, roasted', 'chicken'] }];
  assert.deepEqual(findRows('chicken', withPlain, 'g'), ['c'], 'the row called just "chicken"');
});

test('a food named straight after the unit (no "of") is the food the amount is about', () => {
  const amt = (target: string, amount: number, unit: string | null) => ({ kind: 'amount', target, amount, unit });
  assert.deepEqual(draftCommand('make that 3 oz chicken thighs'), amt('chicken thighs', 3, 'oz'));
  assert.deepEqual(draftCommand('Actually, make that three ounces chicken thighs.'), amt('chicken thighs', 3, 'ounces'));
  assert.deepEqual(draftCommand('make it 2 cups brown rice'), amt('brown rice', 2, 'cups'));
  assert.deepEqual(draftCommand('make that a tablespoon olive oil'), amt('olive oil', 1, 'tablespoon'));
  // Not a unit: kept as the unit word, as before ("two eggs" is a count of the last food).
  assert.deepEqual(draftCommand('make that two eggs'), amt(LAST, 2, 'eggs'));
  assert.deepEqual(draftCommand('make that 3 oz'), amt(LAST, 3, 'oz'));
});

test('two foods named for one amount are both kept, for the card to check', () => {
  const amt = (target: string, amount: number, unit: string, also: string) => ({ kind: 'amount', target, amount, unit, also });
  assert.deepEqual(draftCommand('change the chicken thighs to 4 oz of collards'), amt('chicken thighs', 4, 'oz', 'collards'));
  assert.deepEqual(draftCommand('make the chicken 3 oz collard greens'), amt('chicken', 3, 'oz', 'collard greens'));
  assert.deepEqual(draftCommand('change the chicken to 4 oz of chicken thighs'), amt('chicken', 4, 'oz', 'chicken thighs'));
});

test('findTarget: the same food under two names is fine, the narrower name wins, different foods conflict', () => {
  const rows = [
    { key: 't', names: ['Chicken, thigh, skinless, roasted', 'chicken thighs'] },
    { key: 'g', names: ['Collards, boiled', 'collard greens'] },
  ];
  const both = [...rows, { key: 'b', names: ['Chicken, breast, skinless, roasted', 'chicken breast'] }];
  assert.deepEqual(findTarget({ target: 'chicken thighs' }, rows, 'g'), { keys: ['t'] }, 'no second name: findRows');
  assert.deepEqual(findTarget({ target: LAST }, rows, 'g'), { keys: ['g'] });
  assert.deepEqual(findTarget({ target: 'chicken', also: 'chicken thighs' }, rows, 'g'), { keys: ['t'] }, 'same row');
  assert.deepEqual(findTarget({ target: 'chicken', also: 'chicken thighs' }, both, 'g'), { keys: ['t'] }, 'narrower wins');
  assert.deepEqual(findTarget({ target: 'chicken thighs', also: 'chicken' }, both, 'g'), { keys: ['t'] }, 'either order');
  assert.deepEqual(findTarget({ target: 'chicken thighs', also: 'collards' }, rows, 'g'), { conflict: ['chicken thighs', 'collards'] });
  assert.deepEqual(findTarget({ target: 'chicken', also: 'rice' }, rows, 'g'), { conflict: ['chicken', 'rice'] }, 'not on the card');
});
