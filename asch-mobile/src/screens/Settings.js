import React, { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';
import { alertsOn, canAlert, switchAlerts } from '../alerts';
import { safety } from '../api/address';
import { getServer, signOut } from '../api/client';
import { Button, OnOff, Screen, Text, ThemePicker } from '../ui';
import { useTheme } from '../useTheme';

const PROBLEMS = {
  blocked: 'Your phone blocks notifications from Asch.',
  unsupported:
    "Your phone doesn't let Asch check in the background. In Expo Go this never works, you need the installed app.",
};

function Alerts() {
  const { styles } = useTheme();
  const [state, setState] = useState('off');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    alertsOn().then((on) => on && setState('on'));
  }, []);
  const change = async (on) => {
    setBusy(true);
    setState(await switchAlerts(on).catch(() => 'unsupported'));
    setBusy(false);
  };
  return (
    <>
      <View style={styles.between}>
        <Text style={{ flex: 1 }}>Tell me when a task needs me</Text>
        <OnOff
          label="Tell me when a task needs me"
          value={state === 'on'}
          disabled={busy}
          onChange={change}
        />
      </View>
      <Text kind="small" style={{ marginTop: 6 }}>
        Asch looks about every 15 minutes, while your phone can reach your
        server. Your phone can wait longer to save battery.
      </Text>
      {PROBLEMS[state] && (
        <Text style={[styles.error, { marginTop: 12, marginBottom: 0 }]}>
          {PROBLEMS[state]}
        </Text>
      )}
      {state === 'blocked' && (
        <Button
          title="Open phone settings"
          kind="secondary"
          onPress={() => Linking.openSettings()}
          style={{ marginTop: 12 }}
        />
      )}
    </>
  );
}

function Part({ title, children }) {
  return (
    <View style={{ marginBottom: 34 }}>
      <Text kind="heading" style={{ marginBottom: 12 }}>
        {title}
      </Text>
      {children}
    </View>
  );
}

export default function Settings({ navigation }) {
  return (
    <Screen>
      <Part title="Colours">
        <ThemePicker />
      </Part>
      {canAlert && (
        <Part title="Notifications">
          <Alerts />
        </Part>
      )}
      <Part title="Profile">
        <Button
          title="Edit my profile"
          kind="secondary"
          onPress={() => navigation.navigate('Profile')}
        />
      </Part>
      <Part title="Server">
        <Text kind="muted" selectable>
          Connected to {getServer()}
        </Text>
        <Text kind="small" style={{ marginTop: 6 }}>
          {safety(getServer()) === 'encrypted'
            ? 'Encrypted, so it also works safely away from home.'
            : 'Not encrypted. Only use it on your own wifi. For everywhere else, start Asch with: python run.py --anywhere'}
        </Text>
        <Button
          title="Sign out"
          kind="secondary"
          onPress={signOut}
          style={{ marginTop: 14 }}
        />
      </Part>
    </Screen>
  );
}
