export function Footer() {
  const year = new Date().getFullYear();
  return (
    <footer className="w-full py-8 border-t border-[#D6D0C4] bg-[#F8F6F1]">
      <div className="max-w-7xl mx-auto px-6 flex items-center justify-between">
        <span className="font-display-impeccable text-base font-bold tracking-tight text-[#1A1715] lowercase">invitado</span>
        <p className="font-mono text-xs text-[#524C44] tabular-nums">© {year} invitado. All rights reserved.</p>
      </div>
    </footer>
  );
}
