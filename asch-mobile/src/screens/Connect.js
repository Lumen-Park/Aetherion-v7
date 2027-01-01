import React, { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { cleanAddress, readCode, safety } from '../api/address';
import {
  getServer,
  joinWithCode,
  needsKey,
  NOT_SAFE,
  recover,
  signIn,
} from '../api/client';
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

  const [paper, setPaper] = useState(false); // a recovery code instead
  const [found, setFound] = useState(null); // from a code
  const [scanning, setScanning] = useState(false);

  // the phone's own camera opens the app with the code. Only fill it in: any
  // website could open such a link, so you press Connect yourself.
  useEffect(() => {
    const fill = (url) => {
      const code = readCode(url);
      if (!code) return;
      setFound(code);
      setAddress(code.server);
      setAskKey(false);
    };
    Linking.getInitialURL().then(fill);
    const listener = Linking.addEventListener('url', ({ url }) => fill(url));
    return () => listener.remove();
  }, []);

  const connect = async (scanned = found) => {
    const server = scanned?.server || cleanAddress(address);
    if (!server) {
      setError("That doesn't look like an address. Try 192.168.1.5:8000");
      return;
    }
    if (safety(server) === 'open') {
      setError(NOT_SAFE);
      return;
    }
    setBusy(true);
    setError('');
    try {
      if (scanned?.code) {
        await joinWithCode(scanned);
        onDone();
        return;
      }
      if (!askKey && (await needsKey(server))) setAskKey(true);
      else {
        if (paper) await recover(server, key);
        else await signIn(server, key.trim());
        onDone();
        return;
      }
    } catch (problem) {
      setError(problem.message);
      setFound(null); // it only works once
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
          On your computer, open Asch and press Connect phone on the Overview
          page.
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
            setFound(null);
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
            <Text style={{ marginTop: 16, marginBottom: 6 }}>
              {paper ? 'Recovery code' : 'Access key'}
            </Text>
            <Field
              value={key}
              onChangeText={setKey}
              accessibilityLabel={paper ? 'Recovery code' : 'Access key'}
              secureTextEntry={!paper}
              autoCapitalize="none"
              autoFocus
              onSubmitEditing={() => connect()}
            />
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setPaper(!paper);
                setKey('');
              }}
              style={{ minHeight: 44, justifyContent: 'center' }}
            >
              <Text kind="small" style={{ textDecorationLine: 'underline' }}>
                {paper ? 'Use an access key' : 'Use my recovery code'}
              </Text>
            </Pressable>
            {safety(cleanAddress(address)) === 'wifi' && (
              <Text kind="small" style={{ marginTop: 8 }}>
                This connection isn't encrypted, so someone on the same wifi
                could read what you send. That's all right at home, but not on a
                shared wifi.
              </Text>
            )}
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
          onCode={(code) => {
            setScanning(false);
            setFound(code);
            setAddress(code.server);
            connect(code);
          }}
        />
      )}
    </SafeAreaView>
  );
}
