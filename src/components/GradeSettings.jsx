import { setGradePrivacy, useGradePrivacySettings } from '../gradePrivacy'
import { r } from '../register.js'
import SettingsGroup, { SwitchRow } from './SettingsGroup'

// Réglages › Notes: the student's own average masked on screen, and the
// promo comparison, as a whole or part by part (src/gradePrivacy.js).
function GradeSettings() {
  const prefs = useGradePrivacySettings()

  return (
    <>
      <SettingsGroup title="Ma moyenne">
        <SwitchRow
          icon="ph:eye-slash"
          label="Masquer ma moyenne"
          description={r('Cachée à l’écran, touche-la pour l’afficher', 'Cachée à l’écran, touchez-la pour l’afficher')}
          checked={prefs.hideAverage}
          onChange={(hideAverage) => setGradePrivacy({ hideAverage })}
        />
      </SettingsGroup>

      <SettingsGroup
        title="Comparaison avec la promo"
        footer={prefs.compare ? null : r('Tes notes et tes moyennes restent affichées, sans celles des autres', 'Vos notes et vos moyennes restent affichées, sans celles des autres')}
      >
        <SwitchRow
          icon="ph:users"
          label="Comparer avec la promo"
          description="Moyennes, notes extrêmes, rangs et répartition"
          checked={prefs.compare}
          onChange={(compare) => setGradePrivacy({ compare })}
        />
        {prefs.compare ? (
          <>
            <SwitchRow
              icon="ph:equals"
              label="Moyenne de la promo"
              description={r('Et l’écart de ta note à cette moyenne', 'Et l’écart de votre note à cette moyenne')}
              checked={prefs.promoAverage}
              onChange={(promoAverage) => setGradePrivacy({ promoAverage })}
            />
            <SwitchRow
              icon="ph:arrows-horizontal"
              label="Notes min. et max."
              description="La plus basse et la plus haute de la promo"
              checked={prefs.minMax}
              onChange={(minMax) => setGradePrivacy({ minMax })}
            />
            <SwitchRow
              icon="ph:ranking"
              label="Rangs"
              description={r('Ton rang au semestre, dans tes groupes et par UE', 'Votre rang au semestre, dans vos groupes et par UE')}
              checked={prefs.ranks}
              onChange={(ranks) => setGradePrivacy({ ranks })}
            />
            <SwitchRow
              icon="ph:chart-bar"
              label="Répartition des notes"
              description="L’histogramme des notes de la promo"
              checked={prefs.histogram}
              onChange={(histogram) => setGradePrivacy({ histogram })}
            />
          </>
        ) : null}
      </SettingsGroup>
    </>
  )
}

export default GradeSettings
