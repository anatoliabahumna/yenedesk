export const DENSITIES = new Set(['compact', 'cozy', 'comfortable'])

export function applyDensity(density) {
  if (typeof document === 'undefined') return

  document.body.dataset.density = DENSITIES.has(density) ? density : 'cozy'
}
