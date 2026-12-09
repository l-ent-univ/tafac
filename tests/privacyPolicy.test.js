import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isPrivacyPolicyPath, PRIVACY_POLICY_PATH, PRIVACY_POLICY_URL } from '../src/privacyPolicy.js'

test('the privacy policy has one address, with or without a slash at the end', () => {
  assert.equal(PRIVACY_POLICY_PATH, '/confidentialite')
  assert.equal(PRIVACY_POLICY_URL, 'https://tafac.fr/confidentialite')
  for (const path of ['/confidentialite', '/confidentialite/']) assert.equal(isPrivacyPolicyPath(path), true, path)
  for (const path of ['/', '/login', '/confidentialite/x', '/Confidentialite', null]) assert.equal(isPrivacyPolicyPath(path), false, String(path))
})
