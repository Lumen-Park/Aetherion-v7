import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  Switch,
  Text as PlainText,
  TextInput,
  View,
} from 'react-native';
import { CHOICES } from '../theme';
import { useTheme } from '../useTheme';
import { showsScore } from '../view';
import {
  niceName,
  onlyModel,
  sessionText,
  STATUS,
  stepText,
  VERDICTS,
  whoObjects,
} from '../words';

export function Text({ kind, style, ...props }) {
  const { styles } = useTheme();
  return <PlainText style={[styles.text, styles[kind], style]} {...props} />;
}

const hiddenText = ({ judges, votes, verdict }) =>
  verdict
    ? [
        'The judges have voted',
        'You see their votes after you say what you think.',
      ]
    : [
        'The judges are voting',
        `${votes.length} of ${judges.length} are done. Their votes stay hidden until you say what you think.`,
      ];

/** "2 judges object", and below it how the vote is going. */
export function PanelText({ session, hidden, style }) {
  const [title, text] = hidden
    ? hiddenText(session)
    : [whoObjects(session), sessionText(session)];
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[{ alignItems: 'center', gap: 4, marginTop: 16 }, style]}
    >
      {title && <Text kind="heading">{title}</Text>}
      <Text kind={title && 'muted'} style={{ textAlign: 'center' }}>
        {text}
      </Text>
    </View>
  );
}

export function Screen({ children, onRefresh, error }) {
  const { colors, styles } = useTheme();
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

export function Loading() {
  const { colors } = useTheme();
  return <ActivityIndicator color={colors.ink} style={{ marginTop: 60 }} />;
}

export function Button({ title, onPress, disabled, kind = 'primary', style }) {
  const { colors, styles } = useTheme();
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

export function Field({ style, ...props }) {
  const { colors, styles } = useTheme();
  return (
    <TextInput
      placeholderTextColor={colors.muted}
      selectionColor={colors.brass}
      style={[styles.field, style]}
      {...props}
    />
  );
}

export function TaskRow({ task, onPress }) {
  const { styles } = useTheme();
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
      {showsScore(task) && <Text kind="heading">{task.score.toFixed(1)}</Text>}
    </Pressable>
  );
}

/** `color` is a name from theme.js. */
export function Dot({ color }) {
  const { colors, styles } = useTheme();
  return <View style={[styles.dot, { backgroundColor: colors[color] }]} />;
}

export function VoteList({ session }) {
  const { colors, styles } = useTheme();
  const { judges, votes, verdict } = session;
  const model = onlyModel(votes, judges);
  const rows = judges.map((judge, i) => {
    const vote = votes.find((v) => v.agent === judge);
    const result = VERDICTS[vote?.verdict];
    const waiting = !verdict && i === votes.length ? 'Reading' : 'Not voted';
    return (
      <View key={judge} style={styles.vote}>
        <View style={styles.between}>
          <Text kind="bold" style={{ flex: 1 }}>
            {niceName(judge)}
          </Text>
          <Text
            kind={vote ? 'bold' : 'small'}
            style={result && { color: colors[result.color] }}
          >
            {vote
              ? `${result?.label || vote.verdict}, ${vote.score.toFixed(1)}`
              : waiting}
          </Text>
        </View>
        {vote?.model ? <Text kind="small">{vote.model}</Text> : null}
        {vote?.reasoning ? <Text kind="muted">{vote.reasoning}</Text> : null}
      </View>
    );
  });
  return (
    <>
      {rows}
      {model ? (
        <Text kind="small" style={{ marginTop: 12 }}>
          Every judge used {model}, so they can all miss the same mistake.
        </Text>
      ) : null}
    </>
  );
}

/** White, cream, navy, black, or whatever the phone uses. */
export function ThemePicker() {
  const { colors, styles, choice, choose } = useTheme();
  return (
    <View accessibilityRole="radiogroup" style={styles.choices}>
      {Object.entries(CHOICES).map(([id, label]) => (
        <Pressable
          key={id}
          accessibilityRole="radio"
          accessibilityState={{ checked: choice === id }}
          aria-checked={choice === id}
          onPress={() => choose(id)}
          style={[
            styles.choice,
            choice === id && { backgroundColor: colors.ink },
          ]}
        >
          <Text style={choice === id && { color: colors.deep }}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function OnOff({ label, value, onChange, disabled }) {
  const { colors, mode } = useTheme();
  const knob = mode === 'dark' ? colors.ink : colors.raised;
  return (
    <Switch
      accessibilityLabel={label}
      value={value}
      disabled={disabled}
      onValueChange={onChange}
      trackColor={{ false: colors.empty, true: colors.yes }}
      thumbColor={knob}
      activeThumbColor={knob}
    />
  );
}
