import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { api, restore } from './api/client';
import { load, remove, save } from './api/storage';
import { freshOnes, shortList } from './waiting';

// There's no push server: that would send your tasks through someone else's
// computer. The phone asks your own server now and then. Android and iOS decide
// when, 15 minutes is the shortest they allow.
const TASK = 'asch-waiting';
const MINUTES = 15;
const CHANNEL = 'waiting';
const ON = 'asch_alerts';
const SEEN = 'asch_waiting';

export const canAlert = true;
export const alertsOn = async () => (await load(ON)) === 'on';

/** You've seen these, so they don't need a notification any more. */
export async function rememberWaiting(ids) {
  const list = shortList(ids);
  if (list !== (await load(SEEN))) await save(SEEN, list);
}

async function check() {
  if (!(await alertsOn()) || !(await restore())) return;
  const { waiting = [] } = await api.overview();
  const fresh = freshOnes(await load(SEEN), waiting);
  await rememberWaiting(waiting);
  for (const id of fresh)
    await Notifications.scheduleNotificationAsync({
      identifier: id,
      content: {
        title: 'A task needs you',
        body: 'The judges have voted. What do you think?',
        data: { task: id },
      },
      trigger: Platform.OS === 'android' ? { channelId: CHANNEL } : null,
    });
}

// has to be here and not in a component: Android starts this without the app
TaskManager.defineTask(TASK, async () => {
  try {
    await check();
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    // not on your wifi, try again next time
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

/** Gives back "on", "off", "blocked" or "unsupported" (Expo Go). */
export async function switchAlerts(on) {
  if (!on) {
    await remove(ON);
    if (await TaskManager.isTaskRegisteredAsync(TASK))
      await BackgroundTask.unregisterTaskAsync(TASK);
    return 'off';
  }
  // Android only asks once there's a channel
  if (Platform.OS === 'android')
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Tasks that need you',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  const { granted } = await Notifications.requestPermissionsAsync();
  if (!granted) return 'blocked';
  const status = await BackgroundTask.getStatusAsync();
  if (status !== BackgroundTask.BackgroundTaskStatus.Available)
    return 'unsupported';
  await BackgroundTask.registerTaskAsync(TASK, { minimumInterval: MINUTES });
  await save(ON, 'on');
  return 'on';
}

/** Calls open(id) when you press a notification, also if it starts the app. */
export function useOpenedAlert(open) {
  const response = Notifications.useLastNotificationResponse();
  const last = useRef(null);
  useEffect(() => {
    const request = response?.notification.request;
    if (!request?.content.data?.task || last.current === response) return;
    last.current = response;
    open(request.content.data.task);
  }, [response, open]);
}
