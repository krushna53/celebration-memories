import { NextResponse } from "next/server";
import { verifyCashfreeWebhook } from "@/lib/cashfree";
import { localOrderId } from "@/lib/event-plans";
import { MAILER_ORDER_PREFIX, reconcileMailerOrder } from "@/services/mailer/plan-orders";
import { AUTOPAY_PREFIX, reconcileAutopay } from "@/services/mailer/plan-autopay";
import { reconcilePlanOrder } from "@/services/plan-orders";
import { CONSULTATION_ORDER_PREFIX, reconcileConsultation } from "@/services/consultations";
import { reconcileWeddingPublication, weddingOrderPrefix } from "@/services/wedding-publication-orders";
export const runtime = "nodejs";
export async function POST(request: Request) {
 if (Number(request.headers.get("content-length")) > 100_000) return new Response("Too large",{status:413});
 const raw=await request.text();
 if(raw.length>100_000) return new Response("Too large",{status:413});
 try {
  if(!await verifyCashfreeWebhook(raw,request.headers.get("x-webhook-timestamp"),request.headers.get("x-webhook-signature"))) return new Response("Invalid signature",{status:401});
  let payload;
  try {payload=JSON.parse(raw);} catch {return new Response("Invalid JSON",{status:400});}
  // Automatic payments: the ID's place differs between Cashfree's subscription events.
  const subscriptionId = payload?.data?.subscription_id ?? payload?.data?.subscription_details?.subscription_id;
  if (typeof subscriptionId === "string" && subscriptionId.startsWith(AUTOPAY_PREFIX)) {
   await reconcileAutopay(subscriptionId.slice(AUTOPAY_PREFIX.length));
   return NextResponse.json({received:true});
  }
  const remoteId = payload?.data?.order?.order_id;
  if (typeof remoteId === "string" && remoteId.startsWith(weddingOrderPrefix)) {
   await reconcileWeddingPublication(remoteId.slice(weddingOrderPrefix.length));
   return NextResponse.json({received:true});
  }
  if (typeof remoteId === "string" && remoteId.startsWith(MAILER_ORDER_PREFIX)) {
   await reconcileMailerOrder(remoteId.slice(MAILER_ORDER_PREFIX.length));
   return NextResponse.json({received:true});
  }
  if (typeof remoteId === "string" && remoteId.startsWith(CONSULTATION_ORDER_PREFIX)) {
   await reconcileConsultation(remoteId.slice(CONSULTATION_ORDER_PREFIX.length));
   return NextResponse.json({received:true});
  }
  const id=typeof remoteId === "string" ? localOrderId(remoteId) : null;
  if(!id) return NextResponse.json({received:true});
  // A fresh provider lookup is authoritative for success, failure and retries.
  await reconcilePlanOrder(id);
  return NextResponse.json({received:true});
 } catch { return new Response("Payment verification temporarily unavailable",{status:503}); }
}
