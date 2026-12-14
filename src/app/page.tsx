import { getCurrentSessionProfile } from "@/lib/auth/session";
import About from "../components/portfolio/About";
import Contact from "../components/portfolio/Contact";
import Footer from "../components/portfolio/Footer";
import GitHubStats from "../components/portfolio/GitHubStats";
import Hero from "../components/portfolio/Hero";
import Navbar from "../components/portfolio/Navbar";
import Projects from "../components/portfolio/Projects";
import Skills from "../components/portfolio/Skills";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { profile, unreadNotifications } = await getCurrentSessionProfile();

  const initialUser = profile
    ? {
        id: profile.id,
        fullName: profile.full_name,
        email: profile.email,
        avatarUrl: profile.avatar_url,
        provider: profile.provider,
        role: profile.role,
      }
    : null;

  return (
    <>
      <Navbar
        initialUser={initialUser}
        initialUnreadCount={unreadNotifications}
      />
      <main>
        <Hero />
        <About />
        <Skills />
        <Projects />
        <GitHubStats />
        <Contact />
      </main>
      <Footer />
    </>
  );
}
