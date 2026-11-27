import nodemailer from "nodemailer";

/**
 * Checks if production email delivery credentials are configured.
 */
export function isEmailConfigured() {
  const hasResend = Boolean(process.env.RESEND_API_KEY);
  const hasSendGrid = Boolean(process.env.SENDGRID_API_KEY);
  const hasSmtp = Boolean(
    process.env.SMTP_HOST &&
    (process.env.SMTP_USER || process.env.SMTP_USERNAME) &&
    (process.env.SMTP_PASS || process.env.SMTP_PASSWORD)
  );

  return hasResend || hasSendGrid || hasSmtp;
}

/**
 * Gets human-readable missing configuration message.
 */
export function getMissingEmailConfigMessage() {
  return "Production email delivery service is not configured. Required environment variable: RESEND_API_KEY or (SMTP_HOST, SMTP_USER, SMTP_PASS).";
}

/**
 * Low-level email dispatcher that handles Resend, SendGrid, and SMTP with automatic domain fallbacks.
 */
export async function dispatchEmail({ toEmail, subject, textBody, htmlBody }) {
  if (!isEmailConfigured()) {
    const errorMsg = getMissingEmailConfigMessage();
    console.warn("[Email Dispatch Notice]:", errorMsg);
    return { success: false, reason: "not_configured" };
  }

  const fromAddress = process.env.EMAIL_FROM || process.env.RESEND_FROM || "YK Photo Resize <no-reply@ykphotoresize.in>";

  // 1. Resend API
  if (process.env.RESEND_API_KEY) {
    try {
      let activeFrom = fromAddress.includes("<") ? fromAddress : `YK Photo Resize <${fromAddress}>`;
      let resendRes = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          from: activeFrom,
          to: [toEmail],
          subject,
          html: htmlBody,
          text: textBody
        })
      });

      let data = await resendRes.json().catch(() => ({}));

      // If custom domain is not fully verified yet in Resend, fallback to onboarding@resend.dev
      if (!resendRes.ok && (data.message || "").toLowerCase().includes("domain is not verified")) {
        console.warn("[Resend Warning]: Custom domain unverified. Retrying with onboarding@resend.dev fallback...");
        activeFrom = "YK Photo Resize <onboarding@resend.dev>";
        resendRes = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${process.env.RESEND_API_KEY}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            from: activeFrom,
            to: [toEmail],
            subject,
            html: htmlBody,
            text: textBody
          })
        });
        data = await resendRes.json().catch(() => ({}));
      }

      if (!resendRes.ok) {
        throw new Error(data.message || data.error || `Resend API HTTP ${resendRes.status}`);
      }

      console.log(`[Email Dispatch Success]: Resend message sent ID: ${data.id} via ${activeFrom}`);
      return { success: true, messageId: data.id, provider: "resend", sender: activeFrom };
    } catch (err) {
      console.error("[Email Provider Error - Resend]:", err.message);
      throw new Error(`Resend email delivery failed: ${err.message}`);
    }
  }

  // 2. SendGrid API
  if (process.env.SENDGRID_API_KEY) {
    try {
      const sgRes = await fetch("https://api.sendgrid.com/v3/mail/send", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${process.env.SENDGRID_API_KEY}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          personalizations: [{ to: [{ email: toEmail }] }],
          from: { email: fromAddress.match(/<([^>]+)>/)?.[1] || fromAddress, name: "YK Photo Resize" },
          subject,
          content: [
            { type: "text/plain", value: textBody },
            { type: "text/html", value: htmlBody }
          ]
        })
      });

      if (!sgRes.ok) {
        const errorText = await sgRes.text();
        throw new Error(`SendGrid API error HTTP ${sgRes.status}: ${errorText}`);
      }
      return { success: true, provider: "sendgrid" };
    } catch (err) {
      console.error("[Email Provider Error - SendGrid]:", err.message);
      throw new Error(`SendGrid delivery failed: ${err.message}`);
    }
  }

  // 3. SMTP Transport
  const smtpHost = process.env.SMTP_HOST;
  const smtpPort = parseInt(process.env.SMTP_PORT || "587", 10);
  const smtpUser = process.env.SMTP_USER || process.env.SMTP_USERNAME;
  const smtpPass = process.env.SMTP_PASS || process.env.SMTP_PASSWORD;

  try {
    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465,
      auth: { user: smtpUser, pass: smtpPass },
      tls: { rejectUnauthorized: process.env.NODE_ENV === "production" }
    });

    const info = await transporter.sendMail({
      from: fromAddress,
      to: toEmail,
      subject,
      text: textBody,
      html: htmlBody
    });

    return { success: true, messageId: info.messageId, provider: "smtp" };
  } catch (err) {
    console.error("[Email Provider Error - SMTP]:", err.message);
    throw new Error(`SMTP delivery failed: ${err.message}`);
  }
}

// ================================================================
// AUTOMATION 1: Welcome & Onboarding Email (Sent on Website Sign Up)
// ================================================================
export async function sendWelcomeEmail({ toEmail, name, origin }) {
  const baseUrl = origin || process.env.APP_BASE_URL || "https://ykphotoresize.in";
  const displayName = name || toEmail.split("@")[0];
  const subject = "Welcome to YK Photo Resize — Your Digital Image Archive";

  const textBody = `Hello ${displayName},\n\nWelcome to YK Photo Resize! Your account is active and ready for high-performance batch image processing.\n\nGet started in the Workstation:\n${baseUrl}/workspace\n\nFeatures available to you:\n- High-Speed Batch Resizing & Format Conversion (JPG, PNG, WebP)\n- Photo Matcher: Instant pairwise image matching\n- Large-Batch Engine: Process hundreds of images in seconds\n\nNeed help or have questions? Visit ${baseUrl}/faq\n\nYK Photo Resize`;

  const htmlBody = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>${subject}</title>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #0d1516; color: #dce4e5; margin: 0; padding: 24px; }
        .container { max-width: 580px; margin: 0 auto; background-color: #151d1e; border: 1px solid #3b494c; border-radius: 16px; padding: 36px; box-shadow: 0 20px 40px rgba(0,0,0,0.5); }
        .logo { font-size: 22px; font-weight: 800; color: #00e5ff; letter-spacing: 1px; text-transform: uppercase; margin-bottom: 24px; }
        h1 { color: #ffffff; font-size: 24px; font-weight: 700; margin-top: 0; margin-bottom: 16px; line-height: 1.3; }
        p { color: #bac9cc; font-size: 15px; line-height: 1.6; margin-bottom: 20px; }
        .feature-card { background-color: #080f11; border: 1px solid #233134; border-radius: 12px; padding: 18px; margin: 20px 0; }
        .feature-title { color: #00e5ff; font-size: 14px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px; }
        .feature-desc { color: #849396; font-size: 13px; line-height: 1.5; margin: 0; }
        .btn-wrapper { margin: 32px 0 24px; text-align: center; }
        .btn { display: inline-block; background-color: #00e5ff; color: #000000; font-weight: 700; font-size: 14px; text-decoration: none; padding: 14px 32px; border-radius: 10px; text-transform: uppercase; letter-spacing: 0.5px; text-align: center; box-shadow: 0 0 20px rgba(0,229,255,0.3); }
        .footer { font-size: 12px; color: #849396; border-top: 1px solid #3b494c; padding-top: 20px; margin-top: 28px; text-align: center; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="logo">YK Photo Resize</div>
        <h1>Welcome, ${escapeHtml(displayName)}!</h1>
        <p>Your account is activated. Experience browser-accelerated, high-performance batch image processing engineered for precision curation.</p>
        
        <div class="feature-card">
          <div class="feature-title">🚀 Batch Workstation</div>
          <p class="feature-desc">Drag and drop entire folders, resize thousands of images with custom aspect ratios, and export optimized ZIP archives instantly.</p>
        </div>

        <div class="feature-card">
          <div class="feature-title">🔍 Photo Matcher</div>
          <p class="feature-desc">Pair and synchronize photo collections side-by-side with automatic aspect ratio inspection.</p>
        </div>

        <div class="btn-wrapper">
          <a href="${baseUrl}/workspace" class="btn" target="_blank">Open Workstation →</a>
        </div>

        <div class="footer">
          YK Photo Resize • Designed for Visual Precision<br>
          <a href="${baseUrl}/faq" style="color: #00e5ff; text-decoration: none;">FAQ & Support</a>
        </div>
      </div>
    </body>
    </html>
  `;

  return dispatchEmail({ toEmail, subject, textBody, htmlBody });
}

// ================================================================
// AUTOMATION 2: Password Reset Recovery Email
// ================================================================
export async function sendPasswordResetEmail({ toEmail, resetTokenId, origin, system = "admin" }) {
  const baseUrl = origin || process.env.APP_BASE_URL || "https://ykphotoresize.in";
  const isAdmin = system === "admin";
  const resetUrl = isAdmin
    ? `${baseUrl}/admin/reset-password?token=${encodeURIComponent(resetTokenId)}`
    : `${baseUrl}/reset-password?token=${encodeURIComponent(resetTokenId)}`;
  const subject = isAdmin ? "Reset your YK Photo Resize Admin password" : "Reset your YK Photo Resize password";

  const textBody = `Hello,\n\nWe received a request to reset your YK Photo Resize ${isAdmin ? "Admin " : ""}password.\n\nReset your password using the link below:\n${resetUrl}\n\nThis password reset link expires in 15 minutes.\n\nIf you did not request this password reset, you can safely ignore this email.\n\nYK Photo Resize`;

  const htmlBody = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>${subject}</title>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #0d1516; color: #dce4e5; margin: 0; padding: 24px; }
        .container { max-width: 560px; margin: 0 auto; background-color: #151d1e; border: 1px solid #3b494c; border-radius: 16px; padding: 32px; box-shadow: 0 20px 40px rgba(0,0,0,0.5); }
        .logo { font-size: 20px; font-weight: bold; color: #00e5ff; letter-spacing: 1px; text-transform: uppercase; margin-bottom: 24px; }
        h1 { color: #ffffff; font-size: 22px; font-weight: 700; margin-top: 0; margin-bottom: 16px; }
        p { color: #bac9cc; font-size: 15px; line-height: 1.6; margin-bottom: 20px; }
        .btn-wrapper { margin: 28px 0; text-align: center; }
        .btn { display: inline-block; background-color: #00e5ff; color: #000000; font-weight: 700; font-size: 14px; text-decoration: none; padding: 14px 28px; border-radius: 8px; text-transform: uppercase; letter-spacing: 0.5px; text-align: center; box-shadow: 0 0 15px rgba(0,229,255,0.25); }
        .footer { font-size: 12px; color: #849396; border-top: 1px solid #3b494c; padding-top: 20px; margin-top: 24px; }
        .link { color: #00e5ff; word-break: break-all; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="logo">YK Photo Resize</div>
        <h1>Reset your password</h1>
        <p>Hello,</p>
        <p>We received a request to reset your YK Photo Resize ${isAdmin ? "Admin " : ""}password.</p>
        <div class="btn-wrapper">
          <a href="${resetUrl}" class="btn" target="_blank">Reset Password</a>
        </div>
        <p>Or copy and paste this link into your browser:<br><a href="${resetUrl}" class="link">${resetUrl}</a></p>
        <p>This password reset link expires in 15 minutes.</p>
        <p>If you did not request this password reset, you can safely ignore this email.</p>
        <div class="footer">
          YK Photo Resize ${isAdmin ? "Admin System" : "Curation Services"}
        </div>
      </div>
    </body>
    </html>
  `;

  return dispatchEmail({ toEmail, subject, textBody, htmlBody });
}

// ================================================================
// AUTOMATION 3: Security Alert Notification Email
// ================================================================
export async function sendSecurityAlertEmail({ toEmail, name, action, ip, time, origin }) {
  const baseUrl = origin || process.env.APP_BASE_URL || "https://ykphotoresize.in";
  const displayName = name || toEmail.split("@")[0];
  const formattedTime = time || new Date().toUTCString();
  const subject = `Security Notice: ${action} on your YK Photo Resize account`;

  const textBody = `Hello ${displayName},\n\nA security event was recorded on your account:\n\nAction: ${action}\nTime: ${formattedTime}\nIP Address: ${ip || "Unknown"}\n\nIf you performed this action, no further steps are needed. If you did not make this change, please reset your password immediately at ${baseUrl}/forgot-password\n\nYK Photo Resize Security`;

  const htmlBody = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>${subject}</title>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #0d1516; color: #dce4e5; margin: 0; padding: 24px; }
        .container { max-width: 560px; margin: 0 auto; background-color: #151d1e; border: 1px solid #3b494c; border-radius: 16px; padding: 32px; }
        .logo { font-size: 20px; font-weight: bold; color: #00e5ff; letter-spacing: 1px; text-transform: uppercase; margin-bottom: 20px; }
        h1 { color: #f59e0b; font-size: 20px; font-weight: 700; margin-top: 0; }
        p { color: #bac9cc; font-size: 14px; line-height: 1.6; }
        .info-box { background-color: #080f11; border: 1px solid #3b494c; border-radius: 10px; padding: 16px; margin: 20px 0; font-family: monospace; font-size: 13px; color: #dce4e5; }
        .footer { font-size: 12px; color: #849396; border-top: 1px solid #3b494c; padding-top: 20px; margin-top: 24px; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="logo">YK Photo Resize</div>
        <h1>Security Notice</h1>
        <p>Hello ${escapeHtml(displayName)},</p>
        <p>We detected the following activity on your account:</p>
        <div class="info-box">
          <strong>Event:</strong> ${escapeHtml(action)}<br>
          <strong>Timestamp:</strong> ${escapeHtml(formattedTime)}<br>
          <strong>IP Address:</strong> ${escapeHtml(ip || "Recorded")}
        </div>
        <p>If you performed this action, you can safely disregard this message. If you did not authorize this, please reset your password immediately.</p>
        <div class="footer">
          YK Photo Resize Security Team • <a href="${baseUrl}/forgot-password" style="color: #00e5ff;">Account Recovery</a>
        </div>
      </div>
    </body>
    </html>
  `;

  return dispatchEmail({ toEmail, subject, textBody, htmlBody });
}

// ================================================================
// AUTOMATION 4: Batch Export Summary Receipt
// ================================================================
export async function sendBatchExportSummaryEmail({ toEmail, name, batchSummary, origin }) {
  const baseUrl = origin || process.env.APP_BASE_URL || "https://ykphotoresize.in";
  const displayName = name || toEmail.split("@")[0];
  const { fileCount, originalSize, compressedSize, savingsPercent, presetName } = batchSummary || {};
  const subject = `Your batch processing summary (${fileCount || 0} images) — YK Photo Resize`;

  const textBody = `Hello ${displayName},\n\nYour image batch has finished processing:\n- Total Files: ${fileCount || 0}\n- Original Size: ${originalSize || "N/A"}\n- Output Size: ${compressedSize || "N/A"}\n- Savings: ${savingsPercent || "0%"}\n- Preset: ${presetName || "Standard"}\n\nAccess your workspace: ${baseUrl}/workspace\n\nYK Photo Resize`;

  const htmlBody = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>${subject}</title>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #0d1516; color: #dce4e5; margin: 0; padding: 24px; }
        .container { max-width: 560px; margin: 0 auto; background-color: #151d1e; border: 1px solid #3b494c; border-radius: 16px; padding: 32px; }
        .logo { font-size: 20px; font-weight: bold; color: #00e5ff; letter-spacing: 1px; text-transform: uppercase; margin-bottom: 20px; }
        h1 { color: #10b981; font-size: 22px; font-weight: 700; margin-top: 0; }
        p { color: #bac9cc; font-size: 14px; line-height: 1.6; }
        .metrics-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin: 20px 0; }
        .metric-card { background-color: #080f11; border: 1px solid #233134; border-radius: 10px; padding: 14px; text-align: center; }
        .metric-value { font-size: 20px; font-weight: 800; color: #00e5ff; font-family: monospace; }
        .metric-label { font-size: 11px; color: #849396; text-transform: uppercase; letter-spacing: 0.5px; margin-top: 4px; }
        .footer { font-size: 12px; color: #849396; border-top: 1px solid #3b494c; padding-top: 20px; margin-top: 24px; text-align: center; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="logo">YK Photo Resize</div>
        <h1>Batch Processing Completed</h1>
        <p>Hello ${escapeHtml(displayName)}, here is the performance summary for your latest image batch export:</p>
        
        <div class="metrics-grid">
          <div class="metric-card">
            <div class="metric-value">${escapeHtml(String(fileCount || 0))}</div>
            <div class="metric-label">Files Processed</div>
          </div>
          <div class="metric-card">
            <div class="metric-value">${escapeHtml(String(savingsPercent || "0%"))}</div>
            <div class="metric-label">Compression Savings</div>
          </div>
        </div>

        <p style="font-size: 13px; color: #849396;">Original: <strong>${escapeHtml(String(originalSize || "0 B"))}</strong> • Optimized: <strong>${escapeHtml(String(compressedSize || "0 B"))}</strong></p>

        <div style="text-align: center; margin: 24px 0;">
          <a href="${baseUrl}/workspace" style="display: inline-block; background-color: #00e5ff; color: #000; font-weight: 700; font-size: 13px; text-decoration: none; padding: 12px 24px; border-radius: 8px; text-transform: uppercase;">Return to Workstation</a>
        </div>

        <div class="footer">
          YK Photo Resize • High-Performance Batch Optimization
        </div>
      </div>
    </body>
    </html>
  `;

  return dispatchEmail({ toEmail, subject, textBody, htmlBody });
}

// ================================================================
// AUTOMATION 5: Support & Feedback Confirmation Auto-Reply
// ================================================================
export async function sendContactConfirmationEmail({ toEmail, name, messageSubject, origin }) {
  const baseUrl = origin || process.env.APP_BASE_URL || "https://ykphotoresize.in";
  const displayName = name || toEmail.split("@")[0];
  const subject = `We received your message — YK Photo Resize Support`;

  const textBody = `Hello ${displayName},\n\nThank you for reaching out to YK Photo Resize. We have received your inquiry regarding "${messageSubject || "Support"}".\n\nOur team is reviewing your message and will respond promptly.\n\nYK Photo Resize Support\n${baseUrl}`;

  const htmlBody = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>${subject}</title>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #0d1516; color: #dce4e5; margin: 0; padding: 24px; }
        .container { max-width: 560px; margin: 0 auto; background-color: #151d1e; border: 1px solid #3b494c; border-radius: 16px; padding: 32px; }
        .logo { font-size: 20px; font-weight: bold; color: #00e5ff; letter-spacing: 1px; text-transform: uppercase; margin-bottom: 20px; }
        h1 { color: #ffffff; font-size: 22px; font-weight: 700; margin-top: 0; }
        p { color: #bac9cc; font-size: 14px; line-height: 1.6; }
        .footer { font-size: 12px; color: #849396; border-top: 1px solid #3b494c; padding-top: 20px; margin-top: 24px; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="logo">YK Photo Resize</div>
        <h1>Message Received</h1>
        <p>Hello ${escapeHtml(displayName)},</p>
        <p>Thank you for reaching out to YK Photo Resize. We have received your message regarding <strong>"${escapeHtml(messageSubject || "Support Request")}"</strong>.</p>
        <p>Our team is reviewing your correspondence and will get back to you shortly.</p>
        <div class="footer">
          YK Photo Resize Support • <a href="${baseUrl}" style="color: #00e5ff;">Visit Website</a>
        </div>
      </div>
    </body>
    </html>
  `;

  return dispatchEmail({ toEmail, subject, textBody, htmlBody });
}

function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
