import Dropdown from './Dropdown'
import { MUTED_FILL_CLASSES, ROW_CLASSES } from '../settingsStyles'

// A row of the group's choice: its label, and a dropdown of the planning's
// groups ({ resourceId, label }). Mon compte's « Mon groupe » and the first
// screen after the sign-in (GroupSetupPage).
export default function PlanningSelect({ label, value, options, placeholder, disabled, onChange }) {
  return (
    <div className={ROW_CLASSES}>
      <span className="font-body text-[16px] font-medium leading-[1.2] tracking-[-0.3125px] text-[var(--color-text)]">{label}</span>
      <Dropdown
        label={label}
        options={options.map((option) => ({ value: option.resourceId, label: option.label }))}
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        onChange={onChange}
        align="end"
        className="w-[min(220px,58%)]"
        triggerClassName={`flex h-9 w-full items-center justify-between gap-2 rounded-full border-0 ${MUTED_FILL_CLASSES} pl-[13px] pr-[11px] font-body text-[15px] font-medium text-[var(--color-text)] outline-none cursor-pointer focus-visible:ring-2 focus-visible:ring-brand/45 disabled:cursor-wait disabled:opacity-60`}
        chevronClassName="h-4 w-4 text-[var(--color-text)]"
      />
    </div>
  )
}
