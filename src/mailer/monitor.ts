import 'dotenv/config';
import * as imaps from 'imap-simple';
import { simpleParser, ParsedMail } from 'mailparser';

export interface InboxEmail {
  uid: number;
  from: string;
  fromAddress: string;
  subject: string;
  date: string;
  body: string;
  isRead: boolean;
}

async function fetchUnread(): Promise<InboxEmail[]> {
  const config = {
    imap: {
      user: process.env.GMAIL_USER!,
      password: process.env.GMAIL_APP_PASSWORD!,
      host: 'imap.gmail.com',
      port: 993,
      tls: true,
      tlsOptions: { rejectUnauthorized: false },
      authTimeout: 10000,
    },
  };

  const connection = await imaps.connect(config);
  await connection.openBox('INBOX');

  const searchCriteria = ['UNSEEN'];
  const fetchOptions = {
    bodies: ['HEADER.FIELDS (FROM SUBJECT DATE)', 'TEXT', ''],
    markSeen: false,
    struct: true,
  };

  const messages = await connection.search(searchCriteria, fetchOptions);
  const emails: InboxEmail[] = [];

  for (const msg of messages) {
    const fullBody = msg.parts.find((p: { which: string }) => p.which === '');
    if (!fullBody) continue;

    const parsed: ParsedMail = await simpleParser(fullBody.body as string);

    const from = parsed.from?.text ?? '';
    const fromAddress = parsed.from?.value?.[0]?.address ?? '';
    const subject = parsed.subject ?? '';
    const date = parsed.date?.toISOString() ?? '';
    const body = typeof parsed.text === 'string' ? parsed.text : (typeof parsed.html === 'string' ? parsed.html : '');

    emails.push({
      uid: msg.attributes.uid,
      from,
      fromAddress,
      subject,
      date,
      body,
      isRead: false,
    });
  }

  await connection.end();
  return emails;
}

async function main() {
  console.log('[monitor] Connecting to Gmail IMAP...');
  const emails = await fetchUnread();

  if (!emails.length) {
    console.log('[monitor] No unread emails found.');
    console.log(JSON.stringify([], null, 2));
    return;
  }

  console.log(`[monitor] Found ${emails.length} unread email(s).\n`);
  console.log(JSON.stringify(emails, null, 2));
}

main().catch(err => {
  console.error('[monitor] Fatal:', err);
  process.exit(1);
});
