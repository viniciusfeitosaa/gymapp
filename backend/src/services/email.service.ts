import nodemailer from 'nodemailer';

type SendMailOptions = {
  to: string;
  subject: string;
  html: string;
  text: string;
};

type ParsedFrom = { name?: string; email: string };

function parseFromAddress(from: string): ParsedFrom {
  const trimmed = from.trim().replace(/^["']|["']$/g, '');
  const match = trimmed.match(/^(.+?)\s*<([^>]+)>$/);
  if (match) {
    return {
      name: match[1].trim().replace(/^["']|["']$/g, ''),
      email: match[2].trim(),
    };
  }
  return { email: trimmed };
}

function getBrevoApiKey(): string | null {
  const key = process.env.BREVO_API_KEY?.trim();
  return key || null;
}

async function sendViaBrevoApi(
  options: SendMailOptions,
  from: string,
): Promise<void> {
  const apiKey = getBrevoApiKey();
  if (!apiKey) {
    throw new Error('BREVO_API_KEY não configurada');
  }

  const sender = parseFromAddress(from);
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': apiKey,
      'content-type': 'application/json',
      accept: 'application/json',
    },
    body: JSON.stringify({
      sender: {
        name: sender.name || 'Gym Code',
        email: sender.email,
      },
      replyTo: {
        email: process.env.SMTP_REPLY_TO || 'suporte@mygymcode.com',
        name: 'Gym Code Suporte',
      },
      to: [{ email: options.to }],
      subject: options.subject,
      htmlContent: options.html,
      textContent: options.text,
      tags: ['password-reset', 'student'],
    }),
  });

  const body = await response.text();

  if (!response.ok) {
    throw new Error(`Brevo API ${response.status}: ${body}`);
  }

  try {
    const parsed = JSON.parse(body) as { code?: string; message?: string };
    if (parsed.code && parsed.message) {
      throw new Error(`Brevo API: ${parsed.message}`);
    }
  } catch (e) {
    if (e instanceof SyntaxError) {
      return;
    }
    throw e;
  }
}

function getTransporter() {
  const { host, port, user, pass } = getSmtpConfig();

  if (!host || !user || !pass) {
    return null;
  }

  const isInternalMaddy = host === 'maddy' || host === 'gymapp-maddy';
  const isBrevo =
    host.includes('brevo.com') || host.includes('sendinblue.com');

  if (isInternalMaddy) {
    return nodemailer.createTransport({
      host,
      port,
      secure: false,
      auth: { user, pass },
      tls: { rejectUnauthorized: false },
      ignoreTLS: true,
    });
  }

  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
    requireTLS: isBrevo || port === 587,
  });
}

export function isEmailConfigured(): boolean {
  if (getBrevoApiKey()) {
    return true;
  }

  const host = process.env.SMTP_HOST || 'maddy';
  const user = process.env.SMTP_USER || process.env.SMTP_FROM;
  const pass = process.env.SMTP_PASS || process.env.MADDY_SMTP_PASS;
  return Boolean(host && user && pass);
}

function getSmtpConfig() {
  return {
    host: process.env.SMTP_HOST || 'maddy',
    port: Number(process.env.SMTP_PORT || 587),
    user: process.env.SMTP_USER || process.env.SMTP_FROM || 'noreply@mygymcode.com',
    pass: process.env.SMTP_PASS || process.env.MADDY_SMTP_PASS || '',
  };
}

export async function sendMail(options: SendMailOptions): Promise<void> {
  const from = process.env.SMTP_FROM || process.env.SMTP_USER || 'noreply@mygymcode.com';
  const errors: string[] = [];

  if (getBrevoApiKey()) {
    try {
      await sendViaBrevoApi(options, from);
      return;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      errors.push(`Brevo API: ${message}`);
      console.warn('[email] Brevo API falhou:', message);
    }
  }

  const transporter = getTransporter();
  if (transporter) {
    try {
      await transporter.sendMail({
        from,
        to: options.to,
        subject: options.subject,
        html: options.html,
        text: options.text,
        replyTo: process.env.SMTP_REPLY_TO || 'suporte@mygymcode.com',
      });
      return;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      errors.push(`SMTP: ${message}`);
      console.warn('[email] SMTP falhou:', message);
    }
  }

  if (!transporter && !getBrevoApiKey()) {
    console.warn('[email] SMTP não configurado. E-mail não enviado.');
    console.warn(`[email] Destino: ${options.to}`);
    console.warn(`[email] Assunto: ${options.subject}`);
    throw new Error('Serviço de e-mail não configurado');
  }

  throw new Error(errors.join(' | ') || 'Falha ao enviar e-mail');
}

export function buildPasswordResetEmail(params: {
  name: string;
  resetUrl: string;
}): { subject: string; html: string; text: string } {
  const { name, resetUrl } = params;
  const subject = 'Redefinição de senha — Gym Code';

  const text = [
    `Olá, ${name}!`,
    '',
    'Recebemos uma solicitação para redefinir a senha da sua conta no Gym Code.',
    '',
    `Acesse o link abaixo (válido por 1 hora):`,
    resetUrl,
    '',
    'Se você não solicitou isso, ignore este e-mail.',
    '',
    'Equipe Gym Code',
  ].join('\n');

  const html = `
    <div style="font-family: system-ui, sans-serif; max-width: 520px; margin: 0 auto; color: #1e293b;">
      <h2 style="color: #0f172a;">Redefinição de senha</h2>
      <p>Olá, <strong>${escapeHtml(name)}</strong>!</p>
      <p>Recebemos uma solicitação para redefinir a senha da sua conta no <strong>Gym Code</strong>.</p>
      <p style="margin: 24px 0;">
        <a href="${resetUrl}" style="background: linear-gradient(135deg, #f97316, #ea580c); color: #fff; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-weight: 600;">
          Redefinir senha
        </a>
      </p>
      <p style="font-size: 14px; color: #64748b;">Ou copie e cole este link no navegador:<br/>
        <a href="${resetUrl}" style="color: #ea580c; word-break: break-all;">${resetUrl}</a>
      </p>
      <p style="font-size: 13px; color: #94a3b8;">O link expira em 1 hora. Se você não solicitou a redefinição, ignore este e-mail.</p>
    </div>
  `;

  return { subject, html, text };
}

export function buildStudentPasswordResetEmail(params: {
  name: string;
  resetUrl: string;
}): { subject: string; html: string; text: string } {
  const { name, resetUrl } = params;
  const subject = 'Redefina sua senha — Gym Code';

  const text = [
    `Olá, ${name}!`,
    '',
    'Você solicitou a redefinição da senha da sua conta de aluno no Gym Code.',
    '',
    'Para criar uma nova senha, acesse o link abaixo (válido por 1 hora):',
    resetUrl,
    '',
    'Se você não fez essa solicitação, ignore este e-mail. Sua senha atual continuará a mesma.',
    '',
    'Dúvidas? Responda este e-mail ou escreva para suporte@mygymcode.com',
    '',
    'Equipe Gym Code',
    'https://mygymcode.com',
  ].join('\n');

  const html = `
<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1e293b;">
  <span style="display:none;max-height:0;overflow:hidden;opacity:0;">Redefina sua senha de aluno no Gym Code. O link expira em 1 hora.</span>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f8fafc;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="background:#0f172a;padding:20px 24px;">
              <p style="margin:0;font-size:18px;font-weight:700;color:#ffffff;">Gym Code</p>
              <p style="margin:4px 0 0;font-size:13px;color:#cbd5e1;">Conta de aluno</p>
            </td>
          </tr>
          <tr>
            <td style="padding:24px;">
              <h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;color:#0f172a;">Redefinição de senha</h1>
              <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Olá, <strong>${escapeHtml(name)}</strong>!</p>
              <p style="margin:0 0 20px;font-size:15px;line-height:1.6;">Recebemos seu pedido para redefinir a senha da sua conta de aluno. Clique no botão abaixo para criar uma nova senha:</p>
              <p style="margin:0 0 24px;text-align:center;">
                <a href="${resetUrl}" style="display:inline-block;background:#ea580c;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 24px;border-radius:8px;">Criar nova senha</a>
              </p>
              <p style="margin:0 0 8px;font-size:13px;line-height:1.6;color:#64748b;">Se o botão não funcionar, copie e cole este link no navegador:</p>
              <p style="margin:0 0 20px;font-size:13px;line-height:1.5;word-break:break-all;">
                <a href="${resetUrl}" style="color:#ea580c;">${resetUrl}</a>
              </p>
              <p style="margin:0;font-size:12px;line-height:1.6;color:#94a3b8;">Este link expira em 1 hora. Se você não solicitou a redefinição, ignore este e-mail.</p>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;">
              <p style="margin:0;font-size:12px;line-height:1.5;color:#94a3b8;">Gym Code · <a href="https://mygymcode.com" style="color:#64748b;">mygymcode.com</a></p>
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

export function buildStudentActivationReminderEmail(params: {
  name: string;
  accessCode: string;
  activateUrl: string;
}): { subject: string; html: string; text: string } {
  const { name, accessCode, activateUrl } = params;
  const subject = 'Ative sua conta de aluno — Gym Code';

  const text = [
    `Olá, ${name}!`,
    '',
    'Você solicitou ajuda para acessar o Gym Code, mas sua conta de aluno ainda não foi vinculada.',
    '',
    `Seu código de acesso: ${accessCode}`,
    '',
    'Para concluir o cadastro e criar sua senha, acesse:',
    activateUrl,
    '',
    'Se você já tem senha no Firebase mas não vinculou o código, use o link acima com o código informado pelo seu personal.',
    '',
    'Equipe Gym Code',
    'https://mygymcode.com',
  ].join('\n');

  const html = `
<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="utf-8" /><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:system-ui,sans-serif;color:#1e293b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f8fafc;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background:#fff;border:1px solid #e2e8f0;border-radius:12px;">
        <tr><td style="background:#0f172a;padding:20px 24px;">
          <p style="margin:0;font-size:18px;font-weight:700;color:#fff;">Gym Code</p>
          <p style="margin:4px 0 0;font-size:13px;color:#cbd5e1;">Ativação de conta</p>
        </td></tr>
        <tr><td style="padding:24px;">
          <h1 style="margin:0 0 12px;font-size:20px;color:#0f172a;">Ative sua conta</h1>
          <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Olá, <strong>${escapeHtml(name)}</strong>!</p>
          <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">Sua conta ainda não foi vinculada ao seu personal. Use o código abaixo para concluir o cadastro:</p>
          <p style="margin:0 0 20px;text-align:center;font-size:28px;font-weight:700;letter-spacing:4px;color:#ea580c;">${escapeHtml(accessCode)}</p>
          <p style="margin:0 0 24px;text-align:center;">
            <a href="${activateUrl}" style="display:inline-block;background:#ea580c;color:#fff;text-decoration:none;font-weight:600;padding:12px 24px;border-radius:8px;">Concluir cadastro</a>
          </p>
          <p style="margin:0;font-size:13px;color:#64748b;">Se você já criou uma senha, acesse o link acima e informe o código de acesso.</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;

  return { subject, html, text };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
