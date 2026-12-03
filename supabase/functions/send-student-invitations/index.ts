import { createClient } from 'jsr:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

interface PreparedItem {
  delivery_id: string;
  token_id: string;
  student_identity_id: string;
  student_number: string;
  student_name: string;
  recipient_email: string;
  registration_code: string;
  expires_at: string;
  expiry_hours: number;
}

interface PreparedPayload {
  class: {
    id: string;
    class_code: string;
    class_name: string;
    programme: string;
    faculty: string;
    academic_level: number;
    semester: number;
    academic_year: string;
  };
  supervisor: {
    full_name: string;
    email: string;
  };
  skipped: number;
  rate_limited: number;
  items: PreparedItem[];
}

function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildRegistrationEmail(params: {
  item: PreparedItem;
  classInfo: PreparedPayload['class'];
  supervisor: PreparedPayload['supervisor'];
  appOrigin: string;
}): { subject: string; html: string; text: string } {
  const { item, classInfo, supervisor, appOrigin } = params;
  const cleanOrigin = appOrigin.replace(/\/+$/, '');
  const activationUrl = `${cleanOrigin}/register?student_id=${encodeURIComponent(
    item.student_number
  )}&email=${encodeURIComponent(item.recipient_email)}`;
  const formattedExpiry = new Date(item.expires_at).toLocaleString('en-GB', {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone: 'UTC',
  }) + ' UTC';

  const subject = `Digital LEAP Account Activation — ${classInfo.class_code} (${item.student_number})`;

  const text = [
    'LIMKOKWING UNIVERSITY OF CREATIVE TECHNOLOGY — SIERRA LEONE CAMPUS',
    'Digital LEAP Internship Management System',
    '',
    `Dear ${item.student_name},`,
    '',
    `You have been enrolled in ${classInfo.class_name} (${classInfo.class_code}) for Academic Year ${classInfo.academic_year}.`,
    'Use the personal single-use registration code below to activate your Digital LEAP student portal account:',
    '',
    `Student ID: ${item.student_number}`,
    `Approved Personal Email: ${item.recipient_email}`,
    `Registration Code: ${item.registration_code}`,
    `Expires: ${formattedExpiry} (${item.expiry_hours} hours)`,
    '',
    'Registration Instructions:',
    `1. Open the Account Activation page: ${activationUrl}`,
    `2. Enter your Student ID (${item.student_number}), Personal Email (${item.recipient_email}), and Registration Code.`,
    '3. Create a strong password (at least 8 characters) and accept the platform terms.',
    '4. Click the email ownership verification link sent to your personal inbox before signing in.',
    '',
    `Need help? Contact your Class Supervisor: ${supervisor.full_name} (${supervisor.email}).`,
    'For your security, never share this single-use code. No passwords or transcript records are included in this email.',
  ].join('\n');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f1f5f9;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #cbd5e1;">
          <!-- Institutional Header -->
          <tr>
            <td style="background:linear-gradient(135deg,#00182b 0%,#002B49 70%,#0f766e 100%);padding:28px 32px;border-bottom:4px solid #14b8a6;">
              <p style="margin:0 0 6px 0;font-size:11px;font-weight:700;letter-spacing:1.4px;text-transform:uppercase;color:#5eead4;">
                Limkokwing University of Creative Technology · Sierra Leone
              </p>
              <h1 style="margin:0;font-size:22px;line-height:1.25;font-weight:800;color:#ffffff;">
                Digital LEAP Student Account Activation
              </h1>
            </td>
          </tr>

          <!-- Greeting & Context -->
          <tr>
            <td style="padding:28px 32px 12px 32px;">
              <p style="margin:0 0 14px 0;font-size:15px;line-height:1.6;color:#0f172a;">
                Dear <strong>${escapeHtml(item.student_name)}</strong>,
              </p>
              <p style="margin:0 0 16px 0;font-size:14px;line-height:1.65;color:#334155;">
                Your Academic Supervisor has verified your enrolment in
                <strong>${escapeHtml(classInfo.class_name)}</strong>
                (<span style="font-family:monospace;">${escapeHtml(classInfo.class_code)}</span>, Academic Year ${escapeHtml(classInfo.academic_year)}).
                Activate your Digital LEAP portal account using your personal email and the single-use registration code below.
              </p>
            </td>
          </tr>

          <!-- Registration Code Box -->
          <tr>
            <td style="padding:0 32px 20px 32px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f0fdfa;border:2px solid #0d9488;border-radius:10px;">
                <tr>
                  <td style="padding:20px 24px;text-align:center;">
                    <p style="margin:0 0 8px 0;font-size:11px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:#0f766e;">
                      Single-Use Registration Code
                    </p>
                    <p style="margin:0 0 10px 0;font-family:'Courier New',Courier,monospace;font-size:26px;font-weight:800;letter-spacing:2px;color:#002B49;">
                      ${escapeHtml(item.registration_code)}
                    </p>
                    <p style="margin:0;font-size:12px;color:#475569;">
                      Expires on <strong>${escapeHtml(formattedExpiry)}</strong> (${item.expiry_hours} hours)
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Identity Summary -->
          <tr>
            <td style="padding:0 32px 22px 32px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:13px;">
                <tr>
                  <td style="padding:10px 16px;color:#64748b;border-bottom:1px solid #e2e8f0;width:40%;">Student ID</td>
                  <td style="padding:10px 16px;font-family:monospace;font-weight:700;color:#002B49;border-bottom:1px solid #e2e8f0;">${escapeHtml(item.student_number)}</td>
                </tr>
                <tr>
                  <td style="padding:10px 16px;color:#64748b;border-bottom:1px solid #e2e8f0;">Approved Personal Email</td>
                  <td style="padding:10px 16px;font-weight:600;color:#0f172a;border-bottom:1px solid #e2e8f0;">${escapeHtml(item.recipient_email)}</td>
                </tr>
                <tr>
                  <td style="padding:10px 16px;color:#64748b;">Programme &amp; Class</td>
                  <td style="padding:10px 16px;color:#0f172a;">${escapeHtml(classInfo.programme)} (${escapeHtml(classInfo.class_code)})</td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- CTA Button -->
          <tr>
            <td align="center" style="padding:4px 32px 24px 32px;">
              <a href="${escapeHtml(activationUrl)}"
                 style="display:inline-block;background-color:#002B49;color:#ffffff;text-decoration:none;font-size:14px;font-weight:700;padding:13px 28px;border-radius:8px;border-bottom:3px solid #14b8a6;">
                Activate Student Account
              </a>
            </td>
          </tr>

          <!-- Step-by-Step Instructions -->
          <tr>
            <td style="padding:0 32px 22px 32px;">
              <p style="margin:0 0 8px 0;font-size:13px;font-weight:700;color:#002B49;">
                Registration Instructions
              </p>
              <ol style="margin:0;padding-left:18px;font-size:13px;line-height:1.65;color:#334155;">
                <li>Click <strong>Activate Student Account</strong> above or open <span style="font-family:monospace;font-size:12px;">${escapeHtml(activationUrl)}</span>.</li>
                <li>Confirm your <strong>Student ID</strong>, approved <strong>Personal Email</strong>, and enter your <strong>Registration Code</strong>.</li>
                <li>Choose a password (minimum 8 characters) and accept the Digital LEAP terms.</li>
                <li>Open the email ownership confirmation link sent to your inbox before signing in.</li>
              </ol>
            </td>
          </tr>

          <!-- Supervisor Contact & Security Notice -->
          <tr>
            <td style="background-color:#f8fafc;padding:18px 32px;border-top:1px solid #e2e8f0;font-size:12px;line-height:1.6;color:#475569;">
              <p style="margin:0 0 6px 0;">
                <strong>Class Supervisor Support:</strong> If you notice an error in your Student ID, name, or personal email, contact
                <strong>${escapeHtml(supervisor.full_name)}</strong> (${escapeHtml(supervisor.email)}) to request a correction or new code.
              </p>
              <p style="margin:0;color:#64748b;">
                Security notice: This registration code is single-use and valid only for the Student ID and email listed above.
                Your official class enrolment metadata populates automatically upon activation.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, html, text };
}

async function sendViaResend(params: {
  apiKey: string;
  from: string;
  to: string;
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
}): Promise<{ ok: boolean; provider: string; messageId?: string; error?: string }> {
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: params.from,
        to: [params.to],
        reply_to: params.replyTo,
        subject: params.subject,
        html: params.html,
        text: params.text,
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        provider: 'RESEND',
        error: data?.message || data?.error || `Resend API returned HTTP ${res.status}`,
      };
    }
    if (!data?.id) {
      return {
        ok: false,
        provider: 'RESEND',
        error: 'Resend API accepted request without returning a message ID.',
      };
    }
    return { ok: true, provider: 'RESEND', messageId: String(data.id) };
  } catch (err) {
    return {
      ok: false,
      provider: 'RESEND',
      error: err instanceof Error ? err.message : 'Resend network error',
    };
  }
}

async function readSmtpReply(conn: Deno.Conn): Promise<{ code: number; text: string }> {
  const decoder = new TextDecoder();
  let buffer = '';
  const chunk = new Uint8Array(4096);

  while (true) {
    const n = await conn.read(chunk);
    if (n === null) break;
    buffer += decoder.decode(chunk.subarray(0, n));
    const lines = buffer.split(/\r?\n/).filter((l) => l.length > 0);
    if (lines.length > 0) {
      const lastLine = lines[lines.length - 1];
      if (/^\d{3} /.test(lastLine)) {
        return { code: Number(lastLine.slice(0, 3)), text: buffer.trim() };
      }
    }
  }
  throw new Error(`Unexpected EOF reading SMTP response: ${buffer}`);
}

async function writeAll(conn: Deno.Conn, data: Uint8Array): Promise<void> {
  let offset = 0;
  while (offset < data.length) {
    const written = await conn.write(data.subarray(offset));
    if (written <= 0) {
      throw new Error('Unexpected socket write failure while sending email');
    }
    offset += written;
  }
}

async function sendSmtpCmd(conn: Deno.Conn, cmd: string, expectedPrefixes: number[]): Promise<string> {
  const encoder = new TextEncoder();
  if (cmd !== '') {
    await writeAll(conn, encoder.encode(`${cmd}\r\n`));
  }
  const reply = await readSmtpReply(conn);
  if (!expectedPrefixes.includes(reply.code)) {
    throw new Error(`SMTP error (${reply.code}): ${reply.text}`);
  }
  return reply.text;
}

async function sendViaSmtp(params: {
  hostname: string;
  port: number;
  useStartTls: boolean;
  useImplicitTls: boolean;
  username?: string;
  password?: string;
  fromAddress: string;
  fromHeader: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  providerLabel: string;
}): Promise<{ ok: boolean; provider: string; messageId?: string; error?: string }> {
  let conn: Deno.Conn | null = null;
  try {
    conn = params.useImplicitTls
      ? await Deno.connectTls({ hostname: params.hostname, port: params.port })
      : await Deno.connect({ hostname: params.hostname, port: params.port });

    await readSmtpReply(conn); // 220 banner
    await sendSmtpCmd(conn, 'EHLO leap.limkokwing.edu.sl', [250]);

    if (!params.useImplicitTls && params.useStartTls) {
      await sendSmtpCmd(conn, 'STARTTLS', [220]);
      conn = await Deno.startTls(conn as Deno.TcpConn, { hostname: params.hostname });
      await sendSmtpCmd(conn, 'EHLO leap.limkokwing.edu.sl', [250]);
    }

    if (params.username && params.password) {
      const token = btoa(`\u0000${params.username}\u0000${params.password}`);
      await sendSmtpCmd(conn, `AUTH PLAIN ${token}`, [235]);
    }

    await sendSmtpCmd(conn, `MAIL FROM:<${params.fromAddress}>`, [250]);
    await sendSmtpCmd(conn, `RCPT TO:<${params.to}>`, [250, 251]);
    await sendSmtpCmd(conn, 'DATA', [354]);

    const boundary = `----=_LEAP_${crypto.randomUUID().replace(/-/g, '')}`;
    const msgId = `<${crypto.randomUUID()}@leap.limkokwing.edu.sl>`;
    const rawBody = [
      `From: ${params.fromHeader}`,
      `To: ${params.to}`,
      `Subject: ${params.subject}`,
      `Message-ID: ${msgId}`,
      `Date: ${new Date().toUTCString()}`,
      'MIME-Version: 1.0',
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      '',
      `--${boundary}`,
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: 8bit',
      '',
      params.text,
      '',
      `--${boundary}`,
      'Content-Type: text/html; charset=UTF-8',
      'Content-Transfer-Encoding: 8bit',
      '',
      params.html,
      '',
      `--${boundary}--`,
      '.',
    ]
      .map((line) => (line.startsWith('.') && line !== '.' ? `.${line}` : line))
      .join('\r\n');

    const encoder = new TextEncoder();
    await writeAll(conn, encoder.encode(`${rawBody}\r\n`));
    const dataReply = await readSmtpReply(conn);
    if (dataReply.code !== 250) {
      throw new Error(`SMTP rejected email (${dataReply.code}): ${dataReply.text}`);
    }

    await sendSmtpCmd(conn, 'QUIT', [221, 250]).catch(() => '');
    return { ok: true, provider: params.providerLabel, messageId: msgId };
  } catch (err) {
    return {
      ok: false,
      provider: params.providerLabel,
      error: err instanceof Error ? err.message : 'SMTP delivery failed',
    };
  } finally {
    try {
      conn?.close();
    } catch {
      // ignore close errors
    }
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';

    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(
        JSON.stringify({ error: 'Server configuration missing Supabase environment credentials.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const authHeader = req.headers.get('Authorization') || '';
    if (!authHeader.startsWith('Bearer ')) {
      return new Response(JSON.stringify({ error: 'Missing Authorization bearer token.' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const jwt = authHeader.slice('Bearer '.length).trim();
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${jwt}` } },
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const {
      data: { user },
      error: userErr,
    } = await userClient.auth.getUser(jwt);

    if (userErr || !user) {
      return new Response(
        JSON.stringify({
          error:
            'Your login session is invalid or has expired on the server. Please sign out and sign in again, then retry sending invitations.',
          code: 'SESSION_INVALID',
          detail: userErr?.message || 'session_not_found',
        }),
        {
          status: 401,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }

    const body = await req.json().catch(() => ({}));
    const classId = typeof body?.class_id === 'string' ? body.class_id : '';
    const mode = typeof body?.mode === 'string' ? body.mode : 'PENDING';
    const studentIdentityIds = Array.isArray(body?.student_identity_ids)
      ? body.student_identity_ids
      : null;
    const origin =
      typeof body?.origin === 'string' && body.origin.startsWith('http')
        ? body.origin
        : Deno.env.get('APP_SITE_URL') || 'http://localhost:5173';

    if (!classId) {
      return new Response(JSON.stringify({ error: 'class_id is required.' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const serviceAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: prepData, error: prepErr } = await serviceAdmin.rpc(
      'internal_prepare_student_invitation_emails',
      {
        p_actor_id: user.id,
        p_class_id: classId,
        p_mode: mode,
        p_student_identity_ids: studentIdentityIds,
      }
    );

    if (prepErr) {
      const status = prepErr.code === '42501' ? 403 : 400;
      return new Response(JSON.stringify({ error: prepErr.message }), {
        status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const prepared = prepData as PreparedPayload;
    const resendApiKey = Deno.env.get('RESEND_API_KEY') || '';
    const smtpHost = Deno.env.get('SMTP_HOST') || '';
    const smtpPort = Number(Deno.env.get('SMTP_PORT') || '587');
    const smtpUser = Deno.env.get('SMTP_USER') || '';
    const smtpPass = Deno.env.get('SMTP_PASS') || '';
    const smtpSecure = Deno.env.get('SMTP_SECURE') === 'true';
    const fromEmail = Deno.env.get('INVITATION_FROM_EMAIL') || 'leap@limkokwing.edu.sl';
    const fromHeader = `Digital LEAP Portal <${fromEmail}>`;

    const isLocalEnv =
      supabaseUrl.includes('kong:8000') ||
      supabaseUrl.includes('127.0.0.1') ||
      supabaseUrl.includes('localhost');

    // Local development simulation override (ignored in production)
    const simulateFailureAddress =
      isLocalEnv && typeof body?.simulate_failure_email === 'string'
        ? body.simulate_failure_email.trim().toLowerCase()
        : null;

    let sent = 0;
    let failed = 0;
    const results: Array<{
      student_identity_id: string;
      student_number: string;
      recipient_email: string;
      delivery_status: 'SENT' | 'FAILED';
      provider: string;
      error_message?: string;
    }> = [];

    for (const item of prepared.items || []) {
      const rendered = buildRegistrationEmail({
        item,
        classInfo: prepared.class,
        supervisor: prepared.supervisor,
        appOrigin: origin,
      });

      let deliveryResult: {
        ok: boolean;
        provider: string;
        messageId?: string;
        error?: string;
      };

      if (simulateFailureAddress && item.recipient_email.toLowerCase() === simulateFailureAddress) {
        deliveryResult = {
          ok: false,
          provider: isLocalEnv ? 'MAILPIT_SMTP' : 'SMTP',
          error: 'Simulated SMTP transport rejection for testing failed delivery and retry.',
        };
      } else if (resendApiKey) {
        deliveryResult = await sendViaResend({
          apiKey: resendApiKey,
          from: fromHeader,
          to: item.recipient_email,
          replyTo: prepared.supervisor.email,
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
        });
      } else if (smtpHost) {
        deliveryResult = await sendViaSmtp({
          hostname: smtpHost,
          port: smtpPort,
          useImplicitTls: smtpSecure || smtpPort === 465,
          useStartTls: !smtpSecure && (smtpPort === 587 || smtpPort === 2587),
          username: smtpUser || undefined,
          password: smtpPass || undefined,
          fromAddress: fromEmail,
          fromHeader,
          to: item.recipient_email,
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
          providerLabel: 'CUSTOM_SMTP',
        });
      } else if (isLocalEnv) {
        const mailpitHost = Deno.env.get('LOCAL_MAILPIT_HOST') || 'inbucket';
        const mailpitPort = Number(Deno.env.get('LOCAL_MAILPIT_SMTP_PORT') || '1025');
        deliveryResult = await sendViaSmtp({
          hostname: mailpitHost,
          port: mailpitPort,
          useImplicitTls: false,
          useStartTls: false,
          fromAddress: fromEmail,
          fromHeader,
          to: item.recipient_email,
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
          providerLabel: 'MAILPIT_SMTP',
        });
      } else {
        deliveryResult = {
          ok: false,
          provider: 'UNCONFIGURED',
          error:
            'Transactional email provider is not configured on the server (set RESEND_API_KEY or SMTP_HOST/SMTP_PORT/SMTP_USER/SMTP_PASS in Supabase Edge Function secrets).',
        };
      }

      const nextStatus = deliveryResult.ok ? 'SENT' : 'FAILED';
      if (deliveryResult.ok) sent += 1;
      else failed += 1;

      await serviceAdmin.rpc('internal_record_invitation_delivery_result', {
        p_delivery_id: item.delivery_id,
        p_actor_id: user.id,
        p_status: nextStatus,
        p_provider: deliveryResult.provider,
        p_provider_message_id: deliveryResult.messageId || null,
        p_error_message: deliveryResult.error || null,
      });

      results.push({
        student_identity_id: item.student_identity_id,
        student_number: item.student_number,
        recipient_email: item.recipient_email,
        delivery_status: nextStatus,
        provider: deliveryResult.provider,
        error_message: deliveryResult.error,
      });
    }

    return new Response(
      JSON.stringify({
        ok: true,
        attempted: results.length,
        sent,
        failed,
        skipped: prepared.skipped || 0,
        rate_limited: prepared.rate_limited || 0,
        results,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: err instanceof Error ? err.message : 'Unexpected invitation service failure',
      }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
