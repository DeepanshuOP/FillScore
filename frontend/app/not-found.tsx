import { MarketingNav } from './components/marketing/MarketingNav';
import SiteFooter from './components/SiteFooter';
import { Button } from './ui/v8/Button';

export default function NotFound() {
  return (
    <>
      <MarketingNav />
      <main id="main" data-v8>
        <div className="s-rail s-lost">
          <p aria-hidden="true">404</p>
          <h1 className="v8-display">This page does not exist.</h1>
          <p className="v8-lead">The address may have changed. A finished audit is one step away.</p>
          <div className="v8-hero-actions">
            <Button href="/" size="lg">Go to the home page</Button>
            <Button href="/app?userId=demo-moderate" variant="secondary" size="lg">Open the demo audit</Button>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
