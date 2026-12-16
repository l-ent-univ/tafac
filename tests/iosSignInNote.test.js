import assert from 'node:assert/strict'
import test from 'node:test'
import { iosAboutDisclaimer, iosPasswordNote } from '../src/iosSignInNote.js'
import { setRegister } from '../src/register.js'
import { branding as neutralBranding } from '../universities/neutral.js'
import { listUniversityIds } from '../universities/index.js'

const brandings = [neutralBranding]
for (const id of listUniversityIds()) {
  brandings.push((await import(`../universities/${id}/shared.js`)).branding)
}

test('the iOS sign-in note says where the password is kept, in both registers', () => {
  setRegister('vous')
  assert.match(iosPasswordNote(), /^Votre mot de passe .*trousseau de l'iPhone.*déconnectiez$/)
  setRegister('tu')
  assert.match(iosPasswordNote(), /^Ton mot de passe .*trousseau de l'iPhone.*déconnectes$/)
  setRegister('vous')
})

test('every university: the iOS disclaimer keeps its first sentence, never « jamais stockés »', () => {
  for (const branding of brandings) {
    const disclaimer = branding.about?.disclaimer
    if (!disclaimer) continue
    const ios = iosAboutDisclaimer(disclaimer)
    assert.ok(ios.startsWith('Tafac est un projet étudiant indépendant'), ios)
    assert.doesNotMatch(ios, /jamais/)
    assert.match(ios, /trousseau de l'iPhone/)
  }
})

test('a disclaimer without a sentence on identifiers keeps all of it', () => {
  assert.equal(iosAboutDisclaimer('Projet étudiant.'), "Projet étudiant. Les identifiants ne sont envoyés qu'à l'université. L'appli les garde dans le trousseau de l'iPhone pour se reconnecter seule et les efface à la déconnexion.")
  assert.equal(iosAboutDisclaimer(''), '')
  assert.equal(iosAboutDisclaimer(undefined), undefined)
})
