import { CalendarDays, MapPin } from "lucide-react";
import motionStyles from "./palace-v2.module.css";
import { SectionPetals } from "./palace-v2-motion";
import { safeWeddingUrl, type PreviewCeremony } from "@/lib/wedding-content";
import { WeddingImage } from "./wedding-image";
import styles from "./wedding.module.css";
import layouts from "./wedding-layouts.module.css";

export function WeddingEventTimeline({ schedule, title, themed, motion, animated = motion, dressLabel, mapLabel }: {
  schedule: PreviewCeremony[]; title: string; themed: boolean; dressLabel: string; mapLabel: string;
  /** Royal Punjabi Palace: petals over the section, ceremonies slide in from alternate sides. */
  motion?: boolean;
  /** Petals and slide-in without the royal frame (Phulkari). */
  animated?: boolean;
}) {
  if (!schedule.length) return null;

  return (
    <section className={styles.schedule} id="ceremonies">
      {animated && <SectionPetals />}
      <h2 data-edit="scheduleTitle" data-reveal={animated ? "" : undefined} data-reveal-style={animated ? "title" : undefined} className={themed ? layouts.sectionTitle : undefined}>{title}</h2>
      <ol className={styles.ceremonies}>
        {schedule.map(({ key, name, time, venue, details, dressCode, imageUrl, photoUrl, mapsUrl }, index) => {
          const image = photoUrl || safeWeddingUrl(imageUrl);
          const directions = safeWeddingUrl(mapsUrl, true);
          return (
            <li key={key} data-ceremony={index} className={[themed ? layouts.ceremony : "", motion ? motionStyles.royalCeremony : ""].join(" ").trim() || undefined}
              {...(animated ? { "data-reveal": "", "data-reveal-style": index % 2 ? "right" : "left" } : {})}>
              {image ? <WeddingImage data-edit="@photo" data-edit-at="corner" width={360} height={240} unoptimized src={image} alt="" className={layouts.ceremonyPhoto}
                fallback={themed ? <span data-edit="@photo" data-edit-at="corner" className={layouts.ceremonyArt} aria-hidden="true" /> : null} />
                : themed ? <span data-edit="@photo" data-edit-at="corner" className={layouts.ceremonyArt} aria-hidden="true" /> : null}
              <div>
                {name && <h3 data-edit="@name">{name}</h3>}
                {time && <p data-edit="@time" className={`${styles.ceremonyTime} ${styles.venue}`}><CalendarDays size={15} aria-hidden="true" /> {time}</p>}
                {venue && <p data-edit="@venue" className={styles.venue}><MapPin size={15} aria-hidden="true" /> {venue}</p>}
                {details && <p data-edit="@details" className={styles.prose}>{details}</p>}
                {dressCode && <p data-edit="@dressCode wDress" className={styles.prose}>{dressLabel && <><strong>{dressLabel}</strong> </>}{dressCode}</p>}
                {directions && <a data-edit="@mapsUrl wCeremonyMap" className={layouts.ceremonyDirections} href={directions} target="_blank" rel="noreferrer">{mapLabel}</a>}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
