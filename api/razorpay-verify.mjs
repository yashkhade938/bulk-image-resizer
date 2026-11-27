import crypto from "node:crypto";

const RAZORPAY_KEY_SECRET = "OIoiTaHKcUIFBf6j0rrNB0Ue";

export default async function handler(request, response) {
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    response.status(405).json({ error: "Method not allowed." });
    return;
  }

  try {
    const {
      razorpay_order_id: orderId,
      razorpay_payment_id: paymentId,
      razorpay_signature: signature,
    } = request.body || {};

    if (!orderId || !paymentId || !signature) {
      response.status(400).json({ error: "Missing Razorpay verification fields." });
      return;
    }

    const expectedSignature = crypto
      .createHmac("sha256", RAZORPAY_KEY_SECRET)
      .update(`${orderId}|${paymentId}`)
      .digest("hex");

    if (expectedSignature !== signature) {
      response.status(400).json({ error: "Invalid Razorpay signature." });
      return;
    }

    response.status(200).json({ verified: true });
  } catch (error) {
    response.status(500).json({ error: error.message || "Could not verify Razorpay payment." });
  }
}
