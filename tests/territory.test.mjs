import test from 'node:test'
import assert from 'node:assert/strict'
import { matchWinner, nextTerritoryLeader, resolveOwner } from '../src/game/territory.ts'

const radius = 100

test('neutral cells can be claimed and then stolen by either side', () => {
  assert.equal(resolveOwner(0, 25, 400, radius), 1)
  assert.equal(resolveOwner(1, 400, 25, radius), 2)
  assert.equal(resolveOwner(2, 25, 400, radius), 1)
})

test('when both capture ranges overlap, the closer character wins', () => {
  assert.equal(resolveOwner(0, 25, 36, radius), 1)
  assert.equal(resolveOwner(1, 36, 25, radius), 2)
  assert.equal(resolveOwner(2, 25, 25, radius), 2)
  assert.equal(resolveOwner(0, 25, 25, radius), 0)
})

test('out-of-range cells retain ownership', () => {
  assert.equal(resolveOwner(1, 121, 144, radius), 1)
})

test('winner uses cell totals and supports a draw', () => {
  assert.equal(matchWinner(120, 100), 'santa')
  assert.equal(matchWinner(100, 120), 'grinch')
  assert.equal(matchWinner(120, 120), 'draw')
})

test('rank changes only after a side passes the other', () => {
  assert.equal(nextTerritoryLeader('santa', 10, 12), 'grinch')
  assert.equal(nextTerritoryLeader('grinch', 12, 12), 'grinch')
  assert.equal(nextTerritoryLeader('grinch', 13, 12), 'santa')
})
