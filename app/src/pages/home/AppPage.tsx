import { useThemeColor } from "../../lib/use-theme-color";
import { useBodyBackground } from "../../lib/use-body-background";
import { MarketingFooter } from "./MarketingFooter";
import { NativeAppGallery } from "./NativeAppGallery";
import "./magic.css";
import "./home.scss";
import "./scrolling-home.scss";
import "./revamp.scss";
import "./app-tour.scss";

export default function AppPage() {
  useThemeColor("#f1f1f3");
  useBodyBackground("#f1f1f3");

  return <div className="pt-home pt-revamp pt-app-page" id="top">
    <a href="#main-content" className="skip-link">Skip to content</a>
    <main id="main-content" className="app-tour-hero shell">
      <NativeAppGallery />
    </main>
    <MarketingFooter audience="app" />
  </div>;
}
