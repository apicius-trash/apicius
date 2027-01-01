import { useState } from 'react'
import { normalizeRecipeFilter } from '@/lib/recipeFilter'

const OWNER_FILTER_STORAGE_KEY = 'recipeCatalogueOwnerFilter'

function loadOwnerFilter() {
  try {
    return normalizeRecipeFilter(localStorage.getItem(OWNER_FILTER_STORAGE_KEY))
  } catch {
    return 'all'
  }
}

// The recipe list's own filters: whose recipes (remembered per device), equipment chips (AND) and course chips (any of
// them). Held by the Recipes page, so "Clear search" can reset them together with the search box.
export function useCatalogueFilters() {
  const [ownerFilter, setOwnerFilterRaw] = useState(loadOwnerFilter)
  const [equipmentFilter, setEquipmentFilter] = useState([])
  const [courseFilter, setCourseFilter] = useState([])

  function setOwnerFilter(filter) {
    setOwnerFilterRaw(filter)
    try {
      localStorage.setItem(OWNER_FILTER_STORAGE_KEY, filter)
    } catch {
      // Remembered per device when storage allows; still works for this session.
    }
  }

  function reset() {
    setOwnerFilter('all')
    setEquipmentFilter([])
    setCourseFilter([])
  }

  return { ownerFilter, setOwnerFilter, equipmentFilter, setEquipmentFilter, courseFilter, setCourseFilter, reset }
}
