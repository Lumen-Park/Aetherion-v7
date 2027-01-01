import React, { createContext, useContext, useEffect, useState } from 'react';
import { Appearance, Platform, useColorScheme } from 'react-native';
import * as SystemUI from 'expo-system-ui';
import { load, save } from './api/storage';
import { CHOICES, modeOf, palettes } from './theme';
import { allStyles } from './ui/styles';

const KEY = 'asch.theme';
const Theme = createContext(null);

/** Colours and styles for what you picked. Use it in everything you draw. */
export const useTheme = () => useContext(Theme);

// so the keyboard and system pop-ups match too
function tellPhone(choice) {
  if (Platform.OS !== 'web')
    Appearance.setColorScheme(
      choice === 'system' ? 'unspecified' : modeOf(choice),
    );
}

export function ThemeProvider({ children }) {
  const phone = useColorScheme();
  const [choice, setChoice] = useState('system');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    load(KEY)
      .then((saved) => {
        if (!(saved in CHOICES)) return;
        setChoice(saved);
        tellPhone(saved);
      })
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);

  const choose = (next) => {
    setChoice(next);
    tellPhone(next);
    save(KEY, next).catch(() => {}); // then it's only for now
  };

  const device = phone === 'light' ? 'white' : 'navy';
  const look = choice === 'system' ? device : choice;
  const colors = palettes[look];
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.table).catch(() => {});
  }, [colors]);

  return (
    <Theme.Provider
      value={{
        mode: modeOf(look),
        colors,
        styles: allStyles[look],
        choice,
        choose,
        ready,
      }}
    >
      {children}
    </Theme.Provider>
  );
}
