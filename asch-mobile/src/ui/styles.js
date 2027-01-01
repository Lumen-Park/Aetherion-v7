import { StyleSheet } from 'react-native';
import { fonts, palettes } from '../theme';

const make = (colors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.table },
    content: {
      width: '100%',
      maxWidth: 680, // tablets
      alignSelf: 'center',
      padding: 20,
      paddingBottom: 48,
    },
    text: {
      color: colors.ink,
      fontFamily: fonts.body,
      fontSize: 16,
      lineHeight: 23,
    },
    title: { fontFamily: fonts.title, fontSize: 32, lineHeight: 38 },
    heading: { fontFamily: fonts.title, fontSize: 22, lineHeight: 28 },
    bold: { fontFamily: fonts.bold },
    muted: { color: colors.muted },
    small: { color: colors.muted, fontSize: 14, lineHeight: 20 },
    error: { color: colors.no, marginBottom: 18 },
    button: {
      minHeight: 48,
      paddingHorizontal: 18,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 7,
    },
    primary: { backgroundColor: colors.ink },
    secondary: { borderWidth: 1, borderColor: colors.line },
    field: {
      minHeight: 48,
      padding: 13,
      color: colors.ink,
      fontFamily: fonts.body,
      fontSize: 16,
      backgroundColor: colors.field,
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: 7,
    },
    panel: {
      backgroundColor: colors.raised,
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: 9,
      padding: 16,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      minHeight: 64,
      paddingVertical: 12,
      borderTopWidth: 1,
      borderColor: colors.line,
    },
    status: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      marginTop: 3,
    },
    dot: { width: 8, height: 8, borderRadius: 4 },
    vote: {
      paddingVertical: 13,
      gap: 3,
      borderTopWidth: 1,
      borderColor: colors.line,
    },
    choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    choice: {
      minHeight: 44,
      paddingHorizontal: 15,
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: 7,
    },
    between: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 12,
    },
  });

export const allStyles = Object.fromEntries(
  Object.entries(palettes).map(([name, colors]) => [name, make(colors)]),
);
