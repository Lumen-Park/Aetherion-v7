import React, { useCallback, useEffect, useState } from 'react';
import { Pressable } from 'react-native';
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
  useNavigationContainerRef,
} from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import Feather from '@expo/vector-icons/Feather';
import { useOpenedAlert } from './src/alerts';
import { restore, whenSignedOut } from './src/api/client';
import Agents from './src/screens/Agents';
import Connect from './src/screens/Connect';
import Council from './src/screens/Council';
import Profile from './src/screens/Profile';
import Review from './src/screens/Review';
import Reviews from './src/screens/Reviews';
import Overview from './src/screens/Overview';
import Settings from './src/screens/Settings';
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

function Home({ navigation }) {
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
            headerRight: () =>
              name === 'Overview' && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Settings"
                  onPress={() => navigation.navigate('Settings')}
                  style={{ padding: 12, marginRight: 8 }}
                >
                  <Feather name="settings" size={21} color={colors.ink} />
                </Pressable>
              ),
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
  const navigation = useNavigationContainerRef();
  const [wanted, setWanted] = useState(null); // a task from a notification
  useOpenedAlert(setWanted);
  const openWanted = useCallback(() => {
    if (!wanted || !navigation.isReady()) return;
    navigation.navigate('Task', { id: wanted });
    setWanted(null);
  }, [wanted, navigation]);
  useEffect(openWanted, [openWanted]);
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
        <NavigationContainer
          ref={navigation}
          theme={theme}
          onReady={openWanted}
        >
          <Stack.Navigator screenOptions={headerFor(colors)}>
            <Stack.Screen
              name="Home"
              component={Home}
              options={{ headerShown: false }}
            />
            <Stack.Screen name="Task" component={Task} />
            <Stack.Screen name="Review" component={Review} />
            <Stack.Screen name="Settings" component={Settings} />
            <Stack.Screen name="Profile" component={Profile} />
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
