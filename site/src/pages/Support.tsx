// Help & support. Each question is a <details class="faq">: the build reads
// them into the page's FAQPage structured data (site/prerender.mjs), so keep
// that shape. Answers about money and accounts must match the legal pages.

import type { ReactNode } from 'react';
import { Cmd } from '../components/Dos';
import { Link } from '../router';
import { SUPPORT_EMAIL } from '../config';
import { BRAND } from '../../../src/brand';
import { DISKS } from '../../../src/catalog';

function Faq({ q, children }: { q: string; children: ReactNode }) {
  return (
    <details className="faq">
      <summary>{q}</summary>
      <div className="faq-answer">{children}</div>
    </details>
  );
}

export function Support() {
  const N = BRAND.net;
  return (
    <div className="page prose-page">
      <Cmd dir="HELP">HELP /?</Cmd>
      <h1 className="h-page">Help &amp; support</h1>
      <p className="lede">
        Can't find the answer? Email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>. A person reads every message.
      </p>

      <h2 className="h-sec">Playing</h2>
      <Faq q="What do I need to play?">
        <p>
          A web browser on a computer, tablet or phone. With a keyboard it plays best; on a touch screen the game brings its
          own keyboard. Android and iPhone apps are on the way.
        </p>
      </Faq>
      <Faq q={`Is ${BRAND.game} free?`}>
        <p>
          Disk 1, the first ten chapters, is free to play in full. Each disk after it costs {DISKS[1].price} (UK price, VAT
          included), bought once. <Link to="/disks">See every disk</Link>.
        </p>
      </Faq>
      <Faq q="I'm stuck. What now?">
        <p>
          Walk around the room first: north, south, east and west. Most things that look missing are round a corner. Then
          examine everything you've found. Still stuck? Type HINT. See <Link to="/how-to-play">How to play</Link>.
        </p>
      </Faq>
      <Faq q="Do I need to look anything up?">
        <p>Never. Every answer is somewhere in the game. If a puzzle seems to need outside knowledge, tell us: that's a bug.</p>
      </Faq>

      <h2 className="h-sec">Saves</h2>
      <Faq q="Where is my game saved?">
        <p>
          On the device you're playing on, automatically. Clearing your browser's site data for this website also clears the
          save, so export a save code first if you want to keep it.
        </p>
      </Faq>
      <Faq q="How do I move my save to another device?">
        <p>
          In the game, go to MAIN MENU › USER › Export save code, then import the code on the other device. Or log in to a
          free {N} account on both, and upload and download your save there.
        </p>
      </Faq>

      <h2 className="h-sec">Purchases</h2>
      <Faq q="How do I get my purchases back on a new phone?">
        <p>
          Open the shop in the game and choose Restore purchases, signed in to the same App Store or Google Play account you
          bought with. If you use a {N} account, log in and choose Sync purchases. Hint tokens you already received can't be
          restored: they're used up like coins.
        </p>
      </Faq>
      <Faq q="Can I get a refund?">
        <p>
          In the apps, refunds go through Apple or Google, who took the payment: ask them from your purchase history. For a
          purchase made in your browser, email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>. The details are in
          our <Link to="/legal/terms-of-service">Terms of Service</Link>.
        </p>
      </Faq>
      <Faq q={`How do I cancel ${N} membership?`}>
        <p>
          A membership bought in an app is a subscription with Apple or Google: cancel it in your App Store or Google Play
          subscriptions. You keep it until the end of the time you've paid for. For a membership bought in your browser, email{' '}
          <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> and we'll cancel it.
        </p>
      </Faq>

      <h2 className="h-sec">{N} accounts</h2>
      <Faq q={`What is ${N}?`}>
        <p>
          An optional online account for the game: a handle and a password, with no email address. It gives you a cloud
          save, your purchases on every device, and the weekly challenge leaderboard. The game works fully without it.
        </p>
      </Faq>
      <Faq q="I forgot my password.">
        <p>
          A {N} account has no email address, so there's nothing to send a reset link to. Keep your password somewhere safe.
          Your save on each device is not affected: you can keep playing, and make a new account if you need one,, but
          purchases linked to the old account stay with it.
        </p>
      </Faq>
      <Faq q="How do I delete my account?">
        <p>
          In the game: MAIN MENU › USER › {N} › Delete account. It erases the account and everything {N} holds for it. See{' '}
          <Link to="/legal/delete-account">Delete Your Account</Link>.
        </p>
      </Faq>

      <h2 className="h-sec">Privacy</h2>
      <Faq q="Does the game track me?">
        <p>
          No adverts and no tracking cookies. Your progress stays on your device unless you choose to use {N}. Read our{' '}
          <Link to="/legal/privacy-policy">Privacy Policy</Link> for exactly what is kept, and why.
        </p>
      </Faq>
    </div>
  );
}
