"use client";
import { useEffect, useState } from "react";
import { PlatformChromeProvider } from "@/components/layout/platform-chrome";
import { askToEdit, useFramedForm } from "@/features/sacred-garden/DesignFrame";
import EditPencils from "@/features/sacred-garden/EditPencils";
import { editSpots } from "@/features/sacred-garden/lib/edit-spots";
import WebsiteDesign, { DesignLoading } from "@/features/sacred-garden/WebsiteDesign";

export default function FramedDesign({ rsvp, cover }) {
  const [message, setMessage] = useState(null);
  useFramedForm(setMessage);
  const form = message?.form, pencils = Boolean(message?.pencils);
  // the design shows what it hides until a tap, and keeps its photos still (public/invites/royal-elephant)
  useEffect(() => { document.documentElement.classList.toggle("re-editing", pencils); }, [pencils]);
  return <PlatformChromeProvider hidden>
    {form ? <WebsiteDesign form={form} rsvp={rsvp} cover={cover} /> : <DesignLoading />}
    {/* full screen, the maker's own buttons are at the top */}
    {form && pencils && <EditPencils spots={editSpots(form.showcase)} editing={message.editing} onEdit={askToEdit} openingIn="dialog[open]" top={cover ? "72px" : undefined} />}
  </PlatformChromeProvider>;
}
