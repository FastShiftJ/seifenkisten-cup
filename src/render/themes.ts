import type { ThemeId } from '../track/track';

/** Farben und Kulisse je Strecke. */
export interface Theme {
  /** Wiese/Sand/Schnee in drei Tönen */
  ground: [number, number, number];
  rock: [number, number];
  road: [number, number]; rut: number; pebble: number; line: number;
  trail: [number, number, number];
  sky: [number, number, number];
  fog: number;
  /** Bergketten von hinten nach vorn */
  ranges: { color: number; y: number; a: number; f: number; snow: boolean; seed: number; mesa?: boolean }[];
  rangeLine: number;
  sun: number; hemiSky: number; hemiGround: number;
  tuft: [number, number]; flowers: [number, number];
  barn: { wall: number; door: number; roof: number; trim: number };
  plants: 'farm' | 'cactus' | 'snow';
  dust: number; grassDust: number;
}

export const THEMES: Record<ThemeId, Theme> = {
  farm: {
    ground: [0x7ecb44, 0x98db50, 0x67ba42], rock: [0xd6aa70, 0xbe8f5c],
    road: [0xf0cd92, 0xe6bd7e], rut: 0xdaac6c, pebble: 0xc4945c, line: 0x5c3a26,
    trail: [0xd6aa6e, 0xc6965e, 0x966840],
    sky: [0xbfe6f5, 0x78cdf5, 0x34a0eb], fog: 0xbfe6f5,
    ranges: [
      { color: 0xa5d3ea, y: 60, a: 130, f: 7, snow: true, seed: 3 }, { color: 0x8cc9c8, y: 5, a: 90, f: 11, snow: false, seed: 8 }, { color: 0x93d28f, y: -45, a: 60, f: 17, snow: false, seed: 21 },
    ],
    rangeLine: 0x4d7f97, sun: 0xfff3da, hemiSky: 0xd9f1ff, hemiGround: 0xd9e8b0,
    tuft: [0x6cc040, 0x59ab3c], flowers: [0xffffff, 0xff8a1f],
    barn: { wall: 0xd8472f, door: 0xb33a26, roof: 0x7a4a3a, trim: 0xfff1d6 },
    plants: 'farm', dust: 0xf7e2b8, grassDust: 0xc8ee8e,
  },
  canyon: {
    ground: [0xf0a558, 0xf8bd6c, 0xe08c46], rock: [0xc8603a, 0xa94a2e],
    road: [0xf9dcae, 0xf1cb93], rut: 0xe2b277, pebble: 0xcf965e, line: 0x6b2f20,
    trail: [0xe2a066, 0xd38c52, 0x9c5a34],
    sky: [0xffe9c4, 0x8fd6ec, 0x2f9fe0], fog: 0xffe2b8,
    ranges: [
      { color: 0xf0b48c, y: 55, a: 120, f: 6, snow: false, seed: 5, mesa: true }, { color: 0xe08e62, y: 5, a: 95, f: 9, snow: false, seed: 14, mesa: true }, { color: 0xd98a4e, y: -50, a: 50, f: 15, snow: false, seed: 27 },
    ],
    rangeLine: 0x8f4630, sun: 0xfff0d0, hemiSky: 0xfff0dc, hemiGround: 0xf6d0a0,
    tuft: [0xc9b45a, 0xb39a48], flowers: [0xff6f61, 0xffd23c],
    barn: { wall: 0x25a896, door: 0x1b8376, roof: 0x8a4a34, trim: 0xfff1d6 },
    plants: 'cactus', dust: 0xffe3b8, grassDust: 0xf7c98a,
  },
  snow: {
    ground: [0xd9e9f6, 0xecf6ff, 0xbfd8ec], rock: [0x9aa7ba, 0x828fa6],
    road: [0xd6e2ee, 0xc8d7e7], rut: 0xb4c7dc, pebble: 0x9fb4cc, line: 0x4a5f7d,
    trail: [0xc3d3e4, 0xb4c7dc, 0x8ea6c2],
    sky: [0xe6f6ff, 0x82cdf7, 0x2a8fe6], fog: 0xdff1fc,
    ranges: [
      { color: 0xb5d6ef, y: 75, a: 160, f: 7, snow: true, seed: 9 }, { color: 0x98c3e2, y: 15, a: 105, f: 11, snow: true, seed: 17 }, { color: 0x7fb0a8, y: -45, a: 60, f: 18, snow: false, seed: 31 },
    ],
    rangeLine: 0x4a6f94, sun: 0xfff6e6, hemiSky: 0xe4f3ff, hemiGround: 0xdfeaf6,
    tuft: [0x9fc3a8, 0x86ad94], flowers: [0xe8412f, 0xff8a1f],
    barn: { wall: 0xa8653c, door: 0x7f4828, roof: 0xffffff, trim: 0xfff1d6 },
    plants: 'snow', dust: 0xffffff, grassDust: 0xffffff,
  },
};
export const themeOf = (id?: ThemeId) => THEMES[id ?? 'farm'];
