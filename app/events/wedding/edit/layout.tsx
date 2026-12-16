import { EventPageChrome } from "@/components/layout/platform-chrome";
// Like every event page (app/events/[slug]/layout.tsx), the wedding editor shows no site header or footer.
export default function WeddingEditorLayout({ children }: { children: React.ReactNode }) {
  return <EventPageChrome>{children}</EventPageChrome>;
}
