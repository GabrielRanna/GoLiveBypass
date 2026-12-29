import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { pickDiscordPath, defaultDiscordCandidates, resolveDiscordApp } from '../../src/main/discord/locate';

describe('pickDiscordPath', () => {
  it('escolhe o primeiro existente', () => {
    expect(pickDiscordPath([
      { path: '/Applications/Discord.app', exists: false },
      { path: '/Users/bubu/Applications/Discord.app', exists: true },
    ])).toBe('/Users/bubu/Applications/Discord.app');
  });
  it('null quando nenhum existe', () => {
    expect(pickDiscordPath([{ path: '/x', exists: false }])).toBeNull();
  });
  it('candidatos padrão incluem ~/Applications', () => {
    expect(defaultDiscordCandidates('/Users/bubu')).toContain('/Users/bubu/Applications/Discord.app');
  });
});

describe('resolveDiscordApp', () => {
  let tmp: string;
  beforeEach(() => { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'glb-locate-')); });
  afterEach(() => { fs.rmSync(tmp, { recursive: true, force: true }); });

  const makeAsar = (dir: string) => {
    fs.mkdirSync(path.join(dir, 'Contents', 'Resources'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'Contents', 'Resources', 'app.asar'), '');
  };

  it('devolve o candidato quando ele já tem app.asar (instalação antiga)', () => {
    const discord = path.join(tmp, 'Discord.app');
    makeAsar(discord);
    expect(resolveDiscordApp(discord, tmp)).toBe(discord);
  });

  it('usa a versão mais recente em ~/Library/Application Support/discord quando o candidato é um launcher', () => {
    const launcher = path.join(tmp, 'Discord.app');
    fs.mkdirSync(launcher, { recursive: true }); // sem app.asar

    const support = path.join(tmp, 'Library', 'Application Support', 'discord');
    const v1 = path.join(support, 'app-0.0.428', 'Discord.app');
    const v2 = path.join(support, 'app-0.0.429', 'Discord.app');
    makeAsar(v1);
    makeAsar(v2);

    expect(resolveDiscordApp(launcher, tmp)).toBe(v2);
  });

  it('volta para o candidato quando não há versão versionada', () => {
    const launcher = path.join(tmp, 'Discord.app');
    fs.mkdirSync(launcher, { recursive: true });
    expect(resolveDiscordApp(launcher, tmp)).toBe(launcher);
  });
});
