import React, { useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import { Marcellus_400Regular } from '@expo-google-fonts/marcellus/400Regular';
import { AlbertSans_400Regular } from '@expo-google-fonts/albert-sans/400Regular';
import { AlbertSans_600SemiBold } from '@expo-google-fonts/albert-sans/600SemiBold';
import {
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
} from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import { restore, whenSignedOut } from './src/api/client';
import Agents from './src/screens/Agents';
import Connect from './src/screens/Connect';
import Council from './src/screens/Council';
import Review from './src/screens/Review';
import Reviews from './src/screens/Reviews';
import Overview from './src/screens/Overview';
import Task from './src/screens/Task';
import Tasks from './src/screens/Tasks';
import { fonts } from './src/theme';
import { ThemeProvider, useTheme } from './src/useTheme';

SplashScreen.preventAutoHideAsync();

const Tabs = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

const headerFor = (colors) => ({
  headerStyle: { backgroundColor: colors.table },
  headerTitleStyle: { fontFamily: fonts.title, fontSize: 22 },
  headerShadowVisible: false,
});

const tabs = [
  ['Overview', Overview, 'home'],
  ['Tasks', Tasks, 'check-square'],
  ['Reviews', Reviews, 'feather'],
  ['Judges', Council, 'award'],
  ['Agents', Agents, 'users'],
];

function Home() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Tabs.Navigator
      screenOptions={{
        ...headerFor(colors),
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: {
          fontFamily: fonts.body,
          fontSize: 12,
          lineHeight: 15,
        },
        tabBarStyle: { height: 58 + insets.bottom },
      }}
    >
      {tabs.map(([name, component, icon]) => (
        <Tabs.Screen
          key={name}
          name={name}
          component={component}
          options={{
            tabBarIcon: ({ color }) => (
              <Feather name={icon} size={21} color={color} />
            ),
          }}
        />
      ))}
    </Tabs.Navigator>
  );
}

function Pages() {
  const { colors, mode, ready: themeReady } = useTheme();
  const [signedIn, setSignedIn] = useState(null); // null = still looking
  const [fontsReady, fontError] = useFonts({
    Marcellus_400Regular,
    AlbertSans_400Regular,
    AlbertSans_600SemiBold,
  });
  const ready = themeReady && signedIn !== null && (fontsReady || fontError);

  useEffect(() => {
    whenSignedOut(() => setSignedIn(false));
    restore()
      .then(setSignedIn)
      .catch(() => setSignedIn(false));
  }, []);

  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;
  const base = mode === 'dark' ? DarkTheme : DefaultTheme;
  const theme = {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.ink,
      background: colors.table,
      card: colors.deep,
      text: colors.ink,
      border: colors.line,
    },
  };
  return (
    <SafeAreaProvider>
      <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
      {signedIn ? (
        <NavigationContainer theme={theme}>
          <Stack.Navigator screenOptions={headerFor(colors)}>
            <Stack.Screen
              name="Home"
              component={Home}
              options={{ headerShown: false }}
            />
            <Stack.Screen name="Task" component={Task} />
            <Stack.Screen name="Review" component={Review} />
          </Stack.Navigator>
        </NavigationContainer>
      ) : (
        <Connect onDone={() => setSignedIn(true)} />
      )}
    </SafeAreaProvider>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <Pages />
    </ThemeProvider>
  );
}
