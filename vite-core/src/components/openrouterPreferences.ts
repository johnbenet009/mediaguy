export const AUTO_FREE_MODEL = 'openrouter/free';
export const OPENROUTER_SELECTION_KEY = 'openrouterModelSelection';
export type OpenRouterSelection = { id: string; billing: 'free' | 'paid' };
export function readOpenRouterSelection(): OpenRouterSelection {
  try {
    const saved = JSON.parse(localStorage.getItem(OPENROUTER_SELECTION_KEY) || 'null');
    if (saved && typeof saved.id === 'string' && saved.id.includes('/') && (saved.billing === 'free' || saved.billing === 'paid')) {
      return saved.id === AUTO_FREE_MODEL ? { id: AUTO_FREE_MODEL, billing: 'free' } : { id: saved.id, billing: saved.billing };
    }
  } catch { return { id: AUTO_FREE_MODEL, billing: 'free' }; }
  return { id: AUTO_FREE_MODEL, billing: 'free' };
}
