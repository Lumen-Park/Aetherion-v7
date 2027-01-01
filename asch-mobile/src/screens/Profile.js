import React from 'react';
import { api } from '../api/client';
import { useLoad } from '../hooks';
import { Loading, Screen } from '../ui';
import ProfileForm from '../ui/ProfileForm';

export default function Profile({ navigation }) {
  const { data, error, reload } = useLoad(async () => ({ me: await api.me() }));
  return (
    <Screen error={error} onRefresh={reload}>
      {data ? (
        <ProfileForm me={data.me} onSaved={navigation.goBack} />
      ) : (
        !error && <Loading />
      )}
    </Screen>
  );
}
