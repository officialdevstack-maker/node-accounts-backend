import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { OidcClientRegistrationError, validateOidcClientSettings } from '../src/lib/oidc/register-client.js'
import { redirectMatches } from '../src/lib/oidc/redirect.js'

const settings = {
  redirectUris: ['https://client.example.test/callback'],
  postLogoutRedirectUris: [],
  backchannelLogoutUri: null,
  scopes: ['openid', 'profile'],
  clientCredentialsEnabled: false,
}

describe('OIDC client registration settings', () => {
  it('accepts a valid authorization-code client', () => {
    assert.doesNotThrow(() => validateOidcClientSettings(settings))
  })

  it('allows loopback HTTP but rejects non-loopback HTTP redirects', () => {
    assert.doesNotThrow(() => validateOidcClientSettings({
      ...settings,
      redirectUris: ['http://localhost:3000/callback'],
    }))
    assert.throws(
      () => validateOidcClientSettings({ ...settings, redirectUris: ['http://client.example.test/callback'] }),
      OidcClientRegistrationError,
    )
  })

  it('rejects authorization-code scopes without openid and client-credentials OIDC scopes', () => {
    assert.throws(
      () => validateOidcClientSettings({ ...settings, scopes: ['profile'] }),
      OidcClientRegistrationError,
    )
    assert.throws(
      () => validateOidcClientSettings({ ...settings, clientCredentialsEnabled: true }),
      OidcClientRegistrationError,
    )
  })

  it('allows custom schemes for public clients only', () => {
    assert.doesNotThrow(() => validateOidcClientSettings({
      ...settings,
      public: true,
      redirectUris: ['vtuapp://redirect'],
    }))
    assert.throws(
      () => validateOidcClientSettings({
        ...settings,
        redirectUris: ['vtuapp://redirect'],
      }),
      OidcClientRegistrationError,
    )
  })

  it('matches loopback redirects independently of port', () => {
    assert.equal(
      redirectMatches('http://127.0.0.1/callback', 'http://127.0.0.1:49152/callback'),
      true,
    )
    assert.equal(
      redirectMatches('http://127.0.0.1/callback', 'http://localhost:49152/callback'),
      false,
    )
  })
})
