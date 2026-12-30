import styles from "./edit-own-button.module.css";

/**
 * Floats over a sample design: "Edit your own" opens the editor, or the website maker, in this design. `raised` leaves room for a
 * button of the page's own in that corner. A design that opens with a <dialog> covers it until the guest is in.
 */
export function EditOwnButton({ href, raised = false }: { href: string; raised?: boolean }) {
  // a plain link: the editor is a page of its own, without this page's scripts, music and styles
  return (
    <a href={href} className={`${styles.button} ${raised ? styles.raised : ""}`}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 20h9M16.4 3.6a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
      </svg>
      Edit your own
    </a>
  );
}
