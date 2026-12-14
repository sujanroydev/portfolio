import type { Metadata } from "next";
import { cookies } from "next/headers";
import {
  getMailDashboardPassword,
  MAIL_SESSION_COOKIE,
  verifyMailSession,
} from "@/lib/mail-auth";
import MailDashboardLogin from "../MailDashboardLogin";
import UpdatesPublisher from "./UpdatesPublisher";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Follower updates | Sujan Kumar Roy",
  description: "Publish updates and notify followers via push and email.",
  robots: { index: false, follow: false },
};

export default async function MailUpdatesPage() {
  const dashboardPassword = getMailDashboardPassword();
  if (!dashboardPassword) {
    return <MailDashboardLogin configured={false} />;
  }

  const cookieStore = await cookies();
  const session = cookieStore.get(MAIL_SESSION_COOKIE)?.value;
  if (!verifyMailSession(session, dashboardPassword)) {
    return <MailDashboardLogin configured />;
  }

  return <UpdatesPublisher />;
}
