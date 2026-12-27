import { confirmAction } from '../components/actionDialog';
import { useEffect, useMemo, useState } from 'react';
import { Home, Music, Plus, Save, Search, Trash2, Eye, EyeOff } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useRemoteState, type RemoteState } from './useRemoteState';
import { ConnectionBadge, PinGate } from './RemoteShell';

const FONT_OPTIONS = ['Arial', 'Arial Black', 'Calibri', 'Cambria', 'Georgia', 'Impact', 'Tahoma', 'Times New Roman', 'Verdana'];
const EMPTY_SONGS: NonNullable<RemoteState['songs']> = [];

export default function RemoteSongControl() {
	const conn = useRemoteState();
	const { state, connected, auth, sendCommand } = conn;
	const songs = state.songs ?? EMPTY_SONGS;
	const [search, setSearch] = useState('');
	const [selectedId, setSelectedId] = useState<string | null>(null);
	const [title, setTitle] = useState('');
	const [lyrics, setLyrics] = useState('');
	const [fontFamily, setFontFamily] = useState('Arial');
	const [fontSize, setFontSize] = useState(44);
	const [color, setColor] = useState('#ffffff');
	const [bold, setBold] = useState(true);
	const [italic, setItalic] = useState(false);
	const [message, setMessage] = useState('');
	const [pendingRequestId, setPendingRequestId] = useState('');

	useEffect(() => {
		if (connected && auth.ok) sendCommand('songs', 'list');
	}, [connected, auth.ok, sendCommand]);

	useEffect(() => {
		const result = state.songCommandResult;
		if (!result || result.requestId !== pendingRequestId) return;
		setMessage(result.message);
		setPendingRequestId('');
	}, [state.songCommandResult, pendingRequestId]);

	const visibleSongs = useMemo(() => songs
		.filter(song => `${song.title} ${song.lyrics}`.toLowerCase().includes(search.trim().toLowerCase()))
		.sort((left, right) => right.updatedAt - left.updatedAt), [songs, search]);

	const stanzas = useMemo(() => lyrics.split(/\r?\n\s*\r?\n/).map(stanza => stanza.trim()).filter(Boolean), [lyrics]);

	const ensureConnected = () => {
		if (conn.connected && conn.auth.ok) return true;
		setMessage('Connect to the main computer before making changes.');
		return false;
	};

	const startNewSong = () => {
		setSelectedId(null);
		setTitle('');
		setLyrics('');
		setFontFamily('Arial');
		setFontSize(44);
		setColor('#ffffff');
		setBold(true);
		setItalic(false);
		setMessage('');
	};

	const openSong = (id: string) => {
		const song = songs.find(item => item.id === id);
		if (!song) return;
		const slide = song.slides?.[0];
		setSelectedId(song.id);
		setTitle(song.title);
		setLyrics(song.lyrics);
		setFontFamily(slide?.fontFamily || 'Arial');
		setFontSize(slide?.fontSize || 44);
		const slideColor = slide?.color;
		setColor(slideColor && /^#[0-9a-f]{6}$/i.test(slideColor) ? slideColor : '#ffffff');
		setBold(slide?.bold ?? true);
		setItalic(slide?.italic ?? false);
		setMessage('');
	};

	const saveSong = (projectSlideIndex?: number) => {
		const trimmedTitle = title.trim();
		if (!trimmedTitle) {
			setMessage('Enter a song title before saving.');
			return;
		}
		if (!stanzas.length) {
			setMessage('Enter lyrics before saving.');
			return;
		}
		if (trimmedTitle.length > 160 || lyrics.length > 80000 || stanzas.length > 100) {
			setMessage('Song is too large. Keep the title under 160 characters and lyrics under 80,000 characters / 100 stanzas.');
			return;
		}
		if (!ensureConnected()) return;
		const songId = selectedId || (globalThis.crypto?.randomUUID?.() ?? `song-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
		const requestId = globalThis.crypto?.randomUUID?.() ?? `request-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
		conn.sendCommand('songs', 'save', {
			requestId,
			songId,
			title: trimmedTitle,
			lyrics,
			fontFamily,
			fontSize,
			color,
			bold,
			italic,
			...(projectSlideIndex === undefined ? {} : { projectSlideIndex }),
		});
		setSelectedId(songId);
		setPendingRequestId(requestId);
		setMessage('Saving to the main computer…');
	};

	const deleteSong = async () => {
		if (!selectedId) return;
		if (!ensureConnected()) return;
		if (!await confirmAction(`Delete "${title}" from the song library?`)) return;
		const requestId = globalThis.crypto?.randomUUID?.() ?? `request-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
		conn.sendCommand('songs', 'delete', { songId: selectedId, requestId });
		setPendingRequestId(requestId);
		startNewSong();
		setMessage('Deleting from the main computer…');
	};

	const clearProjection = () => {
		if (!ensureConnected()) return;
		const requestId = globalThis.crypto?.randomUUID?.() ?? `request-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
		conn.sendCommand('songs', 'hide', { requestId });
		setPendingRequestId(requestId);
		setMessage('Clearing projection…');
	};

	return (
		<PinGate conn={conn}>
			<div className="flex h-dvh min-h-0 flex-col overflow-hidden bg-slate-950 text-white">
				<header className="z-20 flex shrink-0 items-center gap-2 border-b border-slate-800 bg-slate-950 px-2 py-2 sm:gap-3 sm:px-5">
					<Link to="/remote" className="rounded p-2 text-slate-300 hover:bg-slate-800" title="Remote home"><Home className="h-4 w-4" /></Link>
					<Music className="h-5 w-5 text-emerald-300" />
					<h1 className="flex-1 text-sm font-bold sm:text-base">Song Management</h1>
					<ConnectionBadge connected={conn.connected} />
				</header>
				<main className="mx-auto grid min-h-0 w-full max-w-6xl flex-1 gap-4 overflow-y-auto p-3 sm:p-5 lg:grid-cols-[minmax(16rem,0.8fr)_minmax(0,1.2fr)]">
					<section className="min-w-0">
						<div className="mb-3 flex items-center justify-between gap-2">
							<div><h2 className="text-sm font-bold">Song library</h2><p className="text-xs text-slate-500">{songs.length} saved</p></div>
							<button type="button" onClick={startNewSong} className="inline-flex min-h-11 items-center gap-1 rounded bg-emerald-700 px-3 text-sm font-semibold hover:bg-emerald-600"><Plus className="h-4 w-4" />New</button>
						</div>
						<label className="relative mb-3 block">
							<Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
							<input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search songs" className="min-h-11 w-full rounded border border-slate-700 bg-slate-900 pl-9 pr-3 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none" />
						</label>
						<div className="max-h-64 divide-y divide-slate-800 overflow-y-auto rounded border border-slate-800 bg-slate-900 lg:max-h-[calc(100dvh-14rem)]">
							{visibleSongs.map(song => <button key={song.id} type="button" onClick={() => openSong(song.id)} aria-pressed={selectedId === song.id} className={`block min-h-14 w-full px-3 py-2 text-left hover:bg-slate-800 ${selectedId === song.id ? 'bg-emerald-950/60 ring-1 ring-inset ring-emerald-600' : ''}`}>
								<span className="block truncate text-sm font-semibold">{song.title}</span>
								<span className="mt-0.5 block truncate text-xs text-slate-400">{song.lyrics.split(/\r?\n/).find(line => line.trim()) || 'No lyrics'}</span>
							</button>)}
							{visibleSongs.length === 0 && <p className="px-3 py-5 text-center text-xs text-slate-500">{songs.length ? 'No songs match your search.' : 'No songs saved yet.'}</p>}
						</div>
					</section>

					<section className="min-w-0 space-y-3">
						<div className="flex items-center justify-between gap-2">
							<h2 className="text-sm font-bold">{selectedId ? 'Edit song' : 'Create song'}</h2>
							{state.songProjection?.isShowing && <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-300"><Eye className="h-3.5 w-3.5" />On screen: {state.songProjection.title}</span>}
						</div>
						<label className="block text-xs font-semibold text-slate-400">Title
							<input maxLength={160} value={title} onChange={event => setTitle(event.target.value)} placeholder="Song title" className="mt-1 min-h-11 w-full rounded border border-slate-700 bg-slate-900 px-3 text-base text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none" />
						</label>
						<label className="block text-xs font-semibold text-slate-400">Lyrics <span className="font-normal text-slate-500">· leave a blank line between stanzas</span>
							<textarea value={lyrics} onChange={event => setLyrics(event.target.value)} placeholder={'Type or paste song lyrics…\n\nLeave a blank line between each stanza.'} rows={8} className="mt-1 min-h-40 w-full resize-y rounded border border-slate-700 bg-slate-900 p-3 text-base leading-relaxed text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none" />
						</label>
						<fieldset className="rounded border border-slate-800 bg-slate-900/70 p-3">
							<legend className="px-1 text-xs font-semibold text-slate-400">Projection style</legend>
							<div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
								<label className="text-xs text-slate-400">Font
									<select value={fontFamily} onChange={event => setFontFamily(event.target.value)} className="mt-1 min-h-10 w-full rounded border border-slate-700 bg-slate-950 px-2 text-sm text-white">{FONT_OPTIONS.map(font => <option key={font}>{font}</option>)}</select>
								</label>
								<label className="text-xs text-slate-400">Size
									<input type="number" min={18} max={128} value={fontSize} onChange={event => setFontSize(Math.min(128, Math.max(18, Number(event.target.value) || 44)))} className="mt-1 min-h-10 w-full rounded border border-slate-700 bg-slate-950 px-2 text-sm text-white" />
								</label>
								<label className="text-xs text-slate-400">Text color
									<input type="color" value={color} onChange={event => setColor(event.target.value)} className="mt-1 h-10 w-full rounded border border-slate-700 bg-slate-950 p-1" />
								</label>
								<div className="flex items-end gap-2">
									<button type="button" aria-pressed={bold} onClick={() => setBold(value => !value)} className={`min-h-10 flex-1 rounded border text-sm font-bold ${bold ? 'border-emerald-500 bg-emerald-900/50' : 'border-slate-700 bg-slate-950'}`}>B</button>
									<button type="button" aria-pressed={italic} onClick={() => setItalic(value => !value)} className={`min-h-10 flex-1 rounded border text-sm italic ${italic ? 'border-emerald-500 bg-emerald-900/50' : 'border-slate-700 bg-slate-950'}`}>I</button>
								</div>
							</div>
						</fieldset>
						<div className="flex flex-wrap gap-2">
							<button type="button" onClick={() => saveSong()} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded bg-blue-700 px-4 text-sm font-bold hover:bg-blue-600"><Save className="h-4 w-4" />Save</button>
							{selectedId && <button type="button" onClick={deleteSong} className="inline-flex min-h-11 items-center justify-center gap-2 rounded border border-red-800 bg-red-950/50 px-3 text-sm font-semibold text-red-200 hover:bg-red-900/60"><Trash2 className="h-4 w-4" />Delete</button>}
							<button type="button" onClick={clearProjection} className="inline-flex min-h-11 items-center justify-center gap-2 rounded border border-slate-700 bg-slate-800 px-3 text-sm font-semibold hover:bg-slate-700"><EyeOff className="h-4 w-4" />Clear</button>
						</div>
						{message && <p role="status" className="text-xs font-medium text-emerald-300">{message}</p>}
						{stanzas.length > 0 && <div className="space-y-2">
							<h3 className="text-xs font-bold uppercase tracking-wide text-slate-400">Stanzas · tap to save and project</h3>
							{stanzas.map((stanza, index) => <button key={`${index}-${stanza.slice(0, 20)}`} type="button" onClick={() => saveSong(index)} className="block min-h-14 w-full rounded border border-slate-700 bg-slate-900 px-3 py-2 text-left hover:border-emerald-600 hover:bg-slate-800">
								<span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-emerald-300">Stanza {index + 1}</span>
								<span className="block whitespace-pre-line text-xs leading-relaxed text-slate-200">{stanza}</span>
							</button>)}
							{stanzas.length > 0 && <button type="button" onClick={() => saveSong(stanzas.length)} className="block min-h-12 w-full rounded border border-slate-700 bg-slate-900 px-3 py-2 text-left hover:border-emerald-600 hover:bg-slate-800">
								<span className="block text-[10px] font-bold uppercase tracking-wide text-emerald-300">End of song · blank output</span>
								<span className="block text-xs text-slate-400">Save and project the final blank slide</span>
							</button>}
						</div>}
						<p className="text-[11px] leading-relaxed text-slate-500">Songs are saved to the main computer’s library. Open the Songs tab there to continue editing with the full desktop editor.</p>
					</section>
				</main>
			</div>
		</PinGate>
	);
}
