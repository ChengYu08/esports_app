export type SvgaGiftDocument =
  | { html: string; uri?: never; readAccessUrl?: never }
  | { uri: string; readAccessUrl: string; html?: never };
