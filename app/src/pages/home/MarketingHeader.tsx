import { useEffect, useRef } from "react";
import { marketingLinks, type MarketingPage } from "./marketing-links";
import "./marketing-header.css";

function Brand() {
  return <><img className="pt-marketing-mark" src="/brand/posetek-p.svg" alt="" width="48" height="48" /><span className="pt-marketing-wordmark">POSETEK</span></>;
}
function Label({ children }: { children: string }) {
  return <span className="interaction-text" data-header-scramble={children}><span className="interaction-text-source">{children}</span><span className="interaction-text-visual" aria-hidden="true">{children}</span></span>;
}
/** All destinations work before hydration. Only the hover effect needs JavaScript. */
export function MarketingHeader({ audience, legacy = false }: { audience: MarketingPage; legacy?: boolean }) {
  const host = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!legacy) return;
    let dispose: (() => void) | undefined, cancelled = false;
    void import("./marketing-header-enhancements").then(({ enhanceMarketingHeader }) => {
      if (!cancelled && host.current) dispose = enhanceMarketingHeader(host.current);
    }).catch(() => {});
    return () => { cancelled = true; dispose?.(); };
  }, [legacy]);
  const pages = marketingLinks(audience);

  return <header ref={host} className="site-header marketing-header" data-marketing-header>
    <nav className="pt-marketing-bar" aria-label="Primary navigation">
      <a className="pt-marketing-brand" href="/" aria-label="PoseTek home"><Brand /></a>
      <div className="pt-marketing-links">
        {pages.map(page => <a key={page.label} href={page.href} aria-current={page.current ? "page" : undefined}
          data-marketing-action="tab_selected" data-marketing-selection={page.analyticsId}><Label>{page.label}</Label></a>)}
      </div>
      <div className="pt-marketing-actions">
        <a className="pt-marketing-signin" href="/signin" data-marketing-action="account_link_clicked" data-marketing-selection="header"><Label>Sign in / Sign up</Label></a>
      </div>
    </nav>
    <div data-marketing-progress-slot aria-hidden="true" />
  </header>;
}
