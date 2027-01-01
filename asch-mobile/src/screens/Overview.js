import React from 'react';
import { View } from 'react-native';
import { api, getServer, signOut } from '../api/client';
import { useCouncil, useLoad } from '../hooks';
import { Button, Loading, Screen, TaskRow, Text, ThemePicker } from '../ui';
import SeatArc from '../ui/SeatArc';
import { useTheme } from '../useTheme';
import { sessionText } from '../words';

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
  return (
    <Screen error={error || problem(system)} onRefresh={reload}>
      <Text kind="title" style={{ marginBottom: 28 }}>
        {headline(counts)}
      </Text>
      <SeatArc session={session} size={270} />
      <Text style={{ textAlign: 'center', marginTop: 14, marginBottom: 32 }}>
        {sessionText(session)}
      </Text>
      <Text kind="heading" style={{ marginBottom: 10 }}>
        Latest tasks
      </Text>
      {recent.map((task) => (
        <TaskRow
          key={task.task_id}
          task={task}
          onPress={() => navigation.navigate('Task', { id: task.task_id })}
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
            ['Average judge panel score', council.avg_score.toFixed(1)],
          ].map(([label, value]) => (
            <View key={label} style={styles.between}>
              <Text kind="muted">{label}</Text>
              <Text kind="bold">{value}</Text>
            </View>
          ))}
        </View>
      )}
      <Text kind="heading" style={{ marginBottom: 10 }}>
        Colours
      </Text>
      <ThemePicker />
      <Text kind="small" style={{ marginTop: 28 }}>
        Connected to {getServer()}
      </Text>
      <Button
        title="Sign out"
        kind="secondary"
        onPress={signOut}
        style={{ marginTop: 10 }}
      />
    </Screen>
  );
}
