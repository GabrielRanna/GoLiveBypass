import * as path from 'path';
import * as fs from 'fs';
import * as child_process from 'child_process';
import { EventEmitter } from 'events';

export const PREFERRED_COUNTRIES = ['MX', 'US'];

export interface ProtonFetchOpts {
  username: string;
  password?: string;
  binDir: string;
  sessDir: string;
  confOut: string;
}

export interface ChosenServer { server: string; country: string; city: string; pingMs?: number }

export interface ProtonFetchResult {
  ok: boolean;
  error?: 'captcha' | 'auth_failed' | 'app_outdated' | 'two_factor' | 'network' | 'session_expired' | 'no_servers' | 'binary_missing' | 'unknown';
  detail?: string;
  captchaUrl?: string;
  confPath?: string;
  chosen?: ChosenServer;
}

interface CatalogRoute { server: string; country: string; city: string; load: number; pingMs?: number }

/** Servidor com menor ping medido; empate desempata pela menor carga. */
export function pickLowestPing(routes: CatalogRoute[]): ChosenServer | null {
  const measured = routes.filter(r => typeof r.pingMs === 'number' && r.pingMs > 0);
  if (measured.length === 0) return null;
  measured.sort((a, b) => a.pingMs! - b.pingMs! || a.load - b.load);
  const { server, country, city, pingMs } = measured[0];
  return { server, country, city, pingMs };
}

/** Última linha JSON da saída (o -json imprime um objeto por execução). */
function lastJson(out: string): any {
  for (const l of out.trim().split('\n').reverse()) {
    try { const v = JSON.parse(l); if (v && typeof v === 'object') return v; } catch {}
  }
  return null;
}

const CODE_ERRORS: Record<string, ProtonFetchResult['error']> = {
  APP_VERSION_UNSUPPORTED: 'app_outdated',
  TWO_FACTOR_REQUIRED: 'two_factor',
  TWO_FACTOR_INVALID: 'two_factor',
  INVALID_CREDENTIALS: 'auth_failed',
  INVALID_SESSION: 'session_expired',
  NETWORK_ERROR: 'network',
};

/**
 * O helper prefixa toda falha de login com "authentication failed:", então esse
 * texto sozinho não quer dizer senha errada: vale o `code` e, sem ele, a mensagem específica.
 */
export function classifyFailure(combined: string): ProtonFetchResult {
  const j = lastJson(combined);
  const known = CODE_ERRORS[j?.code];
  if (known) return { ok: false, error: known };
  if (/with code: 50(01|03|05)\b|no longer (supported|accepts)/i.test(combined)) return { ok: false, error: 'app_outdated' };
  if (/captcha|human.?verif|hv.?token|9001/i.test(combined)) {
    const url = typeof j?.captchaUrl === 'string' ? j.captchaUrl : combined.match(/https?:\/\/[^\s"]+captcha[^\s"]*/i)?.[0];
    return { ok: false, error: 'captcha', captchaUrl: url };
  }
  if (/incorrect.*password|invalid.*credential|wrong.*password/i.test(combined)) return { ok: false, error: 'auth_failed' };
  if (/no.*server|zero.*server|sem.*servidor|nenhum servidor/i.test(combined)) return { ok: false, error: 'no_servers' };
  return { ok: false, error: 'unknown', ...(typeof j?.error === 'string' ? { detail: j.error.slice(0, 300) } : {}) };
}

/** Emite 'progress' (string) e 'done' (ProtonFetchResult) */
export class ProtonFetcher extends EventEmitter {
  private proc: child_process.ChildProcess | null = null;

  private run(bin: string, args: string[], stdin?: string): Promise<{ code: number | null; out: string; err: string }> {
    return new Promise(resolve => {
      const proc = child_process.spawn(bin, args, { stdio: [stdin === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'] });
      this.proc = proc;
      if (stdin !== undefined) proc.stdin?.end(stdin);
      let out = '';
      let err = '';
      proc.stdout?.on('data', (d: Buffer) => { out += d.toString(); });
      proc.stderr?.on('data', (d: Buffer) => { err += d.toString(); });
      proc.on('error', e => { err += String(e); });
      proc.on('close', code => { this.proc = null; resolve({ code, out, err }); });
    });
  }

  async fetch(opts: ProtonFetchOpts): Promise<void> {
    const bin = path.join(opts.binDir, '..', 'extra', 'proton-confgen', 'proton-confgen');
    if (!fs.existsSync(bin)) {
      this.emit('done', { ok: false, error: 'binary_missing' } satisfies ProtonFetchResult);
      return;
    }
    fs.mkdirSync(opts.sessDir, { recursive: true });

    // A senha vai pelo stdin (-stdin-secrets), nunca na linha de comando visível no `ps`.
    // Sem senha, o proton-confgen reutiliza a sessão salva em -session-file.
    const secrets = opts.password ? JSON.stringify({ password: opts.password }) : undefined;
    const common = [
      '-username', opts.username,
      ...(secrets ? ['-stdin-secrets'] : []),
      '-session-file', path.join(opts.sessDir, 'session.json'),
      '-free-only',
      '-countries', PREFERRED_COUNTRIES.join(','),
      '-json',
    ];

    this.emit('progress', '[1/3] Medindo ping dos servidores do México e EUA…');
    const cat = await this.run(bin, [...common, '-route-catalog', '-auto-ping'], secrets);
    if (cat.code !== 0) {
      this.emit('done', classifyFailure(cat.out + cat.err));
      return;
    }

    let chosen: ChosenServer | null = null;
    try {
      const last = cat.out.trim().split('\n').pop() ?? '';
      chosen = pickLowestPing(JSON.parse(last).routes ?? []);
    } catch { /* catálogo ilegível: cai na escolha automática */ }

    this.emit('progress', chosen
      ? `[2/3] Melhor: ${chosen.server} (${chosen.city}) · ${chosen.pingMs} ms`
      : '[2/3] Nenhum ping respondeu; usando a escolha automática do Proton…');

    this.emit('progress', '[3/3] Gerando configuração WireGuard…');
    const gen = await this.run(bin, [
      ...common,
      ...(chosen ? ['-server', chosen.server] : ['-auto-ping']),
      '-output', opts.confOut,
    ], secrets);

    if (gen.code === 0 && fs.existsSync(opts.confOut)) {
      this.emit('progress', 'Configuração obtida com sucesso!');
      this.emit('done', { ok: true, confPath: opts.confOut, ...(chosen ? { chosen } : {}) } satisfies ProtonFetchResult);
      return;
    }
    this.emit('done', classifyFailure(gen.out + gen.err));
  }

  cancel(): void {
    this.proc?.kill();
    this.proc = null;
  }
}
