import React, { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { cleanAddress, readCode, safety } from '../api/address';
import {
  getServer,
  howToEnter,
  joinWithCode,
  knock,
  NOT_SAFE,
  recover,
  signIn,
} from '../api/client';
import { Button, Field, Screen, Text } from '../ui';
import Scanner from '../ui/Scanner';
import { BrandMark } from '../ui/SeatArc';
import { useTheme } from '../useTheme';

const WAYS = {
  knock: {
    label: 'Your name',
    button: 'Knock',
    other: 'Use my recovery code',
    next: 'paper',
  },
  key: {
    label: 'Access key',
    button: 'Sign in',
    other: 'Use my recovery code',
    next: 'paper',
  },
  paper: {
    label: 'Recovery code',
    button: 'Sign in',
    other: 'Use an access key',
    next: 'key',
  },
};

/** Shows the number until someone lets this phone in. */
function Waiting({ visit, onIn, onNo }) {
  useEffect(() => {
    let timer;
    let stopped = false;
    const look = async () => {
      try {
        if (await visit.enter()) {
          onIn();
          return;
        }
      } catch (problem) {
        // no status: the wifi was gone for a moment
        if (problem.status && !stopped) {
          onNo(
            problem.status === 410
              ? 'Nobody let you in. Ask them, and try again.'
              : problem.message,
          );
          return;
        }
      }
      if (!stopped) timer = setTimeout(look, 2000);
    };
    look();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [visit]);
  return (
    <>
      <Text kind="title">Type this number on your computer</Text>
      <Text
        style={{ fontSize: 68, lineHeight: 84, letterSpacing: 6 }}
        accessibilityLabel={visit.number.split('').join(' ')}
      >
        {visit.number}
      </Text>
      <Text kind="muted" style={{ marginTop: 12 }}>
        Asch asks for it there, in the browser or the desktop app. This screen
        goes on by itself. It waits {visit.minutes} minutes.
      </Text>
      <Button
        title="Cancel"
        kind="secondary"
        onPress={() => onNo('')}
        style={{ marginTop: 28 }}
      />
    </>
  );
}

/** First the address of your server, then how you want to come in. */
export default function Connect({ onDone }) {
  const { styles } = useTheme();
  const [address, setAddress] = useState(getServer());
  const [key, setKey] = useState('');
  const [way, setWay] = useState(''); // one of WAYS, after we found the server
  const [visit, setVisit] = useState(null); // we knocked and wait
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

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
      setWay('');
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
      const found = way || (await howToEnter(server));
      if (!way && found !== 'open') setWay(found);
      else if (way === 'knock') setVisit(await knock(server, key.trim()));
      else {
        if (way === 'paper') await recover(server, key);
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

  if (visit)
    return (
      <SafeAreaView style={styles.screen}>
        <Screen>
          <View style={{ marginTop: 44, marginBottom: 34 }}>
            <BrandMark size={170} />
          </View>
          <Waiting
            visit={visit}
            onIn={onDone}
            onNo={(why) => {
              setVisit(null);
              setError(why);
            }}
          />
        </Screen>
      </SafeAreaView>
    );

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
            setWay('');
          }}
          accessibilityLabel="Server address"
          placeholder="192.168.1.5:8000"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          onSubmitEditing={() => connect()}
        />
        {way !== '' && (
          <>
            <Text style={{ marginTop: 16, marginBottom: 6 }}>
              {WAYS[way].label}
            </Text>
            <Field
              value={key}
              onChangeText={setKey}
              accessibilityLabel={WAYS[way].label}
              secureTextEntry={way === 'key'}
              maxLength={80}
              autoCapitalize={way === 'knock' ? 'words' : 'none'}
              autoFocus
              onSubmitEditing={() => connect()}
            />
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setWay(WAYS[way].next);
                setKey('');
              }}
              style={{ minHeight: 44, justifyContent: 'center' }}
            >
              <Text kind="small" style={{ textDecorationLine: 'underline' }}>
                {WAYS[way].other}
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
          title={busy ? 'Connecting' : WAYS[way]?.button || 'Connect'}
          onPress={() => connect()}
          disabled={busy || !address.trim() || (way !== '' && !key.trim())}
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
