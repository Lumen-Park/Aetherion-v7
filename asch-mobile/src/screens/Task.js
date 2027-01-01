import React, { useEffect, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { api } from '../api/client';
import { useCouncil, useLoad, useView } from '../hooks';
import {
  Button,
  Dot,
  Field,
  Loading,
  PanelText,
  Screen,
  Text,
  VoteList,
} from '../ui';
import SeatArc from '../ui/SeatArc';
import { useTheme } from '../useTheme';
import { hidesVotes, VIEWS, viewText, withView } from '../view';
import { isActive, isLoading, STATUS, stepText } from '../words';

const ShowVotes = ({ onChoose }) => (
  <Pressable
    accessibilityRole="button"
    onPress={() => onChoose('looked')}
    style={{ minHeight: 44, justifyContent: 'center', marginTop: 8 }}
  >
    <Text
      kind="small"
      style={{ textAlign: 'center', textDecorationLine: 'underline' }}
    >
      Show me the votes first
    </Text>
  </Pressable>
);

/** Your own view comes first, because it's easy to follow a group. */
function YourView({ onChoose }) {
  const { colors, styles } = useTheme();
  return (
    <View
      style={[
        styles.panel,
        { borderColor: colors.brass, backgroundColor: colors.table },
      ]}
    >
      <Text kind="heading">What do you think?</Text>
      <Text kind="muted" style={{ marginTop: 4, marginBottom: 14 }}>
        Read the result, then say what you think. After that you see how the
        judges voted, and you decide.
      </Text>
      <View style={{ gap: 10 }}>
        {Object.entries(VIEWS).map(([view, label]) => (
          <Button
            key={view}
            title={label}
            kind="secondary"
            onPress={() => onChoose(view)}
          />
        ))}
      </View>
      <ShowVotes onChoose={onChoose} />
    </View>
  );
}

function Decision({ id, view, onDone }) {
  const { colors, styles } = useTheme();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const decide = async (decision) => {
    setBusy(true);
    setError('');
    try {
      await api.decide(id, decision, withView(view, reason));
      onDone();
    } catch (problem) {
      setError(problem.message);
      setBusy(false);
    }
  };
  const blocked = busy || !reason.trim();
  return (
    <View
      style={[
        styles.panel,
        {
          marginTop: 28,
          borderColor: colors.brass,
          backgroundColor: colors.table,
        },
      ]}
    >
      <Text kind="heading">Your decision</Text>
      <Text kind="muted" style={{ marginTop: 4, marginBottom: 14 }}>
        {viewText(view)} Say why you accept or reject it. Both are saved in the
        audit log.
      </Text>
      <Field
        value={reason}
        onChangeText={setReason}
        accessibilityLabel="Reason"
        maxLength={500}
        multiline
      />
      {error ? (
        <Text style={[styles.error, { marginTop: 12, marginBottom: 0 }]}>
          {error}
        </Text>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
        <Button
          title="Accept"
          disabled={blocked}
          onPress={() => decide('approve')}
          style={{ flex: 1 }}
        />
        <Button
          title="Reject"
          kind="danger"
          disabled={blocked}
          onPress={() => decide('reject')}
          style={{ flex: 1 }}
        />
      </View>
    </View>
  );
}

export default function Task({ route }) {
  const { colors, styles } = useTheme();
  const { id } = route.params;
  const {
    data: task,
    error,
    reload,
  } = useLoad(
    () => api.task(id),
    (latest) => (isLoading(latest) ? 2500 : 0),
  );
  const { session: live } = useCouncil();
  const isLive = live?.task_id === id;
  const [view, choose] = useView(id);

  // the vote ends a moment before the task does
  const verdict = isLive && live.verdict?.verdict;
  useEffect(() => {
    if (verdict) reload();
  }, [verdict, reload]);

  if (!task)
    return (
      <Screen error={error} onRefresh={reload}>
        {!error && <Loading />}
      </Screen>
    );
  const session = isLive ? live : task.council;
  const voting = isLive && !live.verdict && isActive(task);
  const hidden = hidesVotes(task.status, view);
  return (
    <Screen error={error} onRefresh={reload}>
      <Text kind="heading">{task.goal}</Text>
      <View style={[styles.status, { marginTop: 8, marginBottom: 28 }]}>
        <Dot color={STATUS[task.status]?.color} />
        <Text>{voting ? 'The judge panel is voting' : stepText(task)}</Text>
      </View>
      {task.result ? (
        <View style={{ marginBottom: 28 }}>
          <Text kind="heading" style={{ marginBottom: 10 }}>
            Result
          </Text>
          <Text
            selectable
            style={[
              styles.panel,
              {
                backgroundColor: colors.deep,
                fontSize: 13.5,
                fontFamily: Platform.select({
                  ios: 'Menlo',
                  default: 'monospace',
                }),
              },
            ]}
          >
            {task.result}
          </Text>
        </View>
      ) : null}
      {hidden && task.status === 'review' && (
        <View style={{ marginBottom: 32 }}>
          <YourView onChoose={choose} />
        </View>
      )}
      <SeatArc session={session} hidden={hidden} size={270} />
      {session ? (
        <PanelText
          session={session}
          hidden={hidden}
          style={{ marginBottom: 16 }}
        />
      ) : (
        <Text style={{ textAlign: 'center', marginVertical: 16 }}>
          The judge panel votes at the end
        </Text>
      )}
      {session && hidden && task.status !== 'review' && (
        <ShowVotes onChoose={choose} />
      )}
      {session && !hidden && <VoteList session={session} />}
      {task.status === 'review' && !hidden && (
        <Decision id={id} view={view} onDone={reload} />
      )}
    </Screen>
  );
}
