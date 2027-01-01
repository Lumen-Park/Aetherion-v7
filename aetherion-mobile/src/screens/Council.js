import React from 'react';
import { Pressable, useWindowDimensions } from 'react-native';
import { useCouncil } from '../hooks';
import { Button, Screen, Text, VoteList } from '../ui';
import SeatArc from '../ui/SeatArc';
import { sessionText } from '../words';

export default function Council({ navigation }) {
  const { session, status } = useCouncil();
  const { width } = useWindowDimensions();
  return (
    <Screen
      error={status === 'offline' ? 'No live connection. Trying again.' : ''}
    >
      <SeatArc session={session} size={Math.min(width - 40, 420)} />
      <Text
        kind="heading"
        accessibilityLiveRegion="polite"
        style={{ textAlign: 'center', marginTop: 22 }}
      >
        {sessionText(session)}
      </Text>
      {session ? (
        <>
          <Pressable
            accessibilityRole="link"
            onPress={() => navigation.navigate('Task', { id: session.task_id })}
            style={{ marginTop: 6, marginBottom: 28 }}
          >
            <Text
              kind="muted"
              style={{ textAlign: 'center', textDecorationLine: 'underline' }}
            >
              {session.goal}
            </Text>
          </Pressable>
          <VoteList session={session} />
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
