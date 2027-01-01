// Same colours as dashboard/src/index.css. Gold is only for the judge panel
// and your own decisions, feather blue is only for objections.
const navy = {
  table: '#0a1628',
  deep: '#07101e',
  field: '#07101e',
  raised: '#11213a',
  line: '#263a58',
  ink: '#eaecf0',
  muted: '#9ba5b5',
  brass: '#d9b25f',
  gold: '#d9b25f', // for shapes, brass is for text
  feather: '#7ea6f4',
  yes: '#7fc8a0',
  maybe: '#e0a458',
  no: '#ee8a7f',
  empty: '#6b7789',
};
const white = {
  table: '#ffffff',
  deep: '#f4f4f4',
  field: '#ffffff',
  raised: '#ffffff',
  line: '#d6d6d6',
  ink: '#0a1628',
  muted: '#525d73',
  brass: '#835c0c',
  gold: '#ad7c14',
  feather: '#2456c0',
  yes: '#1d6b45',
  maybe: '#8f4f05',
  no: '#ab3527',
  empty: '#7b8394',
};
export const palettes = {
  navy,
  white,
  cream: {
    ...white,
    table: '#f4f1e9',
    deep: '#eae5d8',
    field: '#fffdf8',
    raised: '#fffdf8',
    line: '#d2cab8',
  },
  black: {
    ...navy,
    table: '#000000',
    deep: '#000000',
    field: '#000000',
    raised: '#121212',
    line: '#303030',
    ink: '#ffffff',
    muted: '#a3a3a3',
    empty: '#707070',
  },
};

export const CHOICES = {
  system: 'Same as phone',
  white: 'White',
  cream: 'Cream',
  navy: 'Navy',
  black: 'Black',
};

/** Black logo on light pages, silver on dark ones. */
export const modeOf = (look) =>
  look === 'white' || look === 'cream' ? 'light' : 'dark';

export const fonts = {
  title: 'Marcellus_400Regular',
  body: 'AlbertSans_400Regular',
  bold: 'AlbertSans_600SemiBold',
};
