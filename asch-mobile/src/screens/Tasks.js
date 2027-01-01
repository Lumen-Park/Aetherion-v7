import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { api } from '../api/client';
import { useLoad } from '../hooks';
import { Button, Field, Loading, Screen, TaskRow, Text } from '../ui';
import { useTheme } from '../useTheme';
import { isActive, MODES } from '../words';

export default function Tasks({ navigation }) {
  const { colors, styles } = useTheme();
  const { data, error, reload } = useLoad(api.tasks, (latest) =>
    latest?.tasks.some(isActive) ? 3000 : 15000,
  );
  const [goal, setGoal] = useState('');
  const [mode, setMode] = useState('pipeline');
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState('');

  const open = (id) => navigation.navigate('Task', { id });
  const launch = async () => {
    setSending(true);
    setProblem('');
    try {
      const { task_id } = await api.launch(goal.trim(), mode);
      setGoal('');
      open(task_id);
    } catch (failed) {
      setProblem(failed.message);
    }
    setSending(false);
  };

  // the ones you have to do something about go first
  const tasks = [...(data?.tasks || [])].sort(
    (a, b) => (b.status === 'review') - (a.status === 'review'),
  );

  return (
    <Screen error={error} onRefresh={reload}>
      <View style={[styles.panel, { marginBottom: 32 }]}>
        <Text kind="heading" style={{ marginBottom: 10 }}>
          What do you want done?
        </Text>
        <Field
          value={goal}
          onChangeText={setGoal}
          accessibilityLabel="What do you want done?"
          placeholder="Write a Python function that finds duplicate files"
          multiline
          style={{ minHeight: 96, textAlignVertical: 'top' }}
        />
        <View accessibilityRole="radiogroup" style={{ marginVertical: 12 }}>
          {Object.entries(MODES).map(([id, label]) => (
            <Pressable
              key={id}
              accessibilityRole="radio"
              accessibilityState={{ checked: mode === id }}
              aria-checked={mode === id}
              onPress={() => setMode(id)}
              style={[styles.status, { minHeight: 44, marginTop: 0, gap: 12 }]}
            >
              <View
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: 9,
                  borderColor: mode === id ? colors.ink : colors.empty,
                  borderWidth: mode === id ? 6 : 1.5,
                }}
              />
              <Text>{label}</Text>
            </Pressable>
          ))}
        </View>
        {problem ? <Text style={styles.error}>{problem}</Text> : null}
        <Button
          title={sending ? 'Starting' : 'Start task'}
          disabled={sending || !goal.trim()}
          onPress={launch}
        />
      </View>
      {!data && !error && <Loading />}
      {tasks.length > 0 && (
        <Text kind="heading" style={{ marginBottom: 10 }}>
          Your tasks
        </Text>
      )}
      {tasks.map((task) => (
        <TaskRow
          key={task.task_id}
          task={task}
          onPress={() => open(task.task_id)}
        />
      ))}
    </Screen>
  );
}
