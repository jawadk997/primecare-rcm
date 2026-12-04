import { NextRequest, NextResponse } from 'next/server';
import nodemailer from 'nodemailer';
import { CONTACT_EMAIL, normalizeServiceValue, serviceOptions } from '@/lib/contact';

const MAX_FIELD_LENGTH = 200;
const MAX_MESSAGE_LENGTH = 2000;

function getSmtpConfig() {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT);
  const user = process.env.GMAIL_USER;
  const password = process.env.GMAIL_APP_PASSWORD;

  if (!host || !user || !password || ![465, 587].includes(port)) {
    return null;
  }

  return {
    user,
    transport: nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      requireTLS: port === 587,
      auth: { user, pass: password },
    }),
  };
}

function sanitizeString(value: unknown, maxLength = MAX_FIELD_LENGTH) {
  if (typeof value !== 'string') {
    return '';
  }

  const trimmed = value.trim();
  return trimmed.length > maxLength ? trimmed.slice(0, maxLength) : trimmed;
}

function isValidEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };

    return entities[character];
  });
}

export async function handleContactSubmission(request: NextRequest) {
  try {
    const body = await request.json();

    const name = sanitizeString(body?.name, 80);
    const businessName = sanitizeString(body?.businessName, 120);
    const email = sanitizeString(body?.email, 120).toLowerCase();
    const phone = sanitizeString(body?.phone, 40);
    const service = sanitizeString(body?.service, 120);
    const message = sanitizeString(body?.message, MAX_MESSAGE_LENGTH);

    if (!name || !businessName || !email || !service || !message) {
      return NextResponse.json(
        { message: 'Please complete all required fields.' },
        { status: 400 }
      );
    }

    if (!isValidEmail(email)) {
      return NextResponse.json(
        { message: 'Please enter a valid email address.' },
        { status: 400 }
      );
    }

    const normalizedService = normalizeServiceValue(service);
    const isKnownService = serviceOptions.some(
      (option) => normalizeServiceValue(option) === normalizedService
    );

    if (!isKnownService) {
      return NextResponse.json(
        { message: 'Please select a valid service.' },
        { status: 400 }
      );
    }

    if (message.length > MAX_MESSAGE_LENGTH) {
      return NextResponse.json(
        { message: 'Your message is too long. Please shorten it and try again.' },
        { status: 400 }
      );
    }

    const smtpConfig = getSmtpConfig();
    if (!smtpConfig) {
      console.error('Gmail SMTP is not configured. Set SMTP_HOST, SMTP_PORT, GMAIL_USER, and GMAIL_APP_PASSWORD.');
      return NextResponse.json(
        { message: 'Email service is not configured for this environment.' },
        { status: 500 }
      );
    }

    const { user: smtpUser, transport: smtpTransport } = smtpConfig;
    const destinationEmail = process.env.CONTACT_EMAIL || CONTACT_EMAIL;
    const safeName = escapeHtml(name);
    const safeBusinessName = escapeHtml(businessName);
    const safeEmail = escapeHtml(email);
    const safePhone = escapeHtml(phone || 'Not provided');
    const safeService = escapeHtml(service);
    const safeMessage = escapeHtml(message).replace(/\n/g, '<br />');

    const inquiryHtml = `
      <div style="font-family: Arial, sans-serif; color: #10233f; line-height: 1.6;">
        <h2 style="margin-bottom: 18px;">New PrimeCare RCM Website Inquiry</h2>
        <p><strong>Name:</strong> ${safeName}</p>
        <p><strong>Practice / Business:</strong> ${safeBusinessName}</p>
        <p><strong>Email:</strong> ${safeEmail}</p>
        <p><strong>Phone:</strong> ${safePhone}</p>
        <p><strong>Service Interested In:</strong> ${safeService}</p>
        <p><strong>Message:</strong></p>
        <p>${safeMessage}</p>
      </div>
    `;

    const customerHtml = `
      <div style="font-family: Arial, sans-serif; color: #10233f; line-height: 1.7;">
        <p>Thank you for contacting PrimeCare RCM Solutions.</p>
        <p>We have received your inquiry regarding <strong>${safeService}</strong>.</p>
        <p>Our team will review your request and get back to you as soon as possible.</p>
        <p>Best regards,<br />PrimeCare RCM Solutions</p>
      </div>
    `;

    await smtpTransport.sendMail({
      from: `PrimeCare RCM Solutions <${smtpUser}>`,
      to: destinationEmail,
      replyTo: email,
      subject: 'New PrimeCare RCM Website Inquiry',
      html: inquiryHtml,
      text: `${name} (${email})\n\nPractice: ${businessName}\nPhone: ${phone || 'Not provided'}\nService: ${service}\n\nMessage:\n${message}`,
    });

    await smtpTransport.sendMail({
      from: `PrimeCare RCM Solutions <${smtpUser}>`,
      to: email,
      subject: 'Thank You for Contacting PrimeCare RCM Solutions',
      html: customerHtml,
    });

    return NextResponse.json(
      {
        success: true,
        message: "Thank you for contacting PrimeCare RCM Solutions. We've received your inquiry and our team will get back to you shortly.",
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('Contact form submission error:', error instanceof Error ? error.message : 'Unknown error');
    return NextResponse.json(
      { message: 'We were unable to send your message right now. Please try again in a few minutes.' },
      { status: 500 }
    );
  }
}