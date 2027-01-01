import React from 'react';
import { Pressable, View } from 'react-native';
import { api } from '../api/client';
import { useLoad } from '../hooks';
import { Dot, Loading, Screen, Text } from '../ui';
import ProfileForm from '../ui/ProfileForm';
import { useTheme } from '../useTheme';
import { whereText } from '../words';

export default function Reviews({ navigation }) {
  const { styles } = useTheme();
  const { data, error, reload } = useLoad(
    async () => ({ reviews: await api.reviews() }),
    10000,
  );
  if (!data)
    return (
      <Screen error={error} onRefresh={reload}>
        {!error && <Loading />}
      </Screen>
    );
  const { reviews } = data;
  return (
    <Screen error={error} onRefresh={reload}>
      {!reviews && (
        <>
          <Text kind="heading" style={{ marginBottom: 6 }}>
            Make your profile first
          </Text>
          <Text style={{ marginBottom: 14 }}>
            In a college review people check each other's work, so they need to
            know who you are.
          </Text>
          <ProfileForm onSaved={reload} />
        </>
      )}
      {reviews?.length === 0 && (
        <Text kind="muted">
          College reviews you start or help with show up here. You start one in
          the dashboard, under Network.
        </Text>
      )}
      {reviews?.map((review) => (
        <Pressable
          key={review.id}
          accessibilityRole="button"
          onPress={() => navigation.navigate('Review', { id: review.id })}
          style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
        >
          <View style={{ flex: 1 }}>
            <Text kind="bold" numberOfLines={2}>
              {review.title}
            </Text>
            <View style={styles.status}>
              {review.todo.length > 0 && <Dot color="brass" />}
              <Text kind="small" style={{ flex: 1 }}>
                {review.todo.length > 0 ? 'Your turn' : whereText(review)},{' '}
                {review.checks} of {review.places} checks done
              </Text>
            </View>
          </View>
        </Pressable>
      ))}
    </Screen>
  );
}
