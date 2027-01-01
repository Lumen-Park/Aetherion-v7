import React, { useEffect, useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { cleanAddress, serverFromCode } from '../api/address';
import { getServer, needsKey, signIn } from '../api/client';
import { Button, Field, Screen, Text } from '../ui';
import Scanner from '../ui/Scanner';
import { BrandMark } from '../ui/SeatArc';
import { useTheme } from '../useTheme';

/** First the address of your server, then a key if the server wants one. */
export default function Connect({ onDone }) {
  const { styles } = useTheme();
  const [address, setAddress] = useState(getServer());
  const [key, setKey] = useState('');
  const [askKey, setAskKey] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [scanning, setScanning] = useState(false);

  // the phone's own camera opens the app with the code. Only fill it in: any
  // website could open such a link, so you press Connect yourself.
  useEffect(() => {
    const fill = (url) => {
      const server = serverFromCode(url);
      if (!server) return;
      setAddress(server);
      setAskKey(false);
    };
    Linking.getInitialURL().then(fill);
    const listener = Linking.addEventListener('url', ({ url }) => fill(url));
    return () => listener.remove();
  }, []);

  const connect = async (scanned) => {
    const server = scanned || cleanAddress(address);
    if (!server) {
      setError("That doesn't look like an address. Try 192.168.1.5:8000");
      return;
    }
    setBusy(true);
    setError('');
    try {
      if ((scanned || !askKey) && (await needsKey(server))) setAskKey(true);
      else {
        await signIn(server, key.trim());
        onDone();
        return;
      }
    } catch (problem) {
      setError(problem.message);
    }
    setBusy(false);
  };

  return (
    <SafeAreaView style={styles.screen}>
      <Screen>
        <View style={{ marginTop: 44, marginBottom: 34 }}>
          <BrandMark size={170} />
        </View>
        <Text kind="title">
          Seven judges check the work. You have the last word.
        </Text>
        <Text kind="muted" style={{ marginTop: 12, marginBottom: 28 }}>
          On your computer, start Asch with "python run.py --host 0.0.0.0". Then
          press Connect phone on its Overview page.
        </Text>
        {Platform.OS !== 'web' && (
          <Button
            title="Scan the code"
            disabled={busy}
            onPress={() => setScanning(true)}
            style={{ marginBottom: 24 }}
          />
        )}
        <Text style={{ marginBottom: 6 }}>
          {Platform.OS === 'web' ? 'Server address' : 'Or type the address'}
        </Text>
        <Field
          value={address}
          onChangeText={(text) => {
            setAddress(text);
            setAskKey(false);
          }}
          accessibilityLabel="Server address"
          placeholder="192.168.1.5:8000"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          onSubmitEditing={() => connect()}
        />
        {askKey && (
          <>
            <Text style={{ marginTop: 16, marginBottom: 6 }}>Access key</Text>
            <Field
              value={key}
              onChangeText={setKey}
              accessibilityLabel="Access key"
              secureTextEntry
              autoCapitalize="none"
              autoFocus
              onSubmitEditing={() => connect()}
            />
          </>
        )}
        {error ? (
          <Text
            style={[styles.error, { marginTop: 14, marginBottom: 0 }]}
            accessibilityRole="alert"
          >
            {error}
          </Text>
        ) : null}
        <Button
          title={busy ? 'Connecting' : askKey ? 'Sign in' : 'Connect'}
          onPress={() => connect()}
          disabled={busy || !address.trim() || (askKey && !key.trim())}
          kind={Platform.OS === 'web' || address ? 'primary' : 'secondary'}
          style={{ marginTop: 20 }}
        />
      </Screen>
      {scanning && (
        <Scanner
          onClose={() => setScanning(false)}
          onServer={(server) => {
            setScanning(false);
            setAddress(server);
            connect(server);
          }}
        />
      )}
    </SafeAreaView>
  );
}
