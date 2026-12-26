import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, BookOpen, Camera, Check, ChevronRight, Download, ExternalLink, Headphones, HelpCircle, Home, Loader2, Mic, Monitor, Music, Search, Settings2, Timer, X } from 'lucide-react';

interface HowToGuideProps {
  isOpen?: boolean;
  onClose?: () => void;
  variant?: 'modal' | 'page';
  initialSection?: string;
  updateStatus?: AppUpdateStatus;
  appVersion?: string;
  onCheckForUpdates?: () => void;
  onDownloadUpdate?: () => void;
  onInstallUpdate?: () => void;
  onOpenUpdateRelease?: () => void;
}

type GuideTopic = {
  title: string;
  summary: string;
  steps: string[];
  note?: string;
};

type GuideSection = {
  id: string;
  title: string;
  shortTitle: string;
  icon: React.ReactNode;
  screenshot: string;
  screenshotAlt: string;
  additionalScreenshots?: Array<{ src: string; alt: string; caption: string }>;
  mobileScreenshot?: boolean;
  topics: GuideTopic[];
};

export function HelpShortcut({ section, label = 'Help for this screen' }: { section: string; label?: string }) {
  const openHelp = () => window.dispatchEvent(new CustomEvent('mediaguy:open-help', { detail: { section } }));
  return (
    <button
      type="button"
      onClick={openHelp}
      aria-label={label}
      title={label}
      className="grid h-7 w-7 shrink-0 place-items-center rounded border border-slate-700 text-slate-400 transition hover:border-cyan-700 hover:bg-slate-800 hover:text-cyan-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-400"
    >
      <HelpCircle size={13} />
    </button>
  );
}

const guideSections: GuideSection[] = [
  {
    id: 'start',
    title: 'Start here',
    shortTitle: 'Start here',
    icon: <Home size={17} />,
    screenshot: './guide/timer-dashboard.png',
    screenshotAlt: 'MediaGuy timer workspace showing setup, live timer, program order, and history',
    topics: [
      {
        title: 'Run a service timer',
        summary: 'Prepare a duration, then start the live countdown.',
        steps: ['Open Timer in the top bar.', 'Under Timer Setup, use the minute buttons (+1, -1, +5, -5, +10, -10, +30, -30) and second buttons (+5s, -5s, +10s, -10s).', 'Select Start under the setup clock. The live timer starts with that duration.', 'Use the Live controls to pause, resume, restart, stop, or draw attention.'],
      },
      {
        title: 'Find the main areas',
        summary: 'The top navigation switches between the workspaces.',
        steps: ['Timer manages the service clock and programme order.', 'Bible/Songs browses scripture and edits songs. Auto Detect opens from its top bar without leaving the workspace.', 'Display & Background assigns output screens, sets shared projection styles, and manages live background sources. Use the ? button for help with the current screen.', 'Drag a tab to reorder the navigation; the order is remembered.'],
      },
    ],
  },
  {
    id: 'timer',
    title: 'Timer & programme order',
    shortTitle: 'Timer',
    icon: <Timer size={17} />,
    screenshot: './guide/timer-dashboard.png',
    screenshotAlt: 'Timer setup and live controls in MediaGuy',
    topics: [
      {
        title: 'Setup and live controls',
        summary: 'Setup changes the next duration; Live controls the running clock.',
        steps: ['Timer Setup contains minute and second adjustment buttons plus Start and Reset.', 'Extra Time Setup prepares overtime separately. Start Extra Time is available after the main timer completes.', 'Live: Start begins or resumes; Pause holds; Restart returns to the current duration; Stop ends the timer.', 'Attention! flashes the live timer to alert the room.', 'Reset timer is a one-click action that resets the clock and keeps the global background. Shared backgrounds and screen assignments are managed in Display & Background.'],
      },
      {
        title: 'Build the order of service',
        summary: 'Save programme items, organize them, and start each item from the list.',
        steps: ['Select Add Program and enter a name, category, and duration.', 'Use Categories to create or rename groups. Confirm carefully before deleting: deletion also removes that category’s programmes.', 'Use Export/Import to back up or load programme data.', 'Select a programme’s Start control to run its duration. Notify displays the Up Next message.', 'Timer History lists completed programme runs; Run Again repeats an item and Clear All empties the history.'],
      },
      {
        title: 'Autopilot and live messages',
        summary: 'Autopilot advances through a selected category; alerts appear on the live display.',
        steps: ['Choose a category and programme order, then start Autopilot from its controls.', 'Use the cooldown controls and Next Program action to manage the handoff.', 'Type into Alert message, then choose Show Alert or Flash Alert. Clear Alert removes it.', 'The Aa control changes alert text case. Clock toggles the current-time overlay.'],
        note: 'Screen assignments, backgrounds, and projection appearance are shared across Timer and Bible/Songs. Change them in Display & Background.',
      },
    ],
  },
  {
    id: 'auto-detect',
    title: 'Auto Detect',
    shortTitle: 'Auto Detect',
    icon: <Mic size={17} />,
    screenshot: './guide/transcribe.png',
    screenshotAlt: 'Live Auto Detect panel with microphone controls, transcript, and Auto Project toolbar button',
    additionalScreenshots: [
      { src: './guide/auto-project.png', alt: 'Auto Project enabled with a two-second Scripture cue and Jump to Bible and Cancel actions', caption: 'Auto Project is optional and can be cancelled before it sends a verse live' },
      { src: './guide/ai-settings.png', alt: 'AI provider settings dialog centered above the Auto Detect panel', caption: 'Optional AI provider setup' },
    ],
    topics: [
      {
        title: 'Start a reliable capture',
        summary: 'Finalized speech is saved as it arrives, so reconnects do not erase earlier chunks.',
        steps: ['Open Bible/Songs and select Auto Detect in the top workspace bar. The panel slides out without replacing the Bible or Songs view.', 'Confirm Internet is online. Chrome speech recognition requires an internet connection.', 'Choose the microphone source and use Test mic to confirm the input level moves, then select Start Detection / Transcription. The live meter stays visible in the panel.', 'Use Stop Detection / Transcription when finished. Temporary interruptions retry automatically. If the meter shows active input but no words arrive, Auto Detect refreshes speech recognition and shows a reconnect action.'],
        note: 'Peak sensitivity changes only the visual meter. Adjust actual microphone gain in Windows Sound settings. If input cuts out, check Windows microphone privacy and turn off microphone audio enhancements; clear speech and a clean mixer feed improve recognition.',
      },
      {
        title: 'Edit, find, and keep the transcript',
        summary: 'The transcript stays editable and is saved on this device until you clear it.',
        steps: ['Click in the transcript to correct or add text; edits are saved automatically.', 'Search transcript finds each matching phrase. Use the arrows or Enter / Shift+Enter to move between matches.', 'Use the labeled Copy and Download buttons to keep a copy. Clear transcript removes the saved text, speaker segments, search state, detected reference, and pending Scripture cue; it does not close Auto Detect.', 'Auto Detect scans live, typed, and pasted text. While it is live, use the Auto Project button beside Auto Detect history. It is off by default; when on, it sends a detected reference to the display after two seconds without changing your current workspace. While a Bible verse is live, say “next verse,” “previous verse,” “next chapter,” or “previous chapter” to navigate; commands are recognized from new speech, not transcript edits. Song and practice previews are not voice-controlled.', 'Click Cancel on a Scripture cue to stop it. Jump to Bible opens the Bible workspace and sends the reference immediately when Auto Project is on. With Auto Project off, the prompt keeps its normal ten-second timeout and will not project unless you click Jump to Bible.'],
      },
      {
        title: 'Create a social plan',
        summary: 'AI analysis is optional and only runs when requested.',
        steps: ['Select AI settings in the Auto Detect panel and choose GitHub Copilot, Google Gemini, OpenAI, or OpenRouter.', 'For Copilot, sign in to GitHub and create a token with Copilot access. For Gemini, create an API key in Google AI Studio. OpenAI and OpenRouter require keys from their provider websites.', 'Enter the token or key in Settings and save it. Use the ? help button if you need to return to this guide.', 'Select Create post draft to send the current transcript for suggestions, then review and edit the result. Nothing is published automatically; AI is not needed for Bible detection.'],
        note: 'Transcript text is sent to the selected AI provider only after you request analysis.',
      },
    ],
  },
  {
    id: 'bible',
    title: 'Bible & Songs',
    shortTitle: 'Bible & Songs',
    icon: <BookOpen size={17} />,
    screenshot: './guide/bible.png',
    screenshotAlt: 'Bible and Songs workspace with scripture browsing controls',
    topics: [
      {
        title: 'Select and display a verse',
        summary: 'Choose the Bible/Songs display in Display & Background, then browse the passage. Selection alone does not put text on screen.',
        steps: ['Open Display & Background to assign Timer and Bible/Songs to the same or separate external screens.', 'Choose the Bible translation in the workspace bar; reference labels include the version, for example “Genesis 1:4 - KJV”.', 'Filter books, then choose a book, chapter, and verse. Click selects; double-click a verse to present it.', 'Press Enter or F5 to present the selected verse. Arrow keys move through verses.', 'Use Search to find Bible wording; choose Exact phrase, All words, or Any word and optionally filter by testament or book. History returns to recent passages.', 'Switching to Timer or Display & Background does not clear a live verse or song. Press Escape when you intentionally want to clear the projected text; the shared background remains.'],
        note: 'Without an external display, choose Continue in practice mode to preview locally. The shared background and Bible/Songs styling remain available when switching tabs.',
      },
    ],
  },
  {
    id: 'songs',
    title: 'Song lyrics & slides',
    shortTitle: 'Songs',
    icon: <Music size={17} />,
    screenshot: './guide/songs.png',
    screenshotAlt: 'Song lyrics editor with saved-song library and non-overlapping slide previews',
    topics: [
      {
        title: 'Create and save a song',
        summary: 'Lyrics are saved in the local library on this computer.',
        steps: ['Choose Songs inside Bible/Songs, then select New song or choose one from the searchable library.', 'Enter a title and type or paste lyrics. Blank lines divide the lyrics into slides.', 'Select Save. The editor closes to make room for the preview, and the saved song appears in the list on the left.', 'Click a saved song to reopen it. Double-click to project its first lyric slide. Right-click a song for Edit lyrics or Delete song; search by title or lyrics to find it again.', 'Select a slide and choose Preview to inspect it in the page without sending it live. Keep Edit lyrics open beside the preview to see edits update as you type; choose Present previewed slide when it is ready.'],
        note: 'Songs are stored in this app’s local browser data. They are not synced to another computer, so export or back up app data before reinstalling.',
      },
      {
        title: 'Preview, style, and present slides',
        summary: 'Review slides before sending them to the screen.',
        steps: ['Select a slide preview to move the editor to its stanza. Use Preview to open a full-screen review, or Present selected to send it live.', 'Use Previous/Next or the arrow keys to move through a song that is already live. Escape clears the output.', 'Choose General text style to follow Display & Background, or set a song-specific text color. Backgrounds always follow the live Program feed.', 'Use slide controls to adjust font, size, colour, weight, and whether the global output style is used.'],
        note: 'Song text-color overrides are saved with the song. Display backgrounds are shared and controlled only by the Program feed.',
      },
      {
        title: 'Use online song resources',
        summary: 'Look up a resource, review it in the editor, and save only what you are allowed to use.',
        steps: ['Open Online from Song resources and search the available hymn or manual catalogue.', 'Importing a hymn loads editable lyrics for review; correct them and save the song to keep it in your library.', 'Manuals and lessons open on their source website.'],
        note: 'Make sure you have permission to reproduce or project lyrics before importing or sharing them.',
      },
    ],
  },
  {
    id: 'cameras',
    title: 'Display & Background',
    shortTitle: 'Display',
    icon: <Camera size={17} />,
    screenshot: './guide/cameras.png',
    screenshotAlt: 'Display and background workspace with Preview, Program, and source controls',
    additionalScreenshots: [{ src: './guide/display-settings.png', alt: 'Shared display assignment and projection styling dialog', caption: 'Shared screen assignments and projection styling' }],
    topics: [
      {
        title: 'Connect a phone camera',
        summary: 'Create an invitation from the desktop, then open it on the phone that will provide video.',
        steps: ['Open Display & Background and choose Local Wi-Fi when both devices share a network, or Online for a temporary internet connection.', 'Select Show connection details and scan the invitation QR code with the phone.', 'Allow camera access on the phone. The camera-only invite does not grant timer or Bible controls.', 'Use Preview to check a phone feed, then choose Take live when you are ready to send it to the assigned display.'],
      },
      {
        title: 'Manage sources and the live mix',
        summary: 'Preview sources before sending them live. The central buttons open shared display settings and camera connection options.',
        steps: ['Local cameras appear as available sources but do not start live on launch. Select Preview to check a camera, then choose Take live to set the camera mixer source.', 'Drag source boxes to reorder them. Use the camera controls to rotate or flip left/right and up/down.', 'Add image sources individually. Add videos to a playlist; use its controls for mute, volume, repeat, and Fit, Fill, or Boxed sizing.', 'Choose a transition to preview it. It is applied to the live output only when you take a source live.', 'Add sources to the PiP draft, position them in Preview, then choose Take PiP live.', 'Timer and Bible/Songs displays use the current Program feed from this Background tab: color, camera, phone camera, or media. Changing the Program source updates the displays immediately. A scheduled video cue can temporarily replace the Bible/Songs background or take over that output. If Timer is on the same display, it is hidden temporarily and automatically restored after playback; the timer keeps counting. Display settings control text and projection styling, not the background source.', 'Select the calendar icon on a video card to open Schedule Video; the current clip is preselected. Choose local start time, takeover or background-only mode, and one-shot/full-repeat/segment-repeat behavior. The status strip shows the saved clip and whether it is scheduled or playing. MediaGuy must remain running with the selected Bible/Songs display available; the schedule will not start late if the app misses its start by more than five seconds.', 'The mixer saves its Program source and restores it when the app launches. A local camera may need permission; a phone camera returns when that phone reconnects.', 'Use Connection settings to select Local Wi-Fi or Online phone-camera access and manage device permissions.'],
      },
    ],
  },
  {
    id: 'remote',
    title: 'Phone remote & displays',
    shortTitle: 'Remote & displays',
    icon: <Monitor size={17} />,
    screenshot: './guide/remote-bible-cue.png',
    screenshotAlt: 'MediaGuy mobile remote control for timer, Bible, and transcription',
    mobileScreenshot: true,
    topics: [
      {
        title: 'Open the phone remote',
        summary: 'The main computer hosts the remote control; phones connect through the displayed address.',
        steps: ['Select the Remote button in the app’s top bar.', 'Start the local remote server, then open one of the shown addresses on a phone on the same Wi-Fi.', 'Enter the access PIN shown by the desktop app.', 'Choose Timer, Bible, or Transcribe control from the remote home page.'],
        note: 'Online camera sharing is separate from the LAN remote. Use the camera invitation flow for phone video.',
      },
      {
        title: 'Present Bible references from mobile',
        summary: 'A reference detected during transcription appears on the mobile Transcribe and Bible controls.',
        steps: ['Open Transcribe Control or Bible Control on the phone.', 'Review the Scripture cue and verse text.', 'Tap Display verse to send it to the selected external Bible display.', 'The cue never presents a verse by itself.'],
      },
      {
        title: 'Choose and test displays',
        summary: 'Use display controls to route Timer and Bible output to the correct screen.',
        steps: ['Connect the secondary monitor before opening Display & Background.', 'Assign a screen to Timer and Bible/Songs. Choose the same screen for one shared output or separate screens for independent outputs.', 'Refresh the display list if the screen is not shown; use the Timer and Bible/Songs test actions to confirm each target.', 'Keep the desktop app open while operators use its LAN remote.'],
      },
    ],
  },
  {
    id: 'help',
    title: 'Shortcuts & recovery',
    shortTitle: 'Shortcuts & recovery',
    icon: <Settings2 size={17} />,
    screenshot: './guide/transcribe.png',
    screenshotAlt: 'Transcript workspace illustrating saved text and recovery controls',
    topics: [
      {
        title: 'Keyboard shortcuts',
        summary: 'Shortcuts apply from the main app when focus is not inside a text field.',
        steps: ['Space starts, pauses, or resumes the timer depending on its current state.', 'S and R reset the live timer. A triggers Attention. N skips to the next programme.', 'C turns on the current-time clock; use the Clock button to turn it off.', 'Ctrl+T opens the timer display; Ctrl+M opens Display Options.', 'Ctrl+Shift+T switches timer display; Ctrl+W closes all displays.', 'Ctrl+R refreshes displays; Ctrl+Shift+R clears their cache and force-refreshes them.'],
      },
      {
        title: 'If something is not showing',
        summary: 'Check the target display and connection before changing saved content.',
        steps: ['For timer or Bible output, confirm the correct external display is selected and still connected.', 'Use Refresh displays, then Test display where available.', 'If the phone remote disconnects, check that the desktop server is running and reconnect to the current address.', 'Auto Detect saves finalized speech chunks locally. Open the panel to recover the saved text; clear only when you are ready to remove it.'],
      },
    ],
  },
];

export function HowToGuide({
  isOpen = true,
  onClose = () => {},
  variant = 'modal',
  initialSection = 'start',
  updateStatus = { status: 'unsupported', message: 'Update checks are available in installed builds.' },
  appVersion = '1.0.4',
  onCheckForUpdates,
  onDownloadUpdate,
  onInstallUpdate,
  onOpenUpdateRelease,
}: HowToGuideProps) {
  const [search, setSearch] = useState('');
  const [activeSectionId, setActiveSectionId] = useState(initialSection);
  useEffect(() => {
    setActiveSectionId(initialSection);
    setSearch('');
  }, [initialSection]);
  useEffect(() => {
    if (variant !== 'modal' || !isOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [isOpen, onClose, variant]);
  const normalizedSearch = search.trim().toLocaleLowerCase();
  const filteredSections = useMemo(() => {
    if (!normalizedSearch) return guideSections;
    return guideSections.map(section => ({
      ...section,
      topics: section.topics.filter(topic => [section.title, topic.title, topic.summary, topic.note || '', ...topic.steps].join(' ').toLocaleLowerCase().includes(normalizedSearch)),
    })).filter(section => section.topics.length > 0);
  }, [normalizedSearch]);
  const activeSection = filteredSections.find(section => section.id === activeSectionId) || filteredSections[0];

  if (variant === 'modal' && !isOpen) return null;

  const content = (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[#101722] text-white">
      <header className="shrink-0 border-b border-slate-700 bg-[#17212e]">
        <div className="flex items-center justify-between gap-4 px-5 py-4 sm:px-7">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center bg-cyan-500/15 text-cyan-300"><HelpCircle size={22} /></span>
            <div>
              <p className="text-[10px] font-bold uppercase text-cyan-300">MediaGuy Help</p>
              <h1 className="text-xl font-bold sm:text-2xl">How can we help?</h1>
            </div>
          </div>
          {variant === 'modal' && <button type="button" onClick={onClose} aria-label="Close help" className="grid h-9 w-9 place-items-center text-slate-400 hover:bg-slate-800 hover:text-white"><X size={19} /></button>}
        </div>
        <div className="px-5 pb-4 sm:px-7">
          <label className="flex h-11 items-center gap-3 border border-slate-600 bg-slate-950/70 px-3 focus-within:border-cyan-400">
            <Search size={17} className="shrink-0 text-slate-400" />
            <input value={search} onChange={event => { setSearch(event.target.value); setActiveSectionId('start'); }} placeholder="Search a button, task, or feature" aria-label="Search help guide" className="min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-slate-500" />
            {search && <button type="button" onClick={() => setSearch('')} aria-label="Clear help search" className="text-xs font-semibold text-slate-400 hover:text-white">Clear</button>}
          </label>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <nav aria-label="Help sections" className="flex shrink-0 gap-1 overflow-x-auto border-b border-slate-700 bg-[#121b27] p-2 md:w-56 md:flex-col md:overflow-y-auto md:border-b-0 md:border-r md:p-3">
          {filteredSections.map(section => (
            <button key={section.id} type="button" onClick={() => setActiveSectionId(section.id)} aria-current={activeSection?.id === section.id ? 'page' : undefined} className={`flex min-h-10 shrink-0 items-center gap-2 whitespace-nowrap px-3 text-left text-xs font-semibold transition-colors md:w-full ${activeSection?.id === section.id ? 'bg-cyan-700 text-white' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}>
              <span className="shrink-0">{section.icon}</span><span>{section.shortTitle}</span>
            </button>
          ))}
          {filteredSections.length === 0 && <p className="px-3 py-4 text-xs text-slate-500">No matching help topics.</p>}
          <div className="mt-auto hidden border-t border-slate-800 px-3 py-4 text-[11px] leading-relaxed text-slate-500 md:block">Search by what you see on screen, such as “Flash Alert” or “Projection display”.</div>
        </nav>

        {activeSection ? (
          <main key={activeSection.id} className="min-h-0 flex-1 overflow-y-auto">
            <div className="mx-auto max-w-5xl px-4 py-5 sm:px-7 sm:py-7">
              <div className="mb-5 flex items-end justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold text-cyan-300">{activeSection.topics.length} quick guide{activeSection.topics.length === 1 ? '' : 's'}</p>
                  <h2 className="mt-1 text-2xl font-bold sm:text-3xl">{activeSection.title}</h2>
                </div>
                <span className="hidden items-center gap-1 text-xs text-slate-500 sm:flex">Select a section <ChevronRight size={14} /></span>
              </div>

              <section aria-label="App updates" className="mb-5 border border-slate-700 bg-[#151f2c] px-3 py-2.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="grid h-8 w-8 shrink-0 place-items-center bg-cyan-500/10 text-cyan-300"><Download size={15} /></span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-white">MediaGuy {appVersion}<span className="ml-2 text-[10px] font-semibold uppercase text-cyan-300">Updates</span></p>
                      <p className="mt-0.5 truncate text-[11px] leading-relaxed text-slate-400">
                      {updateStatus.status === 'checking' ? 'Checking GitHub Releases now…'
                        : updateStatus.status === 'available' ? `Version ${updateStatus.version} is available.`
                          : updateStatus.status === 'downloading' ? `Downloading version ${updateStatus.version}… ${updateStatus.percent ?? 0}%`
                            : updateStatus.status === 'downloaded' ? `Version ${updateStatus.version} is downloaded and ready to install.`
                              : updateStatus.status === 'up-to-date' ? 'You are using the latest version.'
                                : updateStatus.status === 'error' ? updateStatus.message || 'Could not check for updates.'
                                  : updateStatus.status === 'unsupported' ? updateStatus.message || 'Update checks are available in installed builds.'
                                    : 'Check GitHub Releases for a newer version.'}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {updateStatus.status === 'available' && updateStatus.installMode === 'manual' && <button type="button" onClick={onOpenUpdateRelease} className="inline-flex min-h-8 items-center gap-1.5 bg-cyan-700 px-2.5 text-[11px] font-bold text-white hover:bg-cyan-600"><ExternalLink size={13} />Open release</button>}
                    {updateStatus.status === 'available' && updateStatus.installMode !== 'manual' && <button type="button" onClick={onDownloadUpdate} className="inline-flex min-h-8 items-center gap-1.5 bg-cyan-700 px-2.5 text-[11px] font-bold text-white hover:bg-cyan-600"><Download size={13} />Download</button>}
                    {updateStatus.status === 'downloaded' && <button type="button" onClick={onInstallUpdate} className="inline-flex min-h-8 items-center gap-1.5 bg-emerald-700 px-2.5 text-[11px] font-bold text-white hover:bg-emerald-600">Restart to install</button>}
                    {updateStatus.status === 'checking' || updateStatus.status === 'downloading'
                      ? <span role="status" className="inline-flex min-h-8 items-center gap-1.5 border border-slate-600 px-2.5 text-[11px] font-semibold text-cyan-200"><Loader2 size={13} className="animate-spin" />{updateStatus.status === 'checking' ? 'Checking…' : `${updateStatus.percent ?? 0}%`}</span>
                      : updateStatus.status === 'up-to-date'
                        ? <span className="inline-flex min-h-8 items-center gap-1.5 border border-emerald-700/60 px-2.5 text-[11px] font-semibold text-emerald-300"><Check size={13} />Up to date</span>
                        : <button type="button" onClick={onCheckForUpdates} disabled={!onCheckForUpdates} className="inline-flex min-h-8 items-center gap-1.5 border border-slate-600 px-2.5 text-[11px] font-bold text-slate-200 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"><Download size={13} />Check for updates</button>}
                  </div>
                </div>
                {(updateStatus.status === 'available' || updateStatus.status === 'downloaded') && <div className="mt-4 border-t border-slate-700 pt-3">
                  <p className="mb-2 text-[10px] font-bold uppercase text-slate-400">What’s new in {updateStatus.version}</p>
                  <div className="max-h-40 overflow-y-auto whitespace-pre-wrap text-xs leading-relaxed text-slate-300">{updateStatus.releaseNotes || 'The publisher did not include release notes.'}</div>
                </div>}
              </section>

              <figure className="mb-7 overflow-hidden border border-slate-700 bg-slate-950">
                <img src={activeSection.screenshot} alt={activeSection.screenshotAlt} className={activeSection.mobileScreenshot ? 'mx-auto block max-h-[520px] max-w-full object-contain' : 'block h-auto w-full'} />
                <figcaption className="border-t border-slate-800 px-3 py-2 text-[11px] text-slate-500">MediaGuy {activeSection.shortTitle} workspace</figcaption>
              </figure>
              {activeSection.additionalScreenshots && (
                <div className="mb-7 grid gap-3 sm:grid-cols-2">
                  {activeSection.additionalScreenshots.map(image => (
                    <figure key={image.src} className="overflow-hidden border border-slate-700 bg-slate-950">
                      <img src={image.src} alt={image.alt} className="block h-auto w-full" />
                      <figcaption className="border-t border-slate-800 px-3 py-2 text-[11px] text-slate-500">{image.caption}</figcaption>
                    </figure>
                  ))}
                </div>
              )}

              <div className="divide-y divide-slate-700 border-y border-slate-700">
                {activeSection.topics.map((topic, index) => (
                  <section key={topic.title} className="grid gap-3 py-5 sm:grid-cols-[minmax(10rem,0.36fr)_minmax(0,1fr)] sm:gap-8">
                    <div>
                      <p className="text-[10px] font-bold uppercase text-slate-500">{String(index + 1).padStart(2, '0')}</p>
                      <h3 className="mt-1 text-base font-bold text-white">{topic.title}</h3>
                      <p className="mt-1 text-xs leading-relaxed text-slate-400">{topic.summary}</p>
                    </div>
                    <div>
                      <ol className="space-y-2.5">
                        {topic.steps.map((step, stepIndex) => <li key={step} className="flex gap-3 text-sm leading-relaxed text-slate-200"><span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center bg-slate-800 text-[10px] font-bold text-cyan-200">{stepIndex + 1}</span><span>{step}</span></li>)}
                      </ol>
                      {topic.note && <p className="mt-3 flex items-start gap-2 border-l-2 border-amber-400/70 bg-amber-400/5 px-3 py-2 text-xs leading-relaxed text-amber-100"><AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-300" />{topic.note}</p>}
                    </div>
                  </section>
                ))}
              </div>

              <footer className="flex flex-wrap items-center justify-between gap-3 py-5 text-xs text-slate-500">
                <span>MediaGuy {appVersion} · Help for the current desktop app</span>
                <a href="https://github.com/johnbenet009/mediaguy" target="_blank" rel="noreferrer" className="font-semibold text-cyan-300 hover:text-cyan-200">Project on GitHub</a>
              </footer>
            </div>
          </main>
        ) : (
          <div className="grid flex-1 place-items-center p-8 text-center">
            <div><Headphones className="mx-auto text-slate-500" size={28} /><p className="mt-3 text-sm font-semibold text-slate-300">No matching help topics</p><p className="mt-1 text-xs text-slate-500">Try another word or clear your search.</p></div>
          </div>
        )}
      </div>
    </div>
  );

  if (variant === 'modal') {
    return <div className="fixed inset-0 z-[120] grid place-items-center bg-black/75 p-3 sm:p-6" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}><section role="dialog" aria-modal="true" aria-label="MediaGuy help guide" className="flex h-[min(92vh,900px)] w-full max-w-6xl overflow-hidden border border-slate-700 shadow-2xl">{content}</section></div>;
  }

  return <section className="flex min-h-[calc(100vh-7rem)] w-full flex-col overflow-hidden border border-slate-700 shadow-2xl">{content}</section>;
}