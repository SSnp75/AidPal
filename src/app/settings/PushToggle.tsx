"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { removePushSubscription, savePushSubscription } from "./actions";

// The browser's Push API does not change while the page is open, so nothing needs to subscribe.
function subscribeNever() {
  return () => {};
}

function pushSupported() {
  return "PushManager" in window && "serviceWorker" in navigator;
}

// Turns Web Push on or off for this browser. Renders nothing when the browser has no Push API.
export default function PushToggle({ vapidPublicKey }: { vapidPublicKey: string }) {
  const supported = useSyncExternalStore(subscribeNever, pushSupported, () => false);
  const [subscribed, setSubscribed] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!supported) return;
    navigator.serviceWorker.ready
      .then((registration) => registration.pushManager.getSubscription())
      .then((subscription) => setSubscribed(subscription !== null))
      .catch(() => setSubscribed(false));
  }, [supported]);

  async function enable() {
    setPending(true);
    setError(null);
    setNotice(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setError("Notifications are blocked for this site. Allow them in your browser settings.");
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: vapidPublicKey,
      });
      const result = await savePushSubscription(subscription.toJSON());
      if (!result.ok) {
        await subscription.unsubscribe();
        setError(result.error);
        return;
      }
      setSubscribed(true);
      setNotice("Push notifications are on.");
    } catch {
      setError("Could not turn on push notifications. Try again.");
    } finally {
      setPending(false);
    }
  }

  async function disable() {
    setPending(true);
    setError(null);
    setNotice(null);
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        const endpoint = subscription.endpoint;
        await subscription.unsubscribe();
        const result = await removePushSubscription(endpoint);
        if (!result.ok) {
          setError(result.error);
          return;
        }
      }
      setSubscribed(false);
      setNotice("Push notifications are off.");
    } catch {
      setError("Could not turn off push notifications. Try again.");
    } finally {
      setPending(false);
    }
  }

  if (!supported) return null;

  return (
    <div className="space-y-3">
      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm text-teal-300">
          {notice}
        </p>
      )}
      <button
        type="button"
        onClick={subscribed ? disable : enable}
        disabled={pending}
        className="rounded bg-teal-600 px-4 py-2 text-white font-medium hover:bg-teal-500 disabled:opacity-50 transition-colors"
      >
        {pending ? "Saving…" : subscribed ? "Turn off push notifications" : "Turn on push notifications"}
      </button>
    </div>
  );
}
