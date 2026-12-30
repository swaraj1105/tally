// Sends the API's emails through Gmail. It lives here because Render's free plan blocks email ports
// and Vercel does not. Only the API may call it, proving itself with the shared MAIL_SECRET.
import { createHash, timingSafeEqual } from "node:crypto";
import nodemailer from "nodemailer";

const digest = (s: string) => createHash("sha256").update(s).digest();

export async function POST(req: Request) {
  const { MAIL_SECRET, GMAIL_USER, GMAIL_APP_PASSWORD } = process.env;
  if (!MAIL_SECRET || !GMAIL_USER || !GMAIL_APP_PASSWORD) return new Response("Email is not set up.", { status: 503 });
  if (!timingSafeEqual(digest(req.headers.get("authorization") ?? ""), digest(`Bearer ${MAIL_SECRET}`))) {
    return new Response("Not allowed.", { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const { to, subject, text } = body ?? {};
  if (typeof to !== "string" || typeof subject !== "string" || typeof text !== "string") {
    return new Response("Bad request.", { status: 400 });
  }

  try {
    const gmail = nodemailer.createTransport({
      host: "smtp.gmail.com", port: 465, secure: true,
      // Google shows the app password in groups of four with spaces.
      auth: { user: GMAIL_USER, pass: GMAIL_APP_PASSWORD.replace(/\s/g, "") },
      connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 10000,
    });
    await gmail.sendMail({ from: { name: "Tally", address: GMAIL_USER }, to: { name: "", address: to }, subject, text });
  } catch (err) {
    // The text holds a live reset link, so only the reason for the failure is logged.
    console.error("Could not send email:", err instanceof Error ? err.message : err);
    return new Response("Could not send.", { status: 502 });
  }
  return new Response(null, { status: 204 });
}
