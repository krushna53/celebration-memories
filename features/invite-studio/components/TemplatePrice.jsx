import { templatePrice } from "@/features/invite-studio/lib/plans";
export default function TemplatePrice({ template, reel = false }) {
    const { tier, amount } = templatePrice(template, reel);
    if (amount == null) return null;
    return <span className="template-price"><span className="template-tier">{tier}</span><span>Starting from <strong>₹{amount.toLocaleString("en-IN")}</strong></span></span>;
}
