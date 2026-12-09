import { useGroupPicker } from '../useGroupPicker'
import { r } from '../register.js'
import GroupFields from './GroupFields'
import LentButton from './LentButton'

// The first screen after the sign-in when no group is kept on this device
// and the planning didn't name one: the year, the TD and the TP, chosen as
// in Mon compte (GroupFields). A year loads its TDs and a TD its TPs
// (App.jsx); one without groups under it is kept at once. The TP is kept
// with « Continuer »; « Passer » keeps the year and the TD chosen, without
// a TP. `detectedTp`: the TP read from ScoDoc, chosen in advance. In the
// iOS app's first launch the same choice is a step of its sheet
// (IosOnboardingSteps' GroupStep).
function GroupSetupPage({ contextLabel = '', detectedTp = null, onConfirm, onSkip, ...fields }) {
  const picker = useGroupPicker({ ...fields, detectedTp })

  return (
    <section className="flex flex-1 items-center justify-center bg-bg px-6 py-10 max-sm:px-4 max-sm:py-8" aria-labelledby="group-setup-title">
      <div className="flex w-full max-w-[460px] flex-col gap-6">
        <div className="flex flex-col gap-2 px-1">
          <h1 id="group-setup-title" className="m-0 text-[2rem] font-bold leading-[1] text-text max-sm:text-[1.75rem]">
            {r('Choisis ton groupe', 'Choisissez votre groupe')}
          </h1>
          <p className="m-0 font-body text-[15px] font-medium leading-[1.35] text-text-60">
            {contextLabel || r('Sert à trouver tes cours', 'Sert à trouver vos cours')}
          </p>
        </div>

        <div>
          <GroupFields picker={picker} {...fields} />
        </div>

        <div className="flex flex-col items-center gap-2">
          <LentButton
            className="min-h-[52px]! w-full text-[16px]!"
            disabled={!picker.draftTp || picker.busy}
            onClick={() => onConfirm(picker.draftTp)}
          >
            Continuer
          </LentButton>
          {fields.selectedYear ? (
            <button
              type="button"
              className="cursor-pointer rounded-full border-0 bg-transparent px-4 py-2 font-body text-[14px] font-medium text-text-60 transition-colors duration-150 hover:text-text disabled:cursor-wait disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-brand focus-visible:outline-offset-2"
              onClick={onSkip}
              disabled={picker.busy}
            >
              Passer
            </button>
          ) : null}
        </div>
      </div>
    </section>
  )
}

export default GroupSetupPage
