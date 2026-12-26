import { describe, it, expect } from 'vitest';
import { classifyFailure, pickLowestPing } from '../../src/main/proton/fetch';

describe('pickLowestPing', () => {
  it('escolhe o menor ping e desempata pela carga', () => {
    const r = pickLowestPing([
      { server: 'MX-FREE#4', country: 'MX', city: 'Mexico City', load: 72, pingMs: 123 },
      { server: 'US-FREE#51', country: 'US', city: 'Miami', load: 81, pingMs: 116 },
      { server: 'US-FREE#95', country: 'US', city: 'Miami', load: 60, pingMs: 116 },
      { server: 'US-FREE#1', country: 'US', city: 'Ashburn', load: 10 },
    ]);
    expect(r).toEqual({ server: 'US-FREE#95', country: 'US', city: 'Miami', pingMs: 116 });
  });
  it('null quando nenhum servidor respondeu ao ping', () => {
    expect(pickLowestPing([{ server: 'US-FREE#1', country: 'US', city: 'Ashburn', load: 10 }])).toBeNull();
  });
});

describe('classifyFailure', () => {
  const json = (code: string | undefined, error: string) => `${JSON.stringify({ code, error, success: false })}\n`;

  it('versão recusada pela Proton (5003) não vira senha incorreta', () => {
    // Resposta real do helper da 0.5.1
    expect(classifyFailure(json(undefined, 'authentication failed: failed to get auth info: authentication failed with code: 5003')).error).toBe('app_outdated');
    expect(classifyFailure(json('APP_VERSION_UNSUPPORTED', 'authentication failed: x')).error).toBe('app_outdated');
  });
  it('2FA, rede e sessão têm erro próprio', () => {
    expect(classifyFailure(json('TWO_FACTOR_REQUIRED', 'authentication failed: 2FA required')).error).toBe('two_factor');
    expect(classifyFailure(json('NETWORK_ERROR', 'authentication failed: dial tcp: timeout')).error).toBe('network');
    expect(classifyFailure(json('INVALID_SESSION', 'authentication failed: sessão')).error).toBe('session_expired');
  });
  it('só a recusa das credenciais vira senha incorreta', () => {
    expect(classifyFailure(json('INVALID_CREDENTIALS', 'authentication failed: incorrect username or password')).error).toBe('auth_failed');
    expect(classifyFailure('Error: authentication failed: incorrect username or password').error).toBe('auth_failed');
    expect(classifyFailure(json(undefined, 'authentication failed: authentication failed with code: 10003')))
      .toEqual({ ok: false, error: 'unknown', detail: 'authentication failed: authentication failed with code: 10003' });
  });
  it('captcha leva a URL devolvida pelo helper', () => {
    const out = JSON.stringify({ code: 'CAPTCHA_REQUIRED', error: 'x', captchaUrl: 'https://vpn-api.proton.me/core/v4/captcha?Token=a', success: false });
    expect(classifyFailure(out)).toEqual({ ok: false, error: 'captcha', captchaUrl: 'https://vpn-api.proton.me/core/v4/captcha?Token=a' });
  });
});
