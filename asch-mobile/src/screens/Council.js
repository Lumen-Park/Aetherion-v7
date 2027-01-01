import React from 'react';
import { Pressable, useWindowDimensions } from 'react-native';
import { api } from '../api/client';
import { useCouncil, useLoad, useView } from '../hooks';
import { Button, PanelText, Screen, Text, VoteList } from '../ui';
import SeatArc from '../ui/SeatArc';
import { hidesSession } from '../view';

export default function Council({ navigation }) {
  const { session, status } = useCouncil();
  const { width } = useWindowDimensions();
  const { data } = useLoad(api.overview, 5000);
  const [view, choose] = useView(session?.task_id);
  const hidden = hidesSession(session, data?.waiting, view);
  const open = () => navigation.navigate('Task', { id: session.task_id });
  return (
    <Screen
      error={status === 'offline' ? 'No live connection. Trying again.' : ''}
    >
      <SeatArc
        session={session}
        hidden={hidden}
        size={Math.min(width - 40, 420)}
      />
      <PanelText session={session} hidden={hidden} />
      {session ? (
        <>
          <Pressable
            accessibilityRole="link"
            onPress={open}
            style={{ marginTop: 6, marginBottom: 28 }}
          >
            <Text
              kind="muted"
              style={{ textAlign: 'center', textDecorationLine: 'underline' }}
            >
              {session.goal}
            </Text>
          </Pressable>
          {hidden ? (
            <>
              <Text kind="muted" style={{ textAlign: 'center' }}>
                People follow a group easily. So you say what you think first,
                and then you see what the judges think.
              </Text>
              <Button
                title="Open the task"
                onPress={open}
                style={{ marginTop: 20 }}
              />
              <Button
                title="Show me the votes first"
                kind="secondary"
                onPress={() => choose('looked')}
                style={{ marginTop: 10 }}
              />
            </>
          ) : (
            <VoteList session={session} />
          )}
        </>
      ) : (
        <>
          <Text
            kind="muted"
            style={{ textAlign: 'center', marginVertical: 14 }}
          >
            Seven judges check the result of every task. Start one to see them
            vote.
          </Text>
          <Button
            title="New task"
            onPress={() => navigation.navigate('Tasks')}
          />
        </>
      )}
    </Screen>
  );
}
