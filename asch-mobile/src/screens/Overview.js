import React, { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import { rememberWaiting } from '../alerts';
import { api, signOut } from '../api/client';
import { useCouncil, useLoad, useView } from '../hooks';
import { Button, Loading, PanelText, Screen, TaskRow, Text } from '../ui';
import SeatArc from '../ui/SeatArc';
import { useTheme } from '../useTheme';
import { hidesSession } from '../view';

function headline({ review, queued, running }) {
  const tasks = (count) => `${count} ${count === 1 ? 'task' : 'tasks'}`;
  if (review) return `${tasks(review)} waiting for you`;
  if (queued + running) return `${tasks(queued + running)} in progress`;
  return 'Nothing is waiting for you';
}

function problem({ ollama, redis, worker, model }) {
  if (!ollama)
    return `Ollama isn't running on the server, or ${model} is missing.`;
  if (!redis) return "Redis isn't running on the server, so tasks can't start.";
  if (!worker) return 'No worker is running, so tasks stay in the queue.';
  return '';
}

export default function Overview({ navigation }) {
  const { styles } = useTheme();
  const { data, error, reload } = useLoad(api.overview, 5000);
  const { session } = useCouncil();
  const [view] = useView(session?.task_id);
  const waiting = data?.waiting;
  useEffect(() => {
    if (waiting) rememberWaiting(waiting);
  }, [waiting]);
  if (!data)
    return (
      <Screen error={error} onRefresh={reload}>
        {error ? (
          <Button title="Sign out" kind="secondary" onPress={signOut} />
        ) : (
          <Loading />
        )}
      </Screen>
    );
  const { counts, council, recent, system, total } = data;
  const hidden = hidesSession(session, waiting, view);
  const openTask = (id) => navigation.navigate('Task', { id });
  return (
    <Screen error={error || problem(system)} onRefresh={reload}>
      <Text kind="title" style={{ marginBottom: 28 }}>
        {headline(counts)}
      </Text>
      <Pressable
        accessibilityRole="button"
        disabled={!session}
        onPress={() =>
          hidden ? openTask(session.task_id) : navigation.navigate('Judges')
        }
        style={{ marginBottom: 32 }}
      >
        <SeatArc session={session} hidden={hidden} size={270} />
        <PanelText session={session} hidden={hidden} />
      </Pressable>
      <Text kind="heading" style={{ marginBottom: 10 }}>
        Latest tasks
      </Text>
      {recent.map((task) => (
        <TaskRow
          key={task.task_id}
          task={task}
          onPress={() => openTask(task.task_id)}
        />
      ))}
      {!total && <Text kind="muted">Tasks you start show up here.</Text>}
      <Button
        title="New task"
        onPress={() => navigation.navigate('Tasks')}
        style={{ marginTop: 20, marginBottom: 32 }}
      />
      {council.total > 0 && (
        <View style={{ marginBottom: 32, gap: 8 }}>
          {[
            ['You accepted', counts.approved],
            ['You rejected', counts.rejected],
            ['Failed', counts.failed],
            ...(hidden
              ? []
              : [['Average judge panel score', council.avg_score.toFixed(1)]]),
          ].map(([label, value]) => (
            <View key={label} style={styles.between}>
              <Text kind="muted">{label}</Text>
              <Text kind="bold">{value}</Text>
            </View>
          ))}
        </View>
      )}
    </Screen>
  );
}
