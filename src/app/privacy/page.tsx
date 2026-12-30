import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Notice | AidPal",
  description:
    "How AidPal collects, uses, stores and shares your data, what control you have over it, and how to contact our privacy team.",
};

const CONTACT_EMAIL = "siddhartha75@hotmail.com";

const mailtoClass =
  "inline-flex min-h-11 items-center font-medium text-text-primary underline underline-offset-4 transition-colors hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2";

export default function PrivacyPage() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8">
      <article className="space-y-6 rounded-2xl border border-border bg-card p-5 text-text-primary sm:p-8">
        <header className="space-y-2">
          <p className="text-sm font-medium text-text-secondary">
            AidPal Privacy Notice
          </p>
          <h1 className="text-2xl font-bold text-text-primary sm:text-3xl">
            Privacy Notice
          </h1>
          <p className="text-sm text-text-secondary">Last updated: December 30, 2026</p>
        </header>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-text-primary">Who we are</h2>
          <p className="leading-relaxed">
            AidPal is a community site for groups, events, and volunteering.
            Privacy contact:{" "}
            <a href={`mailto:${CONTACT_EMAIL}`} className={mailtoClass}>
              {CONTACT_EMAIL}
            </a>
            .
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-text-primary">What we collect</h2>
          <ul className="list-disc space-y-2 pl-5 leading-relaxed">
            <li>
              Account details: your email address, display name, and optional
              handle, photo, and bio.
            </li>
            <li>
              Content you post: posts, photos and videos, comments, reactions,
              bookmarks, messages, event and group details, and invitations.
            </li>
            <li>
              Location (optional): your country and city only. We never store
              exact coordinates. You choose whether to share, after a consent
              step. We use it only to show nearby events and groups.
            </li>
            <li>
              Interests (optional): topics you choose yourself from the group
              categories. We do not infer interests from what you click or
              read.
            </li>
            <li>
              Activity: whether you viewed a post, and when you played a video
              embedded on AidPal.
            </li>
            <li>
              Reports: the reason and details you give when you report content.
            </li>
            <li>
              Technical data: server records such as IP address and browser
              type, kept by our hosting providers.
            </li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-text-primary">
            Who can see your location and interests
          </h2>
          <p className="leading-relaxed">
            Only you. Other users never see them. They only see results shown
            to them, such as events near them.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-text-primary">Control</h2>
          <p className="leading-relaxed">
            You can change or remove your location and interests at any time
            from your profile. Deleting your account removes them.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-text-primary">Video plays</h2>
          <p className="leading-relaxed">
            When you play a YouTube or Vimeo video on AidPal, we record the play
            in AidPal&apos;s database. We store your user ID only when you&apos;re
            signed in. YouTube and Vimeo load only when you click play. Once a
            video loads, YouTube or Vimeo may set their own cookies under their
            own privacy policies.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-text-primary">Cookies</h2>
          <p className="leading-relaxed">
            We use sign-in cookies to keep you logged in. We do not use
            advertising or tracking cookies.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-text-primary">
            Why we use your data
          </h2>
          <p className="leading-relaxed">
            to run the site, keep it secure, moderate content, send invitations,
            and show nearby events and groups.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-text-primary">
            Where data is stored
          </h2>
          <p className="leading-relaxed">
            our database is hosted in Canada (Supabase, region ca-central-1). The
            site is served by Cloudflare, which may route requests through other
            countries.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-text-primary">
            Who we share with
          </h2>
          <p className="leading-relaxed">
            our hosting and database providers (Cloudflare and Supabase), and
            YouTube or Vimeo when you play one of their videos. We do not sell
            your data or share it for advertising.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-text-primary">
            How long we keep it
          </h2>
          <p className="leading-relaxed">
            while your account is active. When you delete your account, we
            delete your profile, your location, your interests, and your
            personal details. Posts and comments you wrote may be removed or
            anonymised at the same time. Invitations that don&apos;t match an
            account are deleted after 14 days.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-text-primary">Your rights</h2>
          <p className="leading-relaxed">
            You can view and download your data, correct it, delete your
            account, and withdraw consent where we rely on it. To use these
            rights, email{" "}
            <a href={`mailto:${CONTACT_EMAIL}`} className={mailtoClass}>
              {CONTACT_EMAIL}
            </a>
            . We will reply within 30 days.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-text-primary">Complaints</h2>
          <p className="leading-relaxed">
            If you are not satisfied, you can complain to the privacy regulator
            in your country. In Canada, that is the Office of the Privacy
            Commissioner of Canada.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-text-primary">Children</h2>
          <p className="leading-relaxed">
            AidPal is not intended for children under 13. We do not knowingly
            collect their data.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-semibold text-text-primary">Changes</h2>
          <p className="leading-relaxed">
            We will post any changes on this page and update the date above.
          </p>
        </section>
      </article>
    </div>
  );
}
