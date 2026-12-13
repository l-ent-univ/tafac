import assert from 'node:assert/strict'
import test from 'node:test'
import { countHomeServices, homeListsEveryApp } from '../src/homeLayout.js'

const item = (id, more = {}) => ({ id, label: id, ...more })

test('the services are Tafac\'s own pages, not the pages that come with them', () => {
  const items = [item('grades'), item('planning'), item('mail'), item('assiduity'), item('student-life'), item('moodle')]
  assert.equal(countHomeServices(items), 4)
  assert.equal(countHomeServices([item('home'), item('assiduity'), item('student-life')]), 0)
})

test('a service counts as a page or as a link, not greyed out', () => {
  assert.equal(countHomeServices([item('mail', { href: '/__ent_auth/mail/open' }), item('moodle', { href: 'https://moodle.exemple.test/my/' })]), 2)
  assert.equal(countHomeServices([item('grades', { disabled: true }), item('planning')]), 1)
})

test('three services or fewer: every application on « Accueil »', () => {
  // A planning, a mail and Moodle, no grades.
  assert.equal(homeListsEveryApp([item('planning'), item('mail'), item('moodle')]), true)
  // A planning and Moodle, no grades nor mail.
  assert.equal(homeListsEveryApp([item('planning'), item('moodle')]), true)
  assert.equal(homeListsEveryApp([item('moodle')]), true)
  assert.equal(homeListsEveryApp([]), true)
  // A BDE's page doesn't make a fourth.
  assert.equal(homeListsEveryApp([item('planning'), item('mail'), item('moodle'), item('student-life')]), true)
})

test('the four services: the cards, the favourites above them', () => {
  assert.equal(homeListsEveryApp([item('grades'), item('planning'), item('mail'), item('moodle')]), false)
  assert.equal(homeListsEveryApp([item('grades'), item('planning'), item('mail'), item('assiduity'), item('moodle')]), false)
  // « Mes notes » greyed out isn't a service: three are left.
  assert.equal(homeListsEveryApp([item('grades', { disabled: true }), item('planning'), item('mail'), item('moodle')]), true)
})

test('no nav items at all is no service', () => {
  assert.equal(countHomeServices(null), 0)
  assert.equal(countHomeServices(undefined), 0)
  assert.equal(countHomeServices([null, undefined]), 0)
})
