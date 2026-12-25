import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api } from "../api";
import { texts } from "../texts";

/** How personal data is used; anyone may read it. What it says has to stay true. */
export function PrivacyPage() {
  const [contactEmail, setContactEmail] = useState<string>();

  useEffect(() => {
    api<{ email: string | null }>("GET", "/api/contact").then(
      ({ email }) => setContactEmail(email ?? undefined),
      () => undefined,
    );
  }, []);

  return <PrivacyView contactEmail={contactEmail} />;
}

export function PrivacyView({ contactEmail }: { contactEmail?: string }) {
  const { title, back, sections, removalTitle, removal, removalContact } = texts.privacy;
  return (
    <main className="page privacy">
      <p>
        <Link to="/">{back}</Link>
      </p>
      <h1>{title}</h1>
      {sections.map((section) => (
        <section key={section.title}>
          <h2>{section.title}</h2>
          <p>{section.body}</p>
        </section>
      ))}
      <section>
        <h2>{removalTitle}</h2>
        <p>{contactEmail ? `${removal} ${removalContact(contactEmail)}` : removal}</p>
      </section>
    </main>
  );
}
