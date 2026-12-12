export function DisplayLaunchSplash() {
  return (
    <div role="status" aria-label="MediaGuy starting" className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-7 bg-[#101722] text-white">
      <img
        src="./icon.png"
        alt="MediaGuy logo"
        className="shrink-0 rounded-3xl object-contain shadow-2xl"
        style={{ width: 'min(58vh, 560px)', height: 'min(58vh, 560px)' }}
      />
      <span className="text-5xl font-bold tracking-tight">MediaGuy</span>
    </div>
  );
}
