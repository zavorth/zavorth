/*
 * The curated emoji faces.
 *
 * Twenty-five faces, chosen rather than harvested: they read at 24 pixels,
 * they carry no flag, no religion and no brand, and they are the kind of
 * animal or companion an operator would actually hand to an assistant.
 *
 * The glyph is the name. Every platform announces the emoji it draws, so the
 * catalogue needs no translation and cannot drift from the picture.
 */

/** The curated emoji the picker offers, in the order it offers them. */
const AVATAR_EMOJI_CODEPOINTS: readonly (readonly number[])[] = [
  [0x1f98a],
  [0x1f916],
  [0x1f989],
  [0x1f419],
  [0x1f42c],
  [0x1f41d],
  [0x1f98b],
  [0x1f422],
  [0x1f428],
  [0x1f43c],
  [0x1f427],
  [0x1f985],
  [0x1f981],
  [0x1f994],
  [0x1f9a1],
  [0x1f9a9],
  [0x1f433],
  [0x1f988],
  [0x1f420],
  [0x1f980],
  [0x1f99a],
  [0x1f41c],
  [0x1f987],
  [0x1f319],
  [0x1fa90],
];

export const AVATAR_EMOJI: readonly string[] = AVATAR_EMOJI_CODEPOINTS.map((cps) =>
  String.fromCodePoint(...cps),
);
