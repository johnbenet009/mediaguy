export function LiveCaptionOverlay({ caption }: { caption?: { enabled: boolean; text: string } }) {
  if (!caption?.enabled || !caption.text.trim()) return null;
  return <div aria-label="Live caption" className="pointer-events-none absolute bottom-[5%] left-[5%] right-[5%] z-40 flex justify-center"><div className="max-w-full rounded-md bg-black/90 px-[2vw] py-[1vh] text-center text-white font-semibold leading-tight break-words" style={{ fontSize: 'clamp(16px, 3.1vw, 56px)' }}>{caption.text.slice(-220)}</div></div>;
}
