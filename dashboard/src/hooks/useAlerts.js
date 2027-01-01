import { useEffect } from "react";
import { networkAPI, tasksAPI } from "../api/client";
import { newlyWaiting, voteAlert } from "../lib/alerts";

const KEY = "asch.alerts";
const EVERY = 10000;
const isDesktop = navigator.userAgent.includes("Electron");

// browsers only allow this on https or localhost
export const canAlert =
  "Notification" in window && "serviceWorker" in navigator;

export const alertsOn = () =>
  canAlert &&
  Notification.permission === "granted" &&
  localStorage.getItem(KEY) === "on";

/** Asks the browser. Gives back "on", "off" or "blocked". */
export async function switchAlerts(on) {
  if (!on) {
    localStorage.removeItem(KEY);
    return "off";
  }
  const answer = await Notification.requestPermission();
  if (answer !== "granted") return answer === "denied" ? "blocked" : "off";
  localStorage.setItem(KEY, "on");
  return "on";
}

async function show(alert) {
  if (isDesktop) {
    // Electron can't show notifications from a service worker
    const { title, body, tag, url } = alert;
    const icon = "/notification-icon.png";
    const notification = new Notification(title, { body, tag, icon });
    notification.onclick = () => {
      window.focus();
      window.location.assign(url);
    };
    return;
  }
  const { active } = await navigator.serviceWorker.ready;
  active.postMessage(alert);
}

/** Looks for news every few seconds while Asch is open in a tab. */
export default function useAlerts() {
  useEffect(() => {
    if (!canAlert) return undefined;
    if (!isDesktop) navigator.serviceWorker.register("/sw.js").catch(() => {});
    let tasks = null;
    let lastNotice = null;
    let busy = false;

    const checkTasks = async () => {
      const list = (await tasksAPI.overview()).data.recent;
      const waiting = tasks ? newlyWaiting(tasks, list) : [];
      tasks = new Map(list.map((task) => [task.task_id, task.status]));
      if (document.hasFocus()) return; // you're already looking
      for (const { task_id: id } of waiting) {
        const { council } = (await tasksAPI.get(id)).data;
        await show({
          ...voteAlert(council?.votes),
          tag: id,
          url: `/tasks/${id}`,
        });
      }
    };

    const checkNetwork = async () => {
      const { notices } = (await networkAPI.get("/notices")).data;
      const fresh = notices.filter((n) => !n.read && n.id > lastNotice);
      const first = lastNotice === null;
      lastNotice = Math.max(lastNotice || 0, ...notices.map((n) => n.id));
      if (first || document.hasFocus()) return;
      for (const { id, text, link } of fresh)
        await show({
          title: "Asch Network",
          body: text,
          tag: `n${id}`,
          url: link,
        });
    };

    const check = async () => {
      if (busy || !alertsOn()) return;
      busy = true;
      // one of them can be offline, or you haven't joined the network
      await Promise.allSettled([checkTasks(), checkNetwork()]);
      busy = false;
    };
    check();
    const timer = setInterval(check, EVERY);
    return () => clearInterval(timer);
  }, []);
}
