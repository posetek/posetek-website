import "./marketing-footer.css";

export function MarketingFooter() {
  return <footer className="marketing-footer">
    <div className="marketing-footer-bottom shell">
      <a className="marketing-footer-brand" href="/" aria-label="PoseTek home">
        <img src="/brand/posetek-p.svg" alt="" width="32" height="32" loading="lazy" />
        <span>POSETEK</span>
      </a>
      <span className="marketing-footer-copyright">© 2026 PoseTek</span>
    </div>
  </footer>;
}
