export type FriendHairStyle = 'wavy-bob' | 'high-bun' | 'short-glasses' | 'long-beanie';
export type FriendItemType = 'camera' | 'iced-coffee' | 'tote-bag' | 'yellow-umbrella';

export interface FriendSpec {
  id: string;
  label: string;
  /** Lateral offset (meters) on the right sidewalk from the tramway centerline */
  offsetRight: number;
  /** Longitudinal offset (meters) relative to FRIENDS_U along the sloping sidewalk */
  offsetAlong: number;
  /** Base facing yaw adjustment (radians) */
  baseYaw: number;
  heightScale: number;
  hairStyle: FriendHairStyle;
  hairColor: string;
  beanieColor?: string;
  topColor: string;
  jacketAccentColor?: string;
  pantsColor: string;
  shoeColor: string;
  skinColor: string;
  itemType: FriendItemType;
  itemColor: string;
  wavePhase: number;
  waveSpeed: number;
}

/**
 * Four distinct friends gathered in an unobstructed sunlit café spot along Session Road
 * who wave warmly as the train slows. Each friend has their own hair, clothes, and signature item
 * (structured cleanly here so details can be customized anytime).
 */
export const SESSION_ROAD_FRIENDS: FriendSpec[] = [
  {
    id: 'friend-1',
    label: 'Friend 1',
    offsetRight: 7.45,
    offsetAlong: -2.05,
    baseYaw: 0.18,
    heightScale: 0.98,
    hairStyle: 'wavy-bob',
    hairColor: '#231915',
    topColor: '#d49a38', // warm mustard jacket
    jacketAccentColor: '#f3ead9',
    pantsColor: '#2f3a4a',
    shoeColor: '#ebe5dc',
    skinColor: '#d9a780',
    itemType: 'camera',
    itemColor: '#2b2d33',
    wavePhase: 0.0,
    waveSpeed: 5.4,
  },
  {
    id: 'friend-2',
    label: 'Friend 2',
    offsetRight: 7.8,
    offsetAlong: -0.65,
    baseYaw: 0.04,
    heightScale: 1.0,
    hairStyle: 'high-bun',
    hairColor: '#1d1614',
    topColor: '#5f856e', // cozy sage oversized hoodie
    jacketAccentColor: '#4c6d59',
    pantsColor: '#37343a',
    shoeColor: '#d8cbb8',
    skinColor: '#cfa078',
    itemType: 'iced-coffee',
    itemColor: '#b97b4c',
    wavePhase: 1.15,
    waveSpeed: 5.0,
  },
  {
    id: 'friend-3',
    label: 'Friend 3',
    offsetRight: 7.55,
    offsetAlong: 0.85,
    baseYaw: -0.06,
    heightScale: 1.06,
    hairStyle: 'short-glasses',
    hairColor: '#1e1918',
    topColor: '#355075', // navy denim jacket
    jacketAccentColor: '#e9e4db',
    pantsColor: '#4a433c',
    shoeColor: '#2c2725',
    skinColor: '#c9966f',
    itemType: 'tote-bag',
    itemColor: '#efe5d0',
    wavePhase: 2.3,
    waveSpeed: 5.2,
  },
  {
    id: 'friend-4',
    label: 'Friend 4',
    offsetRight: 7.95,
    offsetAlong: 2.25,
    baseYaw: -0.2,
    heightScale: 0.96,
    hairStyle: 'long-beanie',
    hairColor: '#2c201b',
    beanieColor: '#efe5d1', // cream knit beanie
    topColor: '#8d73a8', // cozy lavender cardigan
    jacketAccentColor: '#f2ece3',
    pantsColor: '#2d3544',
    shoeColor: '#543c32',
    skinColor: '#dfb08a',
    itemType: 'yellow-umbrella',
    itemColor: '#e8bc3e',
    wavePhase: 3.4,
    waveSpeed: 4.8,
  },
];

export interface FacadePalette {
  body: string;
  trim: string;
  awning: string;
  sign: string;
  roof: string;
}

/**
 * Present-day Session Road building palettes drawn directly from the attached Session Road photos:
 * terracotta-red heritage facades with white arched trims, crisp off-white with slate-blue frames,
 * warm cream/blush storefronts, and dark curved metal café awnings.
 */
export const SESSION_BUILDING_PALETTES: FacadePalette[] = [
  {
    body: '#b45a58', // iconic Session Road terracotta-red facade
    trim: '#f2ece4',
    awning: '#2d3138',
    sign: '#d99e42',
    roof: '#495a5e',
  },
  {
    body: '#e6e8ea', // crisp white facade with slate-blue window trim (photo 1 & 2)
    trim: '#4f738f',
    awning: '#2f3842',
    sign: '#457b9d',
    roof: '#56646e',
  },
  {
    body: '#d8c3b3', // warm sand/blush multi-storey block
    trim: '#f4efe7',
    awning: '#3c433e',
    sign: '#c86655',
    roof: '#466156',
  },
  {
    body: '#c66d5e', // dusty brick-coral heritage building
    trim: '#efe9df',
    awning: '#30343a',
    sign: '#5b8a72',
    roof: '#525960',
  },
  {
    body: '#dce2e5', // soft cool grey-white commercial facade
    trim: '#466982',
    awning: '#363b42',
    sign: '#c98849',
    roof: '#4b665b',
  },
  {
    body: '#c9b8a7', // classic cream-stone café building
    trim: '#5d6b78',
    awning: '#2f3f3a',
    sign: '#8f5f76',
    roof: '#5a504b',
  },
];

/** Warm, lived-in Baguio hillside house wall colors */
export const HILLSIDE_HOUSE_WALLS = [
  '#e3ded5',
  '#d7c7b3',
  '#c8d4db',
  '#dfcfb9',
  '#d3b4a9',
  '#c7d0c4',
  '#e6e0d6',
  '#c9b8c7',
];

/** Classic corrugated roofs dotting Baguio hillsides */
export const HILLSIDE_HOUSE_ROOFS = [
  '#8c473e',
  '#3f6356',
  '#455c72',
  '#7e5b44',
  '#566168',
  '#9c5c48',
  '#3e5768',
];

/** Warm cozy jacket colors for Session Road passersby */
export const PASSERBY_JACKETS = [
  '#3c526b',
  '#7c4842',
  '#4a6955',
  '#c49145',
  '#5a4b69',
  '#333942',
  '#9e6856',
  '#567580',
  '#7d6b58',
  '#a84f4a',
];

export const UMBRELLA_COLORS = [
  '#d95d54',
  '#4d84b3',
  '#e0b443',
  '#6c9c78',
  '#8d74b0',
  '#d98b6c',
];

export const JEEPNEY_COLORS = [
  '#cf4a42',
  '#2f6ca3',
  '#d99d34',
  '#3c8262',
  '#7e4f8f',
];
