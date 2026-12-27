// Shared Theme Color Scheme, Sidebar Style & Screen Surface manager (persisted in localStorage)

export const THEME_PRESETS = [
  { id: 'royal',   name: 'Royal Blue',       color: '#003c90' },
  { id: 'emerald', name: 'Pharmacy Emerald', color: '#047857' },
  { id: 'teal',    name: 'Clinical Teal',    color: '#0f766e' },
  { id: 'indigo',  name: 'Deep Indigo',      color: '#4338ca' },
  { id: 'crimson', name: 'Medical Crimson',  color: '#9f1239' },
  { id: 'slate',   name: 'Midnight Slate',   color: '#1e293b' },
]

const STORAGE_KEY = 'medisoft_theme_color'
const SIDEBAR_KEY = 'medisoft_sidebar_style'
const SURFACE_KEY = 'medisoft_surface_style'

export function getSavedThemeColor() {
  try { return localStorage.getItem(STORAGE_KEY) || '#003c90' } catch { return '#003c90' }
}

export function getSavedSidebarStyle() {
  try { return localStorage.getItem(SIDEBAR_KEY) || 'themed' } catch { return 'themed' }
}

export function getSavedSurfaceStyle() {
  try { return localStorage.getItem(SURFACE_KEY) || 'dark' } catch { return 'dark' }
}

export function applyThemeColor(color) {
  const validColor = /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#003c90'
  try { localStorage.setItem(STORAGE_KEY, validColor) } catch {}
  if (typeof document !== 'undefined') {
    document.documentElement.style.setProperty('--theme-primary', validColor)
    window.dispatchEvent(new CustomEvent('medisoft-theme-change', { detail: validColor }))
  }
  return validColor
}

export function applySidebarStyle(style) {
  const valid = style === 'light' ? 'light' : 'themed'
  try { localStorage.setItem(SIDEBAR_KEY, valid) } catch {}
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-sidebar', valid)
    window.dispatchEvent(new CustomEvent('medisoft-sidebar-change', { detail: valid }))
  }
  return valid
}

export function applySurfaceStyle(style) {
  const valid = ['light', 'tinted', 'dark'].includes(style) ? style : 'dark'
  try { localStorage.setItem(SURFACE_KEY, valid) } catch {}
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-surface', valid)
    window.dispatchEvent(new CustomEvent('medisoft-surface-change', { detail: valid }))
  }
  return valid
}

// Initialize immediately on module load
applyThemeColor(getSavedThemeColor())
applySidebarStyle(getSavedSidebarStyle())
applySurfaceStyle(getSavedSurfaceStyle())
