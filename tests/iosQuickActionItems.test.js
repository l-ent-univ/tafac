import test from 'node:test'
import assert from 'node:assert/strict'
import { quickActionItems } from '../src/iosQuickActionItems.js'

const HOME = { id: 'home', label: 'Accueil', page: 'home' }
const GRADES = { id: 'grades', label: 'Mes notes', page: 'grades' }
const PLANNING = { id: 'planning', label: 'Planning', page: 'planning' }
const MAIL = { id: 'mail', label: 'Messagerie', shortLabel: 'Mail', page: 'mail' }
const MOODLE = { id: 'moodle', label: 'Moodle', page: 'moodle' }

test('the tabs a quick action opens, in the menu\'s order, with their full label', () => {
  assert.deepEqual(quickActionItems([HOME, GRADES, PLANNING, MAIL, MOODLE]), [
    { id: 'planning', label: 'Planning' },
    { id: 'mail', label: 'Messagerie' },
    { id: 'grades', label: 'Mes notes' },
  ])
})

test('a university without grades never offers « Mes notes », nor greyed ones', () => {
  assert.deepEqual(quickActionItems([HOME, PLANNING, MAIL]).map((item) => item.id), ['planning', 'mail'])
  const greyed = { id: 'grades', label: 'Mes notes', disabled: true, disabledTitle: 'Bientôt' }
  assert.deepEqual(quickActionItems([HOME, greyed, PLANNING]).map((item) => item.id), ['planning'])
})

test('a link tab (the webmail) is no quick action', () => {
  const webmail = { id: 'mail', label: 'Messagerie', href: '/__ent_auth/mail/open', target: '_blank' }
  assert.deepEqual(quickActionItems([HOME, GRADES, webmail]).map((item) => item.id), ['grades'])
})

test('no tabs, no quick actions', () => {
  assert.deepEqual(quickActionItems([]), [])
  assert.deepEqual(quickActionItems([HOME, MOODLE]), [])
})
