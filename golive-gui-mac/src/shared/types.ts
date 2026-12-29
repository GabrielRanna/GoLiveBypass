export type TunnelState = 'active' | 'inactive' | 'unknown';

export interface WgConfig {
  interfaceLines: string[];
  peerLines: string[];
}

export interface ActivateResult {
  state: TunnelState;
  publicIp: string | null;
}

export type PrivilegedError =
  | 'user_cancelled'
  | 'handshake_timeout'
  | 'binary_missing'
  | 'wg_failed';

export interface AppSettings {
  lastTunnelState?: TunnelState;
  protonUser?: string;
  /** Injeta o Vencord ao ativar o bypass. Padrão: false. */
  injectVencord?: boolean;
}

export interface UpdateInfo {
  available: boolean;
  latestVersion?: string;
  downloadUrl?: string;
  currentVersion: string;
}

export interface ProtonFetchProgress {
  message: string;
}
