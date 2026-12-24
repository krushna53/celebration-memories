import { WI } from "@/features/invite-studio/lib/routes.mjs";
import { PLANS } from "@/features/invite-studio/lib/plans";
export default function PlanNav({ tier, reels = false }) {
    return <nav className="plan-nav" aria-label="Invitation collections">
      <a href={reels ? `${WI}/reels` : `${WI}/cards`} aria-current={!tier ? "page" : undefined}>All collections</a>
      {PLANS.filter((p) => !reels || p.id !== "basic").map((p) => <a key={p.id} href={`${reels ? `${WI}/reels` : `${WI}/cards`}?tier=${p.id}`} aria-current={tier === p.id ? "page" : undefined}>{p.name}</a>)}
      {tier && tier !== "basic" && <a href={`${reels ? `${WI}/cards` : `${WI}/reels`}?tier=${tier}`}>{reels ? "View cards" : tier === "pro" ? "View wedding journeys" : "View reels"} →</a>}
    </nav>;
}
