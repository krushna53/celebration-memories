import { CalendarDays, MapPin } from "lucide-react";
import motionStyles from "./palace-v2.module.css";
import { SectionPetals } from "./palace-v2-motion";
import { safeWeddingUrl, type PreviewCeremony } from "@/lib/wedding-content";
import { WeddingImage } from "./wedding-image";
import styles from "./wedding.module.css";
import layouts from "./wedding-layouts.module.css";

export function WeddingEventTimeline({ schedule, title, themed, motion, animated = motion }: {
  schedule: PreviewCeremony[]; title: string; themed: boolean;
  /** Royal Punjabi Palace: petals over the section, ceremonies slide in from alternate sides. */
  motion?: boolean;
  /** Petals and slide-in without the royal frame (Phulkari). */
  animated?: boolean;
}) {
  if (!schedule.length) return null;

  return (
    <section className={styles.schedule} id="ceremonies">
      {animated && <SectionPetals />}
      <h2 data-reveal={animated ? "" : undefined} data-reveal-style={animated ? "title" : undefined} className={themed ? layouts.sectionTitle : undefined}>{title}</h2>
      <ol className={styles.ceremonies}>
        {schedule.map(({ key, name, time, venue, details, dressCode, imageUrl, mapsUrl }, index) => {
          const image = safeWeddingUrl(imageUrl);
          const directions = safeWeddingUrl(mapsUrl, true);
          return (
            <li key={key} className={[themed ? layouts.ceremony : "", motion ? motionStyles.royalCeremony : ""].join(" ").trim() || undefined}
              {...(animated ? { "data-reveal": "", "data-reveal-style": index % 2 ? "right" : "left" } : {})}>
              {image ? <WeddingImage width={360} height={240} unoptimized src={image} alt="" className={layouts.ceremonyPhoto}
                fallback={themed ? <span className={layouts.ceremonyArt} aria-hidden="true" /> : null} />
                : themed ? <span className={layouts.ceremonyArt} aria-hidden="true" /> : null}
              <div>
                {name && <h3>{name}</h3>}
                {time && <p className={`${styles.ceremonyTime} ${styles.venue}`}><CalendarDays size={15} aria-hidden="true" /> {time}</p>}
                {venue && <p className={styles.venue}><MapPin size={15} aria-hidden="true" /> {venue}</p>}
                {details && <p className={styles.prose}>{details}</p>}
                {dressCode && <p className={styles.prose}><strong>Dress code</strong> {dressCode}</p>}
                {directions && <a className={layouts.ceremonyDirections} href={directions} target="_blank" rel="noreferrer">Google Maps directions</a>}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
