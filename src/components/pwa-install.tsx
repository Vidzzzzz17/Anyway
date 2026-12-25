import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

type InstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

type InstallContextValue = {
  available: boolean;
  installed: boolean;
  install: () => Promise<void>;
};

const InstallContext = createContext<InstallContextValue>({
  available: false,
  installed: false,
  install: async () => undefined,
});

export function PwaInstallProvider({ children }: { children: ReactNode }) {
  const [installPrompt, setInstallPrompt] = useState<InstallPrompt | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)");
    setInstalled(standalone.matches);

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPrompt);
    };
    const handleInstalled = () => {
      setInstalled(true);
      setInstallPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleInstalled);

    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  async function install() {
    if (!installPrompt) return;

    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      setInstallPrompt(null);
      if (choice.outcome === "accepted") setInstalled(true);
    } catch {
      setInstallPrompt(null);
    }
  }

  return (
    <InstallContext.Provider value={{ available: !!installPrompt, installed, install }}>
      {children}
    </InstallContext.Provider>
  );
}

export function InstallAppButton() {
  const { available, installed, install } = useContext(InstallContext);

  if (installed) {
    return <p role="status">Anyway is installed on this device.</p>;
  }

  if (available) {
    return (
      <Button className="pwa-install-button" type="button" onClick={() => void install()}>
        Install Anyway
      </Button>
    );
  }

  return (
    <p className="pwa-install-note">
      In Microsoft Edge, open Settings and more → Apps → Install this site as an app.
    </p>
  );
}
