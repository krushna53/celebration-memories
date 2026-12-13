import { CalendarDays, MapPin } from "lucide-react";
import { safeWeddingUrl, type PreviewCeremony } from "@/lib/wedding-content";
import { WeddingImage } from "./wedding-image";
import styles from "./wedding.module.css";
import layouts from "./wedding-layouts.module.css";

export function WeddingEventTimeline({ schedule, title, themed }: {
  schedule: PreviewCeremony[]; title: string; themed: boolean;
}) {
  if (!schedule.length) return null;

  return (
    <section className={styles.schedule} id="ceremonies">
      <h2 className={themed ? layouts.sectionTitle : undefined}>{title}</h2>
      <ol className={styles.ceremonies}>
        {schedule.map(({ key, name, time, venue, details, dressCode, imageUrl, mapsUrl }) => {
          const image = safeWeddingUrl(imageUrl);
          const directions = safeWeddingUrl(mapsUrl, true);
          return (
            <li key={key} className={themed ? layouts.ceremony : undefined}>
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
