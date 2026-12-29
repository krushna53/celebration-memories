import "@/features/invite-studio/styles";
import { AssistantWidget } from "@/features/assistant/assistant-widget";
import { SiteFooter, SiteHeader } from "@/features/invite-studio/components/ui";

/**
 * The wedding header and footer around a page built with the site's own (Tailwind) styles. Only the two
 * bars sit inside .invite-studio, because studio.css resets everything in there to browser defaults.
 * chat={false} leaves out the assistant, for a page with its own chat button.
 * contactBand={false} leaves out the "Want a Wedding Invitation Like This?" band above the footer.
 */
export default function WeddingShell({ active, contactBand = true, chat = true, children }) {
  return <div className="flex min-h-screen flex-col">
    <div className="invite-studio studio-bar"><SiteHeader active={active} /></div>
    <main className="min-w-0 flex-1">{children}</main>
    <div className="invite-studio studio-foot"><SiteFooter contactBand={contactBand} /></div>
    {chat ? <AssistantWidget /> : null}
  </div>;
}
