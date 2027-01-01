import React, { useState } from 'react';
import { View } from 'react-native';
import { api } from '../api/client';
import { useTheme } from '../useTheme';
import { Button, Field, OnOff, Text } from '.';

const FIELDS = [
  ['name', 'Full name', ''],
  ['position', 'Position', 'PhD student, physician, hobbyist'],
  [
    'institution',
    'University or institution',
    "Leave empty if you're independent",
  ],
  ['fields', 'What you work on', 'number theory, statistics'],
];

const listOf = (text) =>
  text
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

/** Your network profile. The dashboard has a longer one with the rest. */
export default function ProfileForm({ me, onSaved }) {
  const { styles } = useTheme();
  const [form, setForm] = useState({
    name: me?.name || '',
    position: me?.position || '',
    institution: me?.institution || '',
    fields: (me?.fields || []).join(', '),
    listed: me ? Boolean(me.listed) : true,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (name, value) => setForm((old) => ({ ...old, [name]: value }));

  const save = async () => {
    setBusy(true);
    setError('');
    // keep what you filled in on the dashboard, saving replaces everything
    const { id, joined_at, ...rest } = me || {};
    try {
      await api.saveMe({ ...rest, ...form, fields: listOf(form.fields) });
      onSaved();
    } catch (problem) {
      setError(problem.message);
      setBusy(false);
    }
  };

  return (
    <>
      <Text kind="muted" style={{ marginBottom: 22 }}>
        Nobody checks this information yet, so others see it as your own claim.
      </Text>
      {FIELDS.map(([name, label, placeholder]) => (
        <View key={name} style={{ marginBottom: 16 }}>
          <Text style={{ marginBottom: 6 }}>{label}</Text>
          <Field
            value={form[name]}
            onChangeText={(text) => set(name, text)}
            accessibilityLabel={label}
            placeholder={placeholder}
            maxLength={name === 'fields' ? 500 : 120}
          />
        </View>
      ))}
      <View style={[styles.between, { marginTop: 4, marginBottom: 20 }]}>
        <Text style={{ flex: 1 }}>
          Show me in the directory, so people can find and invite me
        </Text>
        <OnOff
          label="Show me in the directory"
          value={form.listed}
          onChange={(value) => set('listed', value)}
        />
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Button
        title={busy ? 'Saving' : me ? 'Save profile' : 'Join the network'}
        disabled={busy || !form.name.trim()}
        onPress={save}
      />
    </>
  );
}
