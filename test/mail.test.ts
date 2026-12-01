import assert from 'node:assert/strict';
import test from 'node:test';
import { Config } from '../src/lib/core/config/index.js';
import { MailManager } from '../src/lib/core/mail/MailManager.js';

test('Resend mailer sends rendered mail through its HTTPS API', async () => {
  const previousFetch = globalThis.fetch;
  const previousApiKey = Config.get('mail.mailers.resend.apiKey');
  const requests: Array<{ url: string; headers: Headers; body: Record<string, unknown> }> = [];
  Config.set('mail.mailers.resend.apiKey', 're_test');
  globalThis.fetch = async (input, init) => {
    requests.push({
      url: String(input),
      headers: new Headers(init?.headers),
      body: JSON.parse(String(init?.body)) as Record<string, unknown>,
    });
    return new Response(JSON.stringify({ id: 'email_test_123' }), { status: 200 });
  };

  try {
    const info = await MailManager.deliver(
      {
        from: { name: 'Spurs', address: 'no-reply@example.com' },
        to: { name: 'Ada', address: 'ada@example.com' },
        subject: 'Verification code',
        html: '<p>123456</p>',
        text: '123456',
        priority: 'high',
      },
      'resend',
    );

    assert.equal(info.messageId, 'email_test_123');
    assert.equal(requests.length, 1);
    assert.equal(requests[0]?.url, 'https://api.resend.com/emails');
    assert.equal(requests[0]?.headers.get('authorization'), 'Bearer re_test');
    assert.deepEqual(requests[0]?.body, {
      from: 'Spurs <no-reply@example.com>',
      to: ['Ada <ada@example.com>'],
      subject: 'Verification code',
      html: '<p>123456</p>',
      text: '123456',
      headers: { 'X-Priority': '1', Importance: 'high' },
    });
  } finally {
    globalThis.fetch = previousFetch;
    Config.set('mail.mailers.resend.apiKey', previousApiKey);
  }
});

test('Resend API errors are surfaced to the caller', async () => {
  const previousFetch = globalThis.fetch;
  const previousApiKey = Config.get('mail.mailers.resend.apiKey');
  Config.set('mail.mailers.resend.apiKey', 're_test');
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ message: 'Invalid API key' }), { status: 401 });

  try {
    await assert.rejects(
      MailManager.deliver(
        { from: 'sender@example.com', to: 'ada@example.com', subject: 'Test', text: 'Test' },
        'resend',
      ),
      /Resend API returned 401: Invalid API key/,
    );
  } finally {
    globalThis.fetch = previousFetch;
    Config.set('mail.mailers.resend.apiKey', previousApiKey);
  }
});

test('Resend verification requires an API key', async () => {
  const previousApiKey = Config.get('mail.mailers.resend.apiKey');
  Config.set('mail.mailers.resend.apiKey', '');

  try {
    await assert.rejects(MailManager.verify('resend'), /RESEND_API_KEY is required/);
  } finally {
    Config.set('mail.mailers.resend.apiKey', previousApiKey);
  }
});
