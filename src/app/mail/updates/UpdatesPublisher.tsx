"use client";

import UpdatePublisherStudio from "@/components/updates/UpdatePublisherStudio";

export default function UpdatesPublisher() {
  return (
    <UpdatePublisherStudio
      apiEndpoint="/api/mail/updates"
      signOutEndpoint="/api/mail/auth"
      signOutMethod="DELETE"
      backHref="/mail"
      backLabel="← Email composer"
      badgeLabel="ADMIN"
    />
  );
}
