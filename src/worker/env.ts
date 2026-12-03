import type { GameKeys } from './keys';
import type { Room } from './room';

export interface Env {
  ROOMS: DurableObjectNamespace<Room>;
  KEYS: DurableObjectNamespace<GameKeys>;
  ASSETS: Fetcher;
  PUBLIC_ORIGIN?: string;
  MCP_DEV_LOGIN?: string;
  MCP_ACCESS_ISSUER?: string;
  MCP_ACCESS_AUDIENCE?: string;
}
