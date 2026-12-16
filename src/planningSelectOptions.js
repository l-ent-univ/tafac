// The options of one of the group's dropdowns, the chosen one first when the
// list doesn't hold it (a group kept from before, its list not loaded yet).
export function buildSelectOptions(options, selectedOption) {
  const normalizedOptions = Array.isArray(options) ? [...options] : []

  if (
    selectedOption?.resourceId
    && !normalizedOptions.some((option) => option.resourceId === selectedOption.resourceId)
  ) {
    normalizedOptions.unshift(selectedOption)
  }

  return normalizedOptions
}
