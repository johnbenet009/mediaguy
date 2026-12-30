import { confirmAction } from './actionDialog';
import React, { useState } from 'react';
import { Download, Upload, FileText, X } from 'lucide-react';
import { Program, Category } from '../types';

interface ExportImportManagerProps {
  isOpen: boolean;
  onClose: () => void;
  programs: Program[];
  categories: Category[];
  onImportPrograms: (programs: Program[]) => void;
  onImportCategories: (categories: Category[]) => void;
}

const workspaceKeys = ['programs', 'categories', 'displaySizes', 'churchLogo','mediaguy.branding.v1', 'splashImage', 'remoteCameraMixer', 'mediaguy.captures', 'mediaguy.sermonDraft', 'mediaguy.newsTickerDraft', 'mediaguy.newsTickerPresets', 'stageTimerBibleTranslation', 'mediaguy.outputStyles', 'mediaguy.serviceCues','mediaguy.servicePlans','mediaguy.serviceLog','mediaguy.scenes.v1','mediaguy.bibleFavorites','mediaguy.songFavorites','mediaguy.mediaFavorites','mediaguy.timerOverlay','mediaguy.transcriptMarkers', 'mediaguy.transcriptHistory', 'stageTimerTranscript', 'stageTimerTranscriptUpdatedAt', 'bibleSongsLibrary', 'bibleScreenSettings', 'mediaguy.projectionThemes', 'mediaguy.performance', 'projectionTheme', 'textCase', 'use12HourFormat', 'appNavigationOrder','appNavigationOrderVersion', 'autoTimerCooldownSec', 'stageTimerAutoProjectBible', 'stageTimerBibleAutoDetect', 'customVocabulary', 'showTimestamps', 'highContrast', 'fontScale', 'geminiModel', 'openaiModel', 'openrouterModel','copilotModel','openrouterModelSelection','aiProviderPreference'];

const readWorkspacePreferences = () => Object.fromEntries(workspaceKeys.flatMap(key => {
  const value = localStorage.getItem(key);
  return value === null ? [] : [[key, value]];
}));

const downloadBlob = (blob: Blob, fileName: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

export function ExportImportManager({
  isOpen,
  onClose,
  programs,
  categories,
  onImportPrograms,
  onImportCategories,
}: ExportImportManagerProps) {
  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [backupMessage, setBackupMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const downloadTemplate = () => {
    const csvContent = ['Program Name,Duration (minutes),Category'].join('\n');
    downloadBlob(new Blob([csvContent], { type: 'text/csv;charset=utf-8;' }), 'program_template.csv');
  };

  const exportWorkspaceBackup = async () => {
    setIsExporting(true);
    setImportError(null);
    setBackupMessage(null);
    try {
      const payload = await window.electronAPI?.exportSettings?.();
      if (!payload || !payload.settings) throw new Error('Workspace backup is unavailable in this session.');
      const blob = new Blob([JSON.stringify({ ...payload, version: 2, preferences: readWorkspacePreferences() }, null, 2)], { type: 'application/json' });
      downloadBlob(blob, `mediaguy-workspace-backup-${new Date().toISOString().slice(0, 10)}.json`);
      setBackupMessage('Workspace backup exported. Keep it with your service media backups.');
    } catch (error) {
      setImportError(error instanceof Error ? error.message : 'Could not export workspace backup.');
    } finally {
      setIsExporting(false);
    }
  };

  const importWorkspaceBackup = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setIsImporting(true);
    setImportError(null);
    setBackupMessage(null);
    try {
      if (file.size > 50 * 1024 * 1024) throw new Error('Backup exceeds the 50 MB limit.');
      const parsed = JSON.parse(await file.text());
      if (!parsed || ![1, 2].includes(parsed.version) || !parsed.settings || typeof parsed.settings !== 'object') throw new Error('Invalid workspace backup.');
      if (!await confirmAction('Restore these settings? Export your current workspace first. Media files and imported Bible translations are not included.')) return;
      const original = readWorkspacePreferences();
      const updates = workspaceKeys.flatMap(key => typeof parsed.preferences?.[key] === 'string' ? [[key, parsed.preferences[key] as string]] : []);
      try {
        for (const [key, value] of updates) localStorage.setItem(key, value);
      } catch {
        for (const [key] of updates) {
          if (original[key] === undefined) localStorage.removeItem(key);
          else localStorage.setItem(key, original[key]);
        }
        throw new Error('Not enough local storage to restore preferences.');
      }
      const result = await window.electronAPI?.importSettings?.(parsed as Parameters<NonNullable<typeof window.electronAPI.importSettings>>[0]);
      if (!result?.ok) {
        for (const [key] of updates) {
          if (original[key] === undefined) localStorage.removeItem(key);
          else localStorage.setItem(key, original[key]);
        }
        throw new Error(result?.error || 'Workspace backup could not be imported.');
      }
      setBackupMessage('Workspace backup imported. Reloading app data...');
      setTimeout(() => window.location.reload(), 700);
    } catch (error) {
      setImportError(error instanceof Error ? error.message : 'Could not import workspace backup.');
    } finally {
      setIsImporting(false);
      event.target.value = '';
    }
  };

  const exportPortable = async () => {
    setIsExporting(true); setImportError(null); setBackupMessage(null);
    try {
      const payload = await window.electronAPI?.exportSettings?.();
      if (!payload?.settings) throw new Error('Workspace backup unavailable.');
      const result = await window.electronAPI?.portableWorkspaceExport?.({ ...payload, preferences: readWorkspacePreferences() });
      if (result?.cancelled) return;
      if (!result?.ok) throw new Error(result?.error || 'Portable export failed.');
      setBackupMessage(`Backup saved in ${result.path}. Keep the whole folder together.`);
    } catch (error) { setImportError(String(error)); }
    finally { setIsExporting(false); }
  };
  const importPortable = async () => {
    setIsImporting(true); setImportError(null); setBackupMessage(null);
    try {
      const result = await window.electronAPI?.portableWorkspaceRead?.();
      if (result?.cancelled) return;
      if (!result?.ok || !result.payload) throw new Error(result?.error || 'Portable restore failed.');
      const original = readWorkspacePreferences();
      const updates = workspaceKeys.filter(key => typeof result.payload?.preferences[key] === 'string');
      try {
        for (const key of updates) localStorage.setItem(key, result.payload.preferences[key]);
        const restored = await window.electronAPI?.importSettings?.(result.payload);
        if (!restored?.ok) throw new Error(restored?.error || 'Settings restore failed.');
      } catch (error) {
        for (const key of updates) {
          if (original[key] === undefined) localStorage.removeItem(key);
          else localStorage.setItem(key, original[key]);
        }
        throw error;
      }
      setBackupMessage('Portable backup restored. Reloading workspace.');
      window.setTimeout(() => window.location.reload(), 700);
    } catch (error) { setImportError(String(error)); }
    finally { setIsImporting(false); }
  };

  const exportPrograms = () => {
    setIsExporting(true);
    const exportData = programs.map(program => {
      const category = categories.find(cat => cat.id === program.categoryId);
      return [program.name, program.duration, category?.name || 'General'];
    });
    const csvContent = [
      ['Program Name', 'Duration (minutes)', 'Category'],
      ...exportData,
    ].map(row => row.map(field => `"${String(field).replace(/"/g, '""')}"`).join(',')).join('\n');
    downloadBlob(new Blob([csvContent], { type: 'text/csv;charset=utf-8;' }), `programs_export_${new Date().toISOString().slice(0, 10)}.csv`);
    setTimeout(() => setIsExporting(false), 1000);
  };

  const handleFileImport = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setIsImporting(true);
    setImportError(null);

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const csvText = e.target?.result as string;
        const lines = csvText.split('\n').filter(line => line.trim());
        if (lines.length < 2) throw new Error('File must contain at least a header row and one data row');

        const importedPrograms: Program[] = [];
        const importedCategories: Category[] = [];
        const categoryMap = new Map<string, string>();
        categories.forEach(cat => categoryMap.set(cat.name.toLowerCase(), cat.id));

        lines.slice(1).forEach((line, index) => {
          const fields = line.match(/("([^"]*)"|([^,]+))/g)?.map(field => field.replace(/^"|"$/g, '').trim()) || [];
          if (fields.length < 2) throw new Error(`Invalid data on line ${index + 2}: insufficient columns`);
          const [name, durationStr, categoryName] = fields;
          const duration = parseInt(durationStr);
          if (!name || isNaN(duration) || duration <= 0) throw new Error(`Invalid data on line ${index + 2}: invalid name or duration`);

          let categoryId = '';
          if (categoryName?.trim()) {
            const normalized = categoryName.trim();
            const key = normalized.toLowerCase();
            if (categoryMap.has(key)) {
              categoryId = categoryMap.get(key)!;
            } else {
              categoryId = `imported_${Date.now()}_${index}`;
              importedCategories.push({ id: categoryId, name: normalized });
              categoryMap.set(key, categoryId);
            }
          } else {
            categoryId = categoryMap.get('general') || 'general';
            if (!categoryMap.has('general')) {
              importedCategories.push({ id: 'general', name: 'General' });
              categoryMap.set('general', 'general');
            }
          }
          importedPrograms.push({ id: `imported_${Date.now()}_${index}`, name: name.trim(), duration, categoryId });
        });

        if (importedCategories.length > 0) onImportCategories(importedCategories);
        onImportPrograms(importedPrograms);
        setTimeout(() => {
          setIsImporting(false);
          onClose();
        }, 1000);
      } catch (error) {
        setImportError(error instanceof Error ? error.message : 'Unknown error occurred');
        setIsImporting(false);
      }
    };

    reader.readAsText(file);
  };

  return (
    <div
      className="fixed inset-0 flex items-center justify-center z-50 p-4 bg-black bg-opacity-50"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="bg-gray-800 rounded-lg w-full max-w-md max-h-[90vh] overflow-y-auto custom-scrollbar">
        <div className="p-6">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-2xl font-bold text-white">Export / Import</h2>
            <button onClick={onClose} className="text-gray-400 hover:text-white" aria-label="Close"><X size={24} /></button>
          </div>

          <div className="space-y-4">
            <div className="bg-gray-700 p-4 rounded-lg border border-cyan-700/40">
              <h3 className="text-lg font-semibold text-white mb-2">Workspace Backup</h3>
              <p className="text-gray-300 text-sm mb-3">Export or restore settings, prompts, and provider configuration. Keep a backup before each service.</p>
              <div className="flex gap-2">
                <button onClick={exportWorkspaceBackup} disabled={isExporting} className={`flex-1 px-4 py-2 rounded flex items-center justify-center ${isExporting ? 'bg-gray-600 cursor-not-allowed' : 'bg-cyan-700 hover:bg-cyan-600'} text-white`}>
                  <Download className="mr-2" size={16} />Backup workspace
                </button>
                <label className={`flex-1 px-4 py-2 rounded flex items-center justify-center cursor-pointer ${isImporting ? 'bg-gray-600 cursor-not-allowed' : 'bg-slate-600 hover:bg-slate-500'} text-white`}>
                  <Upload className="mr-2" size={16} />Restore backup
                  <input type="file" accept=".json,application/json" onChange={importWorkspaceBackup} disabled={isImporting} className="hidden" />
                </label>
              </div>
            </div>

            <div className="bg-gray-700 p-4 rounded-lg">
              <h3 className="text-lg font-semibold text-white mb-2">Portable service folder</h3>
              <p className="text-sm text-slate-300 mb-3">Includes managed images/videos, imported Bible translations, themes and settings. Secrets are excluded; network streams remain links.</p>
              <div className="grid grid-cols-2 gap-2"><button disabled={isExporting || isImporting} onClick={() => void exportPortable()} className="rounded bg-blue-700 p-2 text-white disabled:opacity-50">Export folder</button><button disabled={isExporting || isImporting} onClick={() => void importPortable()} className="rounded bg-slate-600 p-2 text-white disabled:opacity-50">Restore folder</button></div>
            </div>
            <div className="bg-gray-700 p-4 rounded-lg">
              <h3 className="text-lg font-semibold text-white mb-2">Download Template</h3>
              <p className="text-gray-300 text-sm mb-3">Download the CSV template to fill in your program data before importing.</p>
              <button onClick={downloadTemplate} className="w-full bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-500 flex items-center justify-center">
                <Download className="mr-2" size={16} />Download CSV Template
              </button>
            </div>

            <div className="bg-gray-700 p-4 rounded-lg">
              <h3 className="text-lg font-semibold text-white mb-2">Export Programs</h3>
              <p className="text-gray-300 text-sm mb-3">Export your current program list to a CSV file.</p>
              <button onClick={exportPrograms} disabled={isExporting || programs.length === 0} className={`w-full px-4 py-2 rounded flex items-center justify-center ${isExporting || programs.length === 0 ? 'bg-gray-600 cursor-not-allowed' : 'bg-green-600 hover:bg-green-500'} text-white`}>
                <FileText className="mr-2" size={16} />Export Programs ({programs.length})
              </button>
            </div>

            <div className="bg-gray-700 p-4 rounded-lg">
              <h3 className="text-lg font-semibold text-white mb-2">Import Programs</h3>
              <p className="text-gray-300 text-sm mb-3">Import programs from a CSV file. Categories will be created automatically if they don't exist.</p>
              <input type="file" accept=".csv,.txt" onChange={handleFileImport} disabled={isImporting} className="hidden" id="import-file" />
              <label htmlFor="import-file" className={`w-full px-4 py-2 rounded flex items-center justify-center cursor-pointer ${isImporting ? 'bg-gray-600 cursor-not-allowed' : 'bg-purple-600 hover:bg-purple-500'} text-white`}>
                <Upload className="mr-2" size={16} />Import from CSV
              </label>
            </div>

            {backupMessage && <div className="bg-emerald-700/80 text-white p-3 rounded"><p className="text-sm">{backupMessage}</p></div>}
            {importError && <div className="bg-red-600 text-white p-3 rounded"><p className="text-sm">{importError}</p></div>}
          </div>
        </div>
      </div>
    </div>
  );
}
