import { EqPreset } from '../types/winamp';

export const EQ_BAND_FREQUENCIES = [60, 170, 310, 600, 1000, 3000, 6000, 12000, 14000, 16000] as const;

export const EQ_BAND_LABELS = ['60', '170', '310', '600', '1K', '3K', '6K', '12K', '14K', '16K'] as const;

export const DEFAULT_EQ_PRESETS: EqPreset[] = [
  {
    id: 'default',
    name: 'Default (Flat)',
    preamp: 0,
    bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
  {
    id: 'screenshot-curve',
    name: 'Winamp Classic Curve',
    preamp: 0.5,
    bands: [0, 4.5, 6.2, 7.2, 5.2, 0.2, -5.8, -6.5, -3.2, 4.2],
  },
  {
    id: 'rock',
    name: 'Rock',
    preamp: 0,
    bands: [5.0, 3.0, -3.5, -5.0, -2.0, 2.5, 5.5, 7.0, 7.0, 7.0],
  },
  {
    id: 'techno',
    name: 'Techno',
    preamp: 0,
    bands: [5.0, 3.5, 0, -3.5, -3.0, 0, 5.0, 6.0, 6.0, 5.5],
  },
  {
    id: 'pop',
    name: 'Pop',
    preamp: 0,
    bands: [-1.0, 3.0, 4.5, 5.0, 3.5, -0.5, -1.5, -1.5, -1.0, -1.0],
  },
  {
    id: 'classical',
    name: 'Classical',
    preamp: 0,
    bands: [0, 0, 0, 0, 0, 0, -4.5, -4.5, -4.5, -6.0],
  },
  {
    id: 'club',
    name: 'Club',
    preamp: 0,
    bands: [0, 0, 5.0, 3.5, 3.5, 3.5, 2.0, 0, 0, 0],
  },
  {
    id: 'dance',
    name: 'Dance',
    preamp: 0,
    bands: [6.0, 4.5, 1.5, 0, 0, -3.5, -4.5, -4.5, 0, 0],
  },
  {
    id: 'full-bass',
    name: 'Full Bass',
    preamp: -1,
    bands: [6.0, 6.0, 6.0, 3.5, 1.0, -2.5, -5.0, -6.5, -7.0, -7.0],
  },
  {
    id: 'full-bass-treble',
    name: 'Full Bass & Treble',
    preamp: -1,
    bands: [4.5, 3.5, 0, -4.5, -3.0, 1.0, 5.0, 7.0, 7.5, 7.5],
  },
  {
    id: 'full-treble',
    name: 'Full Treble',
    preamp: -1,
    bands: [-6.0, -6.0, -6.0, -2.5, 1.5, 7.0, 10.0, 10.0, 10.0, 10.5],
  },
  {
    id: 'large-hall',
    name: 'Large Hall',
    preamp: 0,
    bands: [6.5, 6.5, 3.5, 3.5, 0, -3.0, -3.0, -3.0, 0, 0],
  },
  {
    id: 'live',
    name: 'Live',
    preamp: 0,
    bands: [-3.0, 0, 2.5, 3.5, 3.5, 3.5, 2.5, 1.5, 1.5, 1.5],
  },
  {
    id: 'party',
    name: 'Party',
    preamp: 0,
    bands: [4.5, 4.5, 0, 0, 0, 0, 0, 0, 4.5, 4.5],
  },
  {
    id: 'reggae',
    name: 'Reggae',
    preamp: 0,
    bands: [0, 0, -0.5, -3.5, 0, 4.0, 4.0, 0, 0, 0],
  },
  {
    id: 'ska',
    name: 'Ska',
    preamp: 0,
    bands: [-1.5, -3.0, -2.5, -0.5, 2.5, 3.5, 5.5, 6.0, 7.0, 6.0],
  },
  {
    id: 'soft',
    name: 'Soft',
    preamp: 0,
    bands: [3.0, 1.0, -0.5, -1.5, -0.5, 2.5, 5.0, 6.0, 7.0, 7.5],
  },
];
