import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text as PlainText,
  TextInput,
  View,
} from 'react-native';
import { colors, fonts } from '../theme';
import { STATUS, stepText, VERDICTS, niceName } from '../words';

export function Text({ kind, style, ...props }) {
  return <PlainText style={[styles.text, styles[kind], style]} {...props} />;
}

export function Screen({ children, onRefresh, error }) {
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      refreshControl={
        onRefresh && (
          <RefreshControl
            refreshing={false}
            onRefresh={onRefresh}
            tintColor={colors.ink}
          />
        )
      }
    >
      {error ? (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      {children}
    </ScrollView>
  );
}

export const Loading = () => (
  <ActivityIndicator color={colors.ink} style={{ marginTop: 60 }} />
);

export function Button({ title, onPress, disabled, kind = 'primary', style }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        kind === 'primary' ? styles.primary : styles.secondary,
        (disabled || pressed) && { opacity: disabled ? 0.45 : 0.75 },
        style,
      ]}
    >
      <Text
        kind="bold"
        style={{
          color:
            { primary: colors.deep, danger: colors.no }[kind] || colors.ink,
        }}
      >
        {title}
      </Text>
    </Pressable>
  );
}

export const Field = ({ style, ...props }) => (
  <TextInput
    placeholderTextColor="#7f978e"
    selectionColor={colors.brass}
    style={[styles.field, style]}
    {...props}
  />
);

export function TaskRow({ task, onPress }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
    >
      <View style={{ flex: 1 }}>
        <Text kind="bold" numberOfLines={2}>
          {task.goal}
        </Text>
        <View style={styles.status}>
          <Dot color={STATUS[task.status]?.color} />
          <Text kind="small">{stepText(task)}</Text>
        </View>
      </View>
      {task.score != null && (
        <Text kind="heading">{task.score.toFixed(1)}</Text>
      )}
    </Pressable>
  );
}

export const Dot = ({ color }) => (
  <View style={[styles.dot, { backgroundColor: color }]} />
);

export function VoteList({ session }) {
  const { judges, votes, verdict } = session;
  return judges.map((judge, i) => {
    const vote = votes.find((v) => v.agent === judge);
    const result = VERDICTS[vote?.verdict];
    const waiting = !verdict && i === votes.length ? 'Reading' : 'Not voted';
    return (
      <View key={judge} style={styles.vote}>
        <View style={styles.between}>
          <Text kind="bold">{niceName(judge)}</Text>
          <Text
            kind={vote ? 'bold' : 'small'}
            style={result && { color: result.color }}
          >
            {vote
              ? `${result?.label || vote.verdict}, ${vote.score.toFixed(1)}`
              : waiting}
          </Text>
        </View>
        {vote?.reasoning ? <Text kind="muted">{vote.reasoning}</Text> : null}
      </View>
    );
  });
}

export const styles = StyleSheet.create({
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
    backgroundColor: colors.deep,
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
  status: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 3 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  vote: {
    paddingVertical: 13,
    gap: 3,
    borderTopWidth: 1,
    borderColor: colors.line,
  },
  between: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
});
