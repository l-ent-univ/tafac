import { useSyncExternalStore } from 'react'
import { isBdeEnabled, watchBdeEnabled } from './bdeEnabled'

// Whether the bureaux des étudiants are open on this server
// (src/bdeEnabled.js), followed: what reads it draws again when a session
// check says otherwise.
export function useBdeEnabled() {
  return useSyncExternalStore(watchBdeEnabled, isBdeEnabled, () => false)
}
