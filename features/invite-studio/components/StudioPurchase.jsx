"use client";
import { useEffect, useRef, useState } from "react";

// Pay to download in the card and reel makers. A paid design stays unlocked on this browser for 30 days, edits
// included; whether it is paid is always asked from the server (/api/studio-orders), which asks Cashfree.
const ORDERS_KEY = "em-studio-orders-v1";
const SDK = "https://sdk.cashfree.com/js/v3/cashfree.js";
const keyOf = (p) => [p.maker, p.format, p.design, p.kind || ""].join("|");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
function readOrders() {
    try {
        const list = JSON.parse(localStorage.getItem(ORDERS_KEY) ?? "[]");
        return Array.isArray(list) ? list.filter((o) => o && typeof o.id === "string" && typeof o.key === "string") : [];
    }
    catch { return []; }
}
function writeOrders(list) {
    try { localStorage.setItem(ORDERS_KEY, JSON.stringify(list.slice(0, 30))); }
    catch { /* storage blocked: the unlock lasts until the page is closed */ }
}
const remember = (id, key) => writeOrders([{ id, key }, ...readOrders().filter((o) => o.id !== id)]);
const forget = (id) => writeOrders(readOrders().filter((o) => o.id !== id));
/** The order as the server sees it; null when it cannot be reached. A 404 counts as closed. */
async function fetchOrder(id) {
    try {
        const r = await fetch(`/api/studio-orders/${encodeURIComponent(id)}`, { cache: "no-store" });
        if (r.status === 404) return { status: "closed" };
        return r.ok ? await r.json() : null;
    }
    catch { return null; }
}
let sdkLoading = null;
function loadCashfree() {
    if (window.Cashfree) return Promise.resolve(window.Cashfree);
    sdkLoading ??= new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = SDK;
        s.onload = () => (window.Cashfree ? resolve(window.Cashfree) : reject(new Error()));
        s.onerror = () => { s.remove(); reject(new Error()); };
        document.head.appendChild(s);
    }).catch(() => { sdkLoading = null; throw new Error("The payment window could not load. Check your connection and try again."); });
    return sdkLoading;
}

/**
 * product: { maker: "card" | "reel", format: "card" | "video", design, kind }, amount in rupees.
 * onReturn(product): the buyer came back from Cashfree's own page (?order=…) with a paid order.
 * Returns { paid, paidUntil, busy, message, buy(run), dialog }: buy() runs `run` at once when the design is paid,
 * else opens the payment and runs it afterwards. Render `dialog` somewhere on the page.
 */
export default function useStudioPurchase(product, amount, onReturn) {
    const key = keyOf(product);
    const [unlocked, setUnlocked] = useState({}); // key → paid until
    const [open, setOpen] = useState(false);
    const [phone, setPhone] = useState("");
    const [busy, setBusy] = useState("");
    const [message, setMessage] = useState("");
    const [now, setNow] = useState(0);
    const dialogRef = useRef(null);
    const runRef = useRef(null);
    const returnRef = useRef(onReturn);
    returnRef.current = onReturn;
    const paidUntil = unlocked[key] ?? 0;
    const paid = paidUntil > now;
    const unlock = (order) => { setNow(Date.now()); setUnlocked((u) => ({ ...u, [keyOf(order.product)]: order.paidUntil })); };

    // back from Cashfree's own page (phones that cannot show the payment window inside this page)
    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const id = params.get("order");
        if (!id) return;
        params.delete("order");
        const rest = params.toString();
        window.history.replaceState(null, "", window.location.pathname + (rest ? `?${rest}` : ""));
        void (async () => {
            const order = await settle(id);
            if (order?.status !== "paid") return setMessage(order?.status === "closed" ? "The payment was not completed." : "Your payment is still being confirmed. Press Pay again in a minute; a payment already made is not charged twice.");
            remember(id, keyOf(order.product));
            unlock(order);
            returnRef.current?.(order.product);
            setMessage("Payment received. Your download is ready.");
        })();
    }, []);

    // designs bought earlier on this browser
    useEffect(() => {
        let alive = true;
        void (async () => {
            for (const o of readOrders().filter((x) => x.key === key).slice(0, 3)) {
                const order = await fetchOrder(o.id);
                if (!alive) return;
                if (order?.status === "closed") forget(o.id);
                if (order?.status === "paid") { unlock(order); return; }
            }
        })();
        return () => { alive = false; };
    }, [key]);

    useEffect(() => {
        const d = dialogRef.current;
        if (open && d && !d.open) d.showModal();
        if (!open && d?.open) d.close();
    }, [open]);

    /** Cashfree can take a few seconds to mark an order paid. */
    async function settle(id) {
        let order = null;
        for (let i = 0; i < 6; i++) {
            order = await fetchOrder(id) ?? order;
            if (order && order.status !== "pending") return order;
            await wait(2000);
        }
        return order;
    }

    function buy(run) {
        if (busy) return;
        setMessage("");
        if (paidUntil > Date.now()) return void run();
        runRef.current = run;
        setOpen(true);
        loadCashfree().catch(() => undefined); // ready by the time the number is typed
    }

    async function pay(event) {
        event.preventDefault();
        if (busy) return;
        setMessage("");
        setBusy("Opening payment…");
        const done = (order) => { unlock(order); setOpen(false); setBusy(""); setMessage("Payment received. Your download has started."); runRef.current?.(); };
        try {
            const Cashfree = await loadCashfree();
            // an earlier try for this design: already paid, or still open, is never charged a second time
            let session = null;
            for (const o of readOrders().filter((x) => x.key === key).slice(0, 3)) {
                const order = await fetchOrder(o.id);
                if (!order) throw new Error("Could not check your earlier payment. Try again in a moment.");
                if (order.status === "paid") return done(order);
                if (order.status === "closed") forget(o.id);
                else if (order.sessionId && order.amount === amount) { session = { id: o.id, sessionId: order.sessionId, mode: order.mode }; break; }
            }
            if (!session) {
                const r = await fetch("/api/studio-orders", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...product, phone }) });
                const data = await r.json().catch(() => ({}));
                if (!r.ok || !data.sessionId) throw new Error(data.error || "Could not open the payment. Please try again.");
                session = data;
                remember(data.id, key);
            }
            // Cashfree's window must not sit under this dialog, which would block it
            setOpen(false);
            setBusy("Waiting for your payment…");
            const result = await Cashfree({ mode: session.mode }).checkout({ paymentSessionId: session.sessionId, redirectTarget: "_modal" });
            if (result?.redirect) return; // the browser is leaving for Cashfree's page and comes back with ?order=
            setBusy("Checking your payment…");
            const order = result?.error ? await fetchOrder(session.id) : await settle(session.id);
            if (order?.status === "paid") return done(order);
            setMessage(result?.error ? "The payment was not completed. You have not been given a download yet; press Pay to try again."
                : "Your payment is still being confirmed. Press Pay again in a minute; a payment already made is not charged twice.");
        }
        catch (e) { setMessage(e.message || "Could not open the payment. Please try again."); }
        setBusy("");
    }

    const dialog = <dialog ref={dialogRef} className="ai-cost-dialog pay-dialog" aria-labelledby="pay-title" onCancel={(e) => { e.preventDefault(); if (!busy) setOpen(false); }}>
      <form onSubmit={pay}>
        <p className="eyebrow">PAY AND DOWNLOAD</p>
        <h2 id="pay-title">₹{amount.toLocaleString("en-IN")}</h2>
        <p>One payment for this design. You can edit it and download it again on this device for 30 days, without the watermark.</p>
        <label className="field">MOBILE NUMBER<input type="tel" required autoComplete="tel" inputMode="tel" maxLength={20} placeholder="98765 43210" value={phone} onChange={(e) => setPhone(e.target.value)}/></label>
        <p className="hint small">Cashfree, our payment partner, needs it for the payment.</p>
        {message && <p role="alert" className="error">{message}</p>}
        <div className="ai-cost-actions"><button type="button" disabled={!!busy} onClick={() => setOpen(false)}>Cancel</button><button type="submit" className="primary" disabled={!!busy}>{busy || `Pay ₹${amount.toLocaleString("en-IN")}`}</button></div>
      </form>
    </dialog>;
    return { paid, paidUntil, busy, message: open ? "" : message, buy, dialog };
}

/** Under the download buttons: what the plan gives, or how long the paid design stays unlocked, plus any payment news. */
export function PurchaseNote({ purchase, children }) {
    return <>
      <p className="pay-download-note">{purchase.paid ? `Paid · download again until ${new Date(purchase.paidUntil).toLocaleDateString("en-IN", { day: "numeric", month: "long" })}` : children}</p>
      {(purchase.busy || purchase.message) && <p className="pay-download-note" role="status">{purchase.busy || purchase.message}</p>}
    </>;
}
