import app from "../backend/src/server.js";

export default function handler(req, res) {
  try {
    return app(req, res);
  } catch (err) {
    console.error("Vercel Serverless Function Error:", err);
    return res.status(500).json({ error: "Serverless function error: " + err.message });
  }
}
