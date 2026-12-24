import { Fragment, useEffect, useRef, type CSSProperties } from "react";
import { marketingLinks, type MarketingAudience } from "./marketing-links";
import { installMarketingNavigation } from "./marketing-navigation";
import "./marketing-header.css";

function Brand() {
  return <><img className="pt-marketing-mark" src="/brand/posetek-p.svg" alt="" width="48" height="48" /><span className="pt-marketing-wordmark">POSETEK</span></>;
}
function Label({ children }: { children: string }) {
  return <span className="interaction-text" data-header-scramble={children}><span className="interaction-text-source">{children}</span><span className="interaction-text-visual" aria-hidden="true">{children}</span></span>;
}
function MenuLabel({ label, row }: { label: string; row: number }) {
  let character = 0;
  return <strong aria-hidden="true">{label.split(" ").map((word, index) => <Fragment key={`${word}-${index}`}>
    {index > 0 ? " " : null}<span className="pt-menu-word">{Array.from(word).map((letter, letterIndex) => {
      const index = Math.min(character++, 12);
      const timing = { "--enter-delay": `${row * 90 + index * 16}ms`, "--exit-delay": `${row * 20 + index * 8}ms` } as CSSProperties;
      return <span className="pt-menu-letter-mask" key={letterIndex}><span className="pt-menu-letter" style={timing}>{letter}</span></span>;
    })}</span>
  </Fragment>)}</strong>;
}
/** Astro renders this without hydration. Legacy entries use the same DOM controller. */
export function MarketingHeader({ audience, legacy = false }: { audience: MarketingAudience; legacy?: boolean }) {
  const host = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!legacy) return;
    const cleanup = installMarketingNavigation(host.current);
    let dispose: (() => void) | undefined, cancelled = false;
    void import("./marketing-header-enhancements").then(({ enhanceMarketingHeader }) => {
      if (!cancelled && host.current) dispose = enhanceMarketingHeader(host.current);
    }).catch(() => {});
    return () => { cancelled = true; dispose?.(); cleanup?.(); };
  }, [legacy]);
  const pages = marketingLinks(audience);
  const account = <Label>Sign in / Sign up</Label>;

  return <header ref={host} className="site-header marketing-header" data-marketing-header>
    <nav className="pt-marketing-bar" aria-label="Primary navigation">
      <a className="pt-marketing-brand" href="/" aria-label="PoseTek home"><Brand /></a>
      <div className="pt-marketing-links">
        {pages.map(page => <a key={page.label} href={page.href} aria-current={page.current ? "page" : undefined}><Label>{page.label}</Label></a>)}
      </div>
      <div className="pt-marketing-actions">
        <a className="pt-marketing-signin" href="/signin">{account}</a>
      </div>
    </nav>
    <div data-marketing-progress-slot aria-hidden="true" />
    <details className="pt-navigation-disclosure">
      <summary className="pt-marketing-menu-button" role="button" aria-label="Open navigation" aria-controls="marketing-menu"><span>Menu</span><span className="pt-menu-glyph" aria-hidden="true"><i /><i /></span></summary>
      <div className="pt-marketing-menu" id="marketing-menu" aria-label="Explore PoseTek" data-letter-reveal="false" data-closing="false">
        <div className="pt-menu-curtain" aria-hidden="true">{Array.from({ length: 10 }, (_, index) => <span className="pt-menu-curtain-slice" key={index} style={{ "--slice-order": (index * 7) % 10 } as CSSProperties}/>)}</div>
        <div className="pt-menu-top">
          <a className="pt-marketing-brand" href="/" aria-label="PoseTek home"><Brand /></a>
          <button className="pt-marketing-menu-button" type="button" aria-label="Close navigation" data-menu-close><span>Close</span><span className="pt-menu-close-glyph" aria-hidden="true">×</span></button>
        </div>
        <div className="pt-menu-content">
          <nav className="pt-menu-pages" aria-label="Menu navigation">
            {pages.map((page, index) => <a key={page.label} href={page.href} aria-label={page.label} aria-current={page.current ? "page" : undefined}>
              <MenuLabel label={page.label} row={index} />
              <span className="pt-menu-link-arrow" aria-hidden="true">↗</span>
            </a>)}
          </nav>
          <div className="pt-menu-account"><a href="/signin">{account}</a></div>
        </div>
      </div>
    </details>
  </header>;
}
