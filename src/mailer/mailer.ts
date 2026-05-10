import nodemailer from "nodemailer";
import * as dotenv from "dotenv";

dotenv.config();

const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: process.env.GMAIL_USER,
    pass: process.env.GMAIL_APP_PASSWORD,
  },
});

export interface MailOptions {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export async function sendMail(options: MailOptions): Promise<void> {
  await transporter.sendMail({
    from: `Daycare Applications <${process.env.GMAIL_USER}>`,
    to: options.to,
    cc: [process.env.GMAIL_CC_FATHER!, process.env.GMAIL_CC_MOTHER!],
    subject: options.subject,
    text: options.text,
    html: options.html,
  });
}

export async function verifyConnection(): Promise<void> {
  await transporter.verify();
  console.log("Gmail SMTP connection verified ✓");
}
