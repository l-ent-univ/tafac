import { useSyncExternalStore } from 'react'
import { ADVANCED_SETTINGS_EVENT, ADVANCED_SETTINGS_KEY, readAdvancedSettings } from './mcpSetup.js'

// Réglages › À propos › « Paramètres avancés », kept in step with the
// switch (this tab or another).
function subscribe(onChange) {
  const onStorage = (event) => {
    if (event.key === null || event.key === ADVANCED_SETTINGS_KEY) onChange()
  }
  window.addEventListener(ADVANCED_SETTINGS_EVENT, onChange)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(ADVANCED_SETTINGS_EVENT, onChange)
    window.removeEventListener('storage', onStorage)
  }
}

export function useAdvancedSettings() {
  return useSyncExternalStore(subscribe, () => readAdvancedSettings(), () => false)
}
