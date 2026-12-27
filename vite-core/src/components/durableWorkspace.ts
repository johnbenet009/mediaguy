const key = 'workspace.preferences.v1';
const keys = ['programs','categories','displaySizes','churchLogo','mediaguy.branding.v1','splashImage','bibleScreenSettings','mediaguy.outputStyles','mediaguy.projectionThemes','mediaguy.performance','mediaguy.serviceCues','mediaguy.servicePlans','mediaguy.serviceLog','mediaguy.scenes.v1','mediaguy.captures','mediaguy.timerOverlay','mediaguy.bibleFavorites','mediaguy.transcriptMarkers','mediaguy.mediaFavorites','mediaguy.songFavorites','projectionTheme','textCase','use12HourFormat','appNavigationOrder','appNavigationOrderVersion','autoTimerCooldownSec','stageTimerBibleTranslation','customVocabulary','showTimestamps','highContrast','fontScale','geminiModel','openaiModel','openrouterModel','copilotModel','openrouterModelSelection','aiProviderPreference'];
export async function initializeDurableWorkspace() {
  if (!window.electronAPI?.dbGet || !window.electronAPI.dbSet) return;
  try {
    const stored = await window.electronAPI.dbGet(key);
    if (stored) {
      const snapshot = JSON.parse(stored);
      for (const name of keys) if (localStorage.getItem(name) === null && typeof snapshot[name] === 'string') {
        try { localStorage.setItem(name,snapshot[name]); } catch { break; }
      }
    }
  } catch (error) { console.error('Workspace recovery unavailable',error); }
  let last: Record<string,string|null> = {};
  let saving = false;
  const checkpoint = async () => {
    if (saving) return;
    try {
      const data = Object.fromEntries(keys.map(name => [name,localStorage.getItem(name)]));
      if (keys.every(name => data[name] === last[name])) return;
      saving = true;
      const result = await window.electronAPI?.dbSet?.(key,JSON.stringify(data));
      if (result?.ok) last = data;
    } catch (error) { console.error('Workspace checkpoint failed',error); }
    finally { saving = false; }
  };
  window.setInterval(() => void checkpoint(), 10000);
  window.addEventListener('pagehide',() => void checkpoint());
}
