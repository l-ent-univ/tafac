import universityConfig from '@university'
import { buildSelectOptions } from '../planningSelectOptions'
import PlanningSelect from './PlanningSelect'
import SettingsGroup from './SettingsGroup'

const labels = {
  year: universityConfig.planning?.selectionLabels?.year || 'Année',
  td: universityConfig.planning?.selectionLabels?.td || 'Classe TD',
  tp: universityConfig.planning?.selectionLabels?.tp || 'Classe TP',
}

// The year, the TD and the TP as Mon compte's « Mon groupe » shows them,
// on a first screen (GroupSetupPage, the iOS first launch's group step),
// and what went wrong loading them. `picker`: useGroupPicker's.
function GroupFields({
  picker,
  yearOptions = [],
  tdOptions = [],
  tpOptions = [],
  selectedYear = null,
  selectedTd = null,
  loadingStep = null,
  errorMessage = '',
  footer = 'Modifiable ensuite dans Mon compte',
  onYearChange,
  onTdChange,
  onRetry,
}) {
  const placeholder = (step) => (loadingStep === step ? 'Chargement...' : 'Choisir')
  const pick = (options, onPick) => (resourceId) => {
    const option = options.find((candidate) => candidate.resourceId === resourceId)
    if (option) onPick(option)
  }

  return (
    <>
      <SettingsGroup footer={footer}>
        <PlanningSelect
          label={labels.year}
          value={selectedYear?.resourceId ?? ''}
          options={buildSelectOptions(yearOptions, selectedYear)}
          placeholder={placeholder('year')}
          disabled={picker.busy || yearOptions.length === 0}
          onChange={pick(yearOptions, onYearChange)}
        />
        <PlanningSelect
          label={labels.td}
          value={selectedTd?.resourceId ?? ''}
          options={buildSelectOptions(tdOptions, selectedTd)}
          placeholder={placeholder('td')}
          disabled={picker.busy || !selectedYear || tdOptions.length === 0}
          onChange={pick(tdOptions, onTdChange)}
        />
        <PlanningSelect
          label={labels.tp}
          value={picker.draftTpId}
          options={tpOptions}
          placeholder={placeholder('tp')}
          disabled={picker.busy || !selectedTd || tpOptions.length === 0}
          onChange={picker.chooseTp}
        />
      </SettingsGroup>

      {errorMessage ? (
        <div className="mt-3 flex items-center justify-between gap-3 px-1" role="alert">
          <p className="m-0 font-body text-[13px] font-semibold leading-[1.3] text-[#b91c1c] dark:text-[var(--color-error)]">{errorMessage}</p>
          {typeof onRetry === 'function' ? (
            <button
              type="button"
              className="shrink-0 cursor-pointer rounded-full border-0 bg-transparent px-2 py-1 font-body text-[14px] font-semibold text-text hover:text-text-60 focus-visible:outline-2 focus-visible:outline-brand focus-visible:outline-offset-2"
              onClick={onRetry}
              disabled={picker.busy}
            >
              Réessayer
            </button>
          ) : null}
        </div>
      ) : null}
    </>
  )
}

export default GroupFields
