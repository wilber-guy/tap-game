import Logo from "./Logo";

/** Top bar on every player screen except the board itself. The logo goes home to today's puzzle. */
export default function SiteHeader({ active }: { active?: "today" | "puzzles" }) {
  return (
    <header className="site-header">
      <div className="site-header-inner">
        <a href="/" className="site-home" aria-label="Home: today's puzzle">
          <Logo />
        </a>
        <nav className="site-nav" aria-label="Main">
          <a href="/" aria-current={active === "today" ? "page" : undefined}>
            Today
          </a>
          <a href="/puzzles" aria-current={active === "puzzles" ? "page" : undefined}>
            All puzzles
          </a>
        </nav>
      </div>
    </header>
  );
}
