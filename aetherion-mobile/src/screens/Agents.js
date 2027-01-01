import React, { useState } from 'react';
import { SectionList, Switch, View } from 'react-native';
import { api } from '../api/client';
import { useLoad } from '../hooks';
import { colors } from '../theme';
import { Field, Loading, Screen, styles, Text } from '../ui';
import { niceName } from '../words';

export default function Agents() {
  const { data, error, reload, setData } = useLoad(api.agents);
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');
  if (!data)
    return (
      <Screen error={error} onRefresh={reload}>
        {!error && <Loading />}
      </Screen>
    );

  const { agents, canEdit } = data;
  const words = search.trim().toLowerCase();
  const sections = {};
  for (const agent of agents) {
    const text = `${agent.name} ${agent.college} ${agent.expertise}`;
    if (text.toLowerCase().includes(words))
      (sections[agent.college] ||= []).push(agent);
  }

  const toggle = async (name, enabled) => {
    const changed = agents.map((a) =>
      a.name === name ? { ...a, enabled } : a,
    );
    setData({ ...data, agents: changed });
    setSaving(true);
    setProblem('');
    try {
      await api.saveAgents(
        Object.fromEntries(changed.map((a) => [a.name, a.enabled])),
      );
    } catch (failed) {
      setData(data);
      setProblem(`Not saved. ${failed.message}`);
    }
    setSaving(false);
  };

  return (
    <SectionList
      style={styles.screen}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      stickySectionHeadersEnabled={false}
      sections={Object.entries(sections)
        .sort()
        .map(([title, members]) => ({ title, data: members }))}
      keyExtractor={(agent) => agent.name}
      ListHeaderComponent={
        <>
          <Field
            value={search}
            onChangeText={setSearch}
            placeholder="Search by name or skill"
            accessibilityLabel="Search agents"
            autoCorrect={false}
          />
          <Text kind="muted" style={{ marginTop: 12 }}>
            {canEdit
              ? 'New tasks only use the agents that are on.'
              : 'An admin can switch these on and off.'}
          </Text>
          {problem ? (
            <Text style={[styles.error, { marginTop: 12 }]}>{problem}</Text>
          ) : null}
        </>
      }
      ListEmptyComponent={
        <Text style={{ marginTop: 24 }}>No agent matches "{search}".</Text>
      }
      renderSectionHeader={({ section }) => (
        <Text kind="heading" style={{ marginTop: 28, marginBottom: 8 }}>
          {section.title}
        </Text>
      )}
      renderItem={({ item }) => (
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text kind="bold">{niceName(item.name)}</Text>
            <Text kind="small">{item.expertise}</Text>
          </View>
          {canEdit && (
            <Switch
              accessibilityLabel={niceName(item.name)}
              value={item.enabled}
              disabled={saving}
              onValueChange={(value) => toggle(item.name, value)}
              trackColor={{ false: colors.line, true: colors.yes }}
              thumbColor={colors.ink}
              activeThumbColor={colors.ink}
            />
          )}
        </View>
      )}
    />
  );
}
