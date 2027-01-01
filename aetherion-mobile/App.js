import React, { useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import { Marcellus_400Regular } from '@expo-google-fonts/marcellus/400Regular';
import { AlbertSans_400Regular } from '@expo-google-fonts/albert-sans/400Regular';
import { AlbertSans_600SemiBold } from '@expo-google-fonts/albert-sans/600SemiBold';
import { DarkTheme, NavigationContainer } from '@react-navigation/native';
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
import Overview from './src/screens/Overview';
import Task from './src/screens/Task';
import Tasks from './src/screens/Tasks';
import { colors, fonts } from './src/theme';

SplashScreen.preventAutoHideAsync();

const Tabs = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

const theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: colors.ink,
    background: colors.table,
    card: colors.deep,
    text: colors.ink,
    border: colors.line,
  },
};

const header = {
  headerStyle: { backgroundColor: colors.table },
  headerTitleStyle: { fontFamily: fonts.title, fontSize: 22 },
  headerShadowVisible: false,
};

const tabs = [
  ['Overview', Overview, 'home'],
  ['Tasks', Tasks, 'check-square'],
  ['Council', Council, 'award'],
  ['Agents', Agents, 'users'],
];

function Home() {
  const insets = useSafeAreaInsets();
  return (
    <Tabs.Navigator
      screenOptions={{
        ...header,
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

export default function App() {
  const [signedIn, setSignedIn] = useState(null); // null = still looking
  const [fontsReady, fontError] = useFonts({
    Marcellus_400Regular,
    AlbertSans_400Regular,
    AlbertSans_600SemiBold,
  });
  const ready = signedIn !== null && (fontsReady || fontError);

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
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      {signedIn ? (
        <NavigationContainer theme={theme}>
          <Stack.Navigator screenOptions={header}>
            <Stack.Screen
              name="Home"
              component={Home}
              options={{ headerShown: false }}
            />
            <Stack.Screen name="Task" component={Task} />
          </Stack.Navigator>
        </NavigationContainer>
      ) : (
        <Connect onDone={() => setSignedIn(true)} />
      )}
    </SafeAreaProvider>
  );
}
