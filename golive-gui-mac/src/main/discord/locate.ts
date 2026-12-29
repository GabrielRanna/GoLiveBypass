import * as fs from 'fs';
import * as path from 'path';

export function defaultDiscordCandidates(home: string): string[] {
  return ['/Applications/Discord.app', path.posix.join(home, 'Applications', 'Discord.app')];
}

export function pickDiscordPath(candidates: { path: string; exists: boolean }[]): string | null {
  return candidates.find(c => c.exists)?.path ?? null;
}

/**
 * Desde o Discord 0.0.3xx (macOS) o app instalado em /Applications/Discord.app
 * é apenas um launcher: o `app.asar` real fica em
 * ~/Library/Application Support/discord/app-X.X.XXX/Discord.app.
 *
 * Retorna o Discord.app com `app.asar` mais recente, ou o candidato padrão se
 * já tiver o asar (instalação antiga) ou não houver nenhum versionado.
 */
export function resolveDiscordApp(candidate: string, home: string): string {
  const asar = path.join(candidate, 'Contents', 'Resources', 'app.asar');
  if (fs.existsSync(asar)) return candidate;          // instalação antiga, já tem o asar

  // Novo launcher: procura na pasta de suporte do usuário
  const supportDir = path.join(home, 'Library', 'Application Support', 'discord');
  let best: { version: number[]; appPath: string } | null = null;
  try {
    for (const entry of fs.readdirSync(supportDir)) {
      const m = /^app-(\d+)\.(\d+)\.(\d+)$/.exec(entry);
      if (!m) continue;
      const versioned = path.join(supportDir, entry, 'Discord.app');
      const versAsar  = path.join(versioned, 'Contents', 'Resources', 'app.asar');
      if (!fs.existsSync(versAsar)) continue;
      const v = [+m[1], +m[2], +m[3]];
      if (!best || v[0] > best.version[0] || v[1] > best.version[1] || v[2] > best.version[2]) {
        best = { version: v, appPath: versioned };
      }
    }
  } catch { /* pasta ausente ou sem permissão */ }
  return best?.appPath ?? candidate;
}
