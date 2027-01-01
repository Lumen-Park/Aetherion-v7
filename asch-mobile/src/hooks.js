import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { followCouncil } from './api/client';
import { load, save } from './api/storage';

/**
 * Load something, and again every few seconds while its screen is open.
 * `every` can be a function of the data.
 */
export function useLoad(load, every = 0) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const options = useRef({});
  options.current = { load, every };
  const reload = useRef(async () => {});

  useFocusEffect(
    useCallback(() => {
      let stopped = false;
      let timer;
      const run = async () => {
        clearTimeout(timer);
        let latest = null;
        try {
          latest = await options.current.load();
          if (stopped) return;
          setData(latest);
          setError('');
        } catch (problem) {
          if (stopped) return;
          setError(problem.message);
        }
        const { every: wait } = options.current;
        const delay = typeof wait === 'function' ? wait(latest) : wait;
        clearTimeout(timer);
        if (delay) timer = setTimeout(run, delay);
      };
      reload.current = run;
      run();
      // don't use battery in the background, and be fresh when you come back
      const watcher = AppState.addEventListener('change', (state) => {
        if (state === 'active') run();
        else clearTimeout(timer);
      });
      return () => {
        stopped = true;
        clearTimeout(timer);
        watcher.remove();
      };
    }, []),
  );

  const again = useCallback(() => reload.current(), []);
  return { data, error, reload: again, setData };
}

/** The newest judge panel session, live while the screen is open. */
export function useCouncil() {
  const [session, setSession] = useState(null);
  const [status, setStatus] = useState('connecting');
  useFocusEffect(useCallback(() => followCouncil(setSession, setStatus), []));
  return { session, status };
}

const viewKey = (id) => `asch_view_${id}`;

/** What you said about a task before you saw the votes, and how to say it. */
export function useView(id) {
  const [saved, setSaved] = useState({});
  useFocusEffect(
    useCallback(() => {
      let stopped = false;
      if (id)
        load(viewKey(id)).then((view) => !stopped && setSaved({ id, view }));
      return () => {
        stopped = true;
      };
    }, [id]),
  );
  const choose = useCallback(
    (view) => {
      setSaved({ id, view });
      save(viewKey(id), view);
    },
    [id],
  );
  return [saved.id === id ? saved.view : null, choose];
}
