import type { ZavorthConfig } from "../../config/types.js";

export type DirectoryConfigParams = {
  cfg: ZavorthConfig;
  accountId?: string | null;
  query?: string | null;
  limit?: number | null;
};
