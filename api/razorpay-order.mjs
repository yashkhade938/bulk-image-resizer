const RAZORPAY_KEY_ID = "rzp_test_SafeaC34LAxKgz";
const RAZORPAY_KEY_SECRET = "OIoiTaHKcUIFBf6j0rrNB0Ue";

export default async function handler(request, response) {
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    response.status(405).json({ error: "Method not allowed." });
    return;
  }

  try {
    const { amount = 2000, currency = "INR", receipt = `chai_${Date.now()}` } = request.body || {};
    const auth = Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString("base64");

    const razorpayResponse = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount,
        currency,
        receipt,
        payment_capture: 1,
        notes: {
          purpose: "chai_support",
        },
      }),
    });

    const payload = await razorpayResponse.json();
    if (!razorpayResponse.ok) {
      response.status(razorpayResponse.status).json({
        error: payload?.error?.description || "Razorpay order creation failed.",
      });
      return;
    }

    response.status(200).json(payload);
  } catch (error) {
    response.status(500).json({ error: error.message || "Could not create Razorpay order." });
  }
}
