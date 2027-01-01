import React, { useEffect, useState } from 'react';
import { Linking, Modal, StyleSheet, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { SafeAreaView } from 'react-native-safe-area-context';
import { serverFromCode } from '../api/address';
import { useTheme } from '../useTheme';
import { Button, Text } from '.';

/** Full screen camera that waits for the code from the dashboard. */
export default function Scanner({ onServer, onClose }) {
  const { styles } = useTheme();
  const [permission, ask] = useCameraPermissions();
  const [wrong, setWrong] = useState(false);

  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) ask();
  }, [permission, ask]);

  const scanned = ({ data }) => {
    const server = serverFromCode(data);
    if (server) onServer(server);
    else setWrong(true);
  };

  return (
    <Modal animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[styles.screen, { padding: 20, gap: 16 }]}>
        <Text kind="heading">Scan the code</Text>
        <Text kind="muted">
          On your computer, open Asch and press Connect phone on the Overview
          page.
        </Text>
        <View style={{ flex: 1, borderRadius: 12, overflow: 'hidden' }}>
          {permission?.granted && (
            <CameraView
              style={StyleSheet.absoluteFill}
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={scanned}
            />
          )}
          {permission && !permission.granted && !permission.canAskAgain && (
            <>
              <Text>Asch isn't allowed to use the camera.</Text>
              <Button
                title="Open phone settings"
                kind="secondary"
                onPress={() => Linking.openSettings()}
                style={{ marginTop: 14 }}
              />
            </>
          )}
        </View>
        {wrong && (
          <Text style={[styles.error, { marginBottom: 0 }]}>
            That's another code. Use the one from Connect phone in Asch.
          </Text>
        )}
        <Button title="Type the address" kind="secondary" onPress={onClose} />
      </SafeAreaView>
    </Modal>
  );
}
