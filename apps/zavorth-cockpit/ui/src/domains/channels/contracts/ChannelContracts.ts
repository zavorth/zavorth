import type { JSX } from "@solidjs/web";
import type {
  ChannelAccountSnapshot,
  ChannelConfigEdit,
  ChannelId,
  ChannelStatusSnapshot,
} from "../../../lib/channels/index.ts";

export type ChannelPairingPrompt = {
  channel: string;
  accountId?: string;
};

export type ChannelSaveFeedback = {
  kind: "saved" | "error";
  message: string;
};

export type ChannelCardAction = {
  id: string;
  label: string;
  onClick: () => void;
};
