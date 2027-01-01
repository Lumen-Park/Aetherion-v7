import React, { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { api } from '../api/client';
import { useCouncil, useLoad } from '../hooks';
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
import { isActive, STATUS, stepText } from '../words';

function Decision({ id, onDone }) {
  const { colors, styles } = useTheme();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const decide = async (decision) => {
    setBusy(true);
    setError('');
    try {
      await api.decide(id, decision, reason.trim());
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
          marginBottom: 32,
          borderColor: colors.brass,
          backgroundColor: colors.table,
        },
      ]}
    >
      <Text kind="heading">Your decision</Text>
      <Text kind="muted" style={{ marginTop: 4, marginBottom: 14 }}>
        Say why. It's saved in the audit log.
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
    (latest) => (!latest || isActive(latest) ? 2500 : 0),
  );
  const { session: live } = useCouncil();
  const isLive = live?.task_id === id;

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
  return (
    <Screen error={error} onRefresh={reload}>
      <Text kind="heading">{task.goal}</Text>
      <View style={[styles.status, { marginTop: 8, marginBottom: 28 }]}>
        <Dot color={STATUS[task.status]?.color} />
        <Text>{voting ? 'The judge panel is voting' : stepText(task)}</Text>
      </View>
      {task.status === 'review' && <Decision id={id} onDone={reload} />}
      <SeatArc session={session} size={270} />
      {session ? (
        <PanelText session={session} style={{ marginBottom: 16 }} />
      ) : (
        <Text style={{ textAlign: 'center', marginVertical: 16 }}>
          The judge panel votes at the end
        </Text>
      )}
      {session && <VoteList session={session} />}
      {task.result ? (
        <>
          <Text kind="heading" style={{ marginTop: 28, marginBottom: 10 }}>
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
        </>
      ) : null}
    </Screen>
  );
}
